import { basename } from 'node:path';
import type { Config } from '../config.ts';
import { formatConsentYes } from '../consent.ts';
import type { ParsedInput } from '../csv.ts';
import type { RunInput } from '../history.ts';
import { acceptedBefore, describeInput, inputState, movedPart, type ListPart } from '../job.ts';
import type { App } from '../types.ts';
import { consentLookingColumn, onSheet, pickConsentColumn, pickPhoneColumn, pickSheet, pickUnclear, reading, readSettled } from './columns.ts';
import { errorText, shown, t, type MenuContext } from './context.ts';
import { readInput, type CheckPlan, type InputChoice, type Job, type KnownList, type UnclearAnswer } from './data.ts';
import { inputProblem, isMissing, pickFile } from './input.ts';
import { back, type Nav } from './nav.ts';
import type { PlanAction } from './plan.ts';

/*
 * What is known about a list, from the moment it is chosen until something is done with it: a check, a result made again, a
 * trial. All of them read a list through `settle`, so that nobody without consent gets through on one of the ways.
 */

/** What the user has decided about a list so far. */
export interface Draft {
  choice: InputChoice;
  /** What the list looked like when `choice` was made: a position in a list that was changed since proves nothing. */
  source?: RunInput | undefined;
  /** Unclear answers that count as a yes. */
  accepted: readonly UnclearAnswer[];
  /** The run or the choice before, by which the answers accepted then are recognised. */
  before?: RunInput | undefined;
  /** The user has said which column tells who agreed, or that none does. */
  isConsentSettled: boolean;
  /** Why the consent column has to be chosen again: one the user had chosen is never dropped without a word. */
  askConsent?: string | undefined;
  /** Go through the unclear answers of the consent column. */
  askUnclear?: boolean | undefined;
  /** The apps to ask; absent: those that are turned on in the settings. */
  ticked?: readonly App[] | undefined;
  /** Where the user wants the result; absent: the usual place. */
  place?: { out: string; force: boolean } | undefined;
  /** Goes on with this job, as long as nothing of its list is chosen anew. */
  job?: Job | undefined;
  notice?: string | undefined;
}

/** A list with everything that was said about it before. */
export const draftOf = ({ input, source, accepted }: KnownList): Draft => ({
  choice: input,
  source,
  accepted: accepted ?? [],
  before: source,
  isConsentSettled: input.consentColumn !== undefined,
  askUnclear: accepted === undefined && source?.consentYesMarks !== undefined,
});

/** `draft` for a screen that comes back to this list. */
export const knownOf = ({ choice, source, accepted }: Draft): KnownList => ({ input: choice, source, accepted });

/** The list read another way: a new check, whose consent column is asked for again when it got lost on the way. */
function reread(menu: MenuContext, draft: Draft, choice: InputChoice, source?: RunInput): Draft {
  const isConsentLost = draft.choice.consentColumn !== undefined && choice.consentColumn === undefined;
  return { ...draft, choice, source, job: undefined, notice: undefined, ...(isConsentLost ? { accepted: [], askConsent: t(menu, 'agreeAgain') } : {}) };
}

const withAccepted = (draft: Draft, accepted: readonly UnclearAnswer[]): Draft => ({
  ...draft,
  accepted,
  askUnclear: false,
  choice: { ...draft.choice, consentYes: accepted.length === 0 ? undefined : formatConsentYes(accepted.map(({ text }) => text)) },
});

const withoutConsent = ({ consentColumn: _column, consentYes: _yes, ...rest }: InputChoice): InputChoice => rest;

/** Why a column has to be chosen again: another one stands in its place, or it cannot be told. */
function movedReason(menu: MenuContext, title: string | undefined, column: number, { titles }: ParsedInput): string {
  return title !== undefined && titles[column - 1]?.trim() !== title ? t(menu, 'columnMoved', { title }) : t(menu, 'partUnsure');
}

/** The choice with the consent column of the last check of this very list, when it is certain that it is still the same one. */
function consentBefore(menu: MenuContext, choice: InputChoice, input: ParsedInput): { choice?: InputChoice; before: RunInput } | undefined {
  const before = menu.data.lastList(choice.path)?.source;
  if (before?.consentColumn === undefined) return undefined;
  const now = describeInput(choice.path, input);
  const isSame = now?.sheet === before.sheet && now?.column === before.column && movedPart({ csv: choice.path, input: before }, input) === undefined;
  return { before, ...(isSame ? { choice: { ...onSheet(choice, input.sheet), column: String(before.column), consentColumn: String(before.consentColumn) } } : {}) };
}

/**
 * The next open question about a list as it was just read: a part that may have moved, who agreed, what an unclear answer
 * means. Gives the draft with the answer, `undefined` when nothing is open, or `back`.
 */
async function settle(menu: MenuContext, draft: Draft, input: ParsedInput, moved: ListPart | undefined): Promise<Draft | 'back' | undefined> {
  const { choice, source } = draft;
  if (moved === 'sheet') {
    const next = await pickSheet(menu, choice.path, await reading(menu, () => menu.data.sheets(choice.path)), { reason: t(menu, 'partUnsure') });
    return next === undefined ? 'back' : reread(menu, draft, next);
  }
  if (moved === 'phone' && source !== undefined) {
    const next = await pickPhoneColumn(menu, withoutConsent(choice), { reason: movedReason(menu, source.columnTitle, source.column, input) });
    return next === undefined ? 'back' : reread(menu, draft, next);
  }
  let askConsent = draft.askConsent;
  let isAsked = askConsent !== undefined;
  if (moved === 'consent' && source?.consentColumn !== undefined) {
    askConsent = movedReason(menu, source.consentTitle, source.consentColumn, input);
    isAsked = true;
  } else if (!isAsked && !draft.isConsentSettled) {
    const found = consentBefore(menu, choice, input);
    if (found?.choice !== undefined) {
      const { before } = found;
      return { ...draft, choice: found.choice, before, isConsentSettled: true, askUnclear: before.consentYesMarks !== undefined };
    }
    if (found !== undefined) return { ...draft, before: found.before, askConsent: t(menu, 'agreeAgain') };
    isAsked = consentLookingColumn(input) !== undefined;
  }
  if (isAsked) {
    const next = await pickConsentColumn(menu, choice, input, askConsent);
    if (next === undefined) return 'back';
    return { ...draft, choice: next, source: undefined, job: undefined, accepted: [], isConsentSettled: true, askConsent: undefined, askUnclear: true };
  }
  if (draft.askUnclear === true && input.consent !== undefined && input.consent.unclear.length > 0) {
    const { consent } = input;
    const accepted = acceptedBefore(draft.before, consent.unclear);
    const rest = { ...consent, unclear: consent.unclear.filter((answer) => !accepted.includes(answer)), unclearKinds: consent.unclearKinds - accepted.length };
    return withAccepted(draft, (await pickUnclear(menu, rest, accepted)) ?? accepted);
  }
  return undefined;
}

/** The list changed since `source` was described, or cannot be looked at. */
export const isChanged = (path: string, source: RunInput | undefined): boolean => inputState({ csv: path, ...(source === undefined ? {} : { input: source }) }) !== 'same';

/** The list had to be read in another way than wanted; in a changed one the place of the consent column is no longer known either. */
const readAnew = (menu: MenuContext, draft: Draft, choice: InputChoice): Draft =>
  reread(menu, draft, draft.source !== undefined && isChanged(choice.path, draft.source) ? withoutConsent(choice) : choice);

/** Reads the list and asks what is open until it can be planned; `problem`: it cannot, and why unless the user went back. */
export async function planned(menu: MenuContext, first: Draft, apps: readonly App[]): Promise<{ draft: Draft; plan: CheckPlan } | { problem?: string }> {
  let draft = first;
  for (;;) {
    const { choice, job, place, source } = draft;
    const settled = await readSettled(
      menu,
      choice,
      // What was known holds for the choice that was made then.
      (as) => menu.data.plan({ ...as, apps, out: place?.out ?? job?.report, ...(as === choice ? { job, source } : {}) }),
      (plan) => plan.input,
    );
    if (!('choice' in settled)) return settled;
    if (settled.choice !== choice) {
      draft = readAnew(menu, draft, settled.choice);
      continue;
    }
    const plan = settled.result;
    const next = await settle(menu, draft, plan.input, plan.moved);
    if (next === 'back') return {};
    if (next === undefined) return { draft: { ...draft, source: plan.source }, plan };
    draft = next;
  }
}

/** The changes a choice below a plan leads to; the same draft when the user thinks better of it. */
export async function change(menu: MenuContext, action: PlanAction, draft: Draft, { input }: CheckPlan): Promise<Draft> {
  const { choice, accepted, source } = draft;
  if (action === 'column') {
    const next = await pickPhoneColumn(menu, onSheet(choice, input.sheet), { input });
    return next === undefined ? draft : reread(menu, draft, next, source);
  }
  if (action === 'consent') {
    const next = await pickConsentColumn(menu, choice, input);
    return next === undefined ? draft : { ...draft, choice: next, job: undefined, accepted: [], isConsentSettled: true, askUnclear: true };
  }
  if (action === 'unclear' && input.consent !== undefined) {
    const next = await pickUnclear(menu, input.consent, accepted);
    return next === undefined ? draft : withAccepted(draft, next);
  }
  // The sheet.
  let sheets;
  try {
    sheets = await reading(menu, () => menu.data.sheets(choice.path));
  } catch (error) {
    return { ...draft, notice: errorText(menu, error) };
  }
  if (sheets.length < 2) return { ...draft, notice: t(menu, 'sheetSingle') };
  const next = await pickSheet(menu, choice.path, sheets, input.sheet === undefined ? {} : { current: input.sheet.index });
  if (next === undefined || next.sheet === input.sheet?.name) return draft;
  // Having said that no column tells who agreed was about the other sheet.
  return { ...reread(menu, draft, next), isConsentSettled: false };
}

export interface ListQuestion {
  /** The list to begin with; another file is asked for only when it cannot be used, and what was said about it is looked for in that one. */
  known?: KnownList | undefined;
  /** What to say when it is gone. */
  gone?: string;
  /** Asked with the file: what will be done with it, what Enter alone means, and to forget about it all. */
  purpose?: string;
  fallback?: string | undefined;
  giveUp?: { label: string; act: () => void };
}

/**
 * Do `use` with a list, and ask for another one until that leads somewhere: `use` gives where to go, or why the list is no
 * good. A file that was checked on its own under its name goes by what was said then (`source` is absent, see `settle`), and a
 * consent column that only `known` had is asked for again.
 */
export async function withList(menu: MenuContext, cfg: Config, { known, gone, ...pick }: ListQuestion, use: (draft: Draft) => Promise<Nav | { problem?: string }>): Promise<Nav> {
  let problem: string | undefined;
  if (known !== undefined) {
    const { path } = known.input;
    problem = isMissing(path) && gone !== undefined ? gone : inputProblem(menu, path);
    if (problem === undefined) {
      const ended = await use(draftOf(known));
      if ('to' in ended) return ended;
      if (ended.problem === undefined) return back;
      problem = ended.problem;
    }
  }
  for (;;) {
    const path = await pickFile(menu, cfg, { ...pick, problem });
    if (path === undefined) return back;
    const last = menu.data.lastList(path);
    const isOther = known === undefined || last !== undefined;
    const isConsentLost = isOther && known?.input.consentColumn !== undefined && last?.source?.consentColumn === undefined;
    const draft = draftOf(isOther ? { input: { path }, source: undefined } : { ...known, input: { ...known.input, path } });
    const ended = await use(isConsentLost ? { ...draft, askConsent: t(menu, 'agreeAgain') } : draft);
    if ('to' in ended) return ended;
    problem = ended.problem;
  }
}

/** A phone list the user has chosen, and what was read. */
export interface ChosenList extends KnownList {
  parsed: ParsedInput;
}

/**
 * Let the user choose a list for something that has no plan of its own. `known`: the list to begin with, asked for only if it
 * cannot be used. `undefined`: back.
 */
export async function pickList(menu: MenuContext, cfg: Config, { known, purpose }: Pick<ListQuestion, 'known' | 'purpose'>): Promise<ChosenList | undefined> {
  const settleFor = async (first: Draft): Promise<ChosenList | { problem?: string }> => {
    let draft = first;
    for (;;) {
      const { choice, source } = draft;
      const settled = await readSettled(menu, choice, (as) => readInput(as, cfg), (parsed) => parsed);
      if (!('choice' in settled)) return settled;
      const { result: input } = settled;
      if (settled.choice !== choice) {
        draft = readAnew(menu, draft, settled.choice);
        continue;
      }
      if (choice.column === undefined && (input.otherPhoneColumns.length > 0 || input.someoneElse)) {
        // There is no plan to look at here, where another column could be taken, so the guess is shown for a yes.
        const confirmed = await pickPhoneColumn(menu, onSheet(choice, input.sheet), { reason: t(menu, 'columnConfirm'), input });
        if (confirmed === undefined) return {};
        draft = reread(menu, draft, confirmed);
        continue;
      }
      const next = await settle(menu, draft, input, source === undefined ? undefined : movedPart({ csv: choice.path, input: source }, input));
      if (next === 'back') return {};
      if (next === undefined) return { ...knownOf({ ...draft, source: describeInput(choice.path, input, choice.consentYes) }), parsed: input };
      draft = next;
    }
  };
  let chosen: ChosenList | undefined;
  await withList(menu, cfg, { known, ...(purpose === undefined ? {} : { purpose }) }, async (draft) => {
    const ended = await settleFor(draft);
    if (!('parsed' in ended)) return ended;
    chosen = ended;
    return back;
  });
  return chosen;
}

/** The name of a list in a sentence. */
export const listName = (path: string): string => shown(basename(path));
