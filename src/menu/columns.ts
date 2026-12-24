import type { ConsentFacts } from '../consent.ts';
import { PhoneColumnError, safeLabel, titleHint, type ParsedInput } from '../csv.ts';
import { translator, type Translator } from '../i18n/index.ts';
import { SheetError, type ColumnChoice, type ColumnChoices, type SheetChoice } from '../input.ts';
import { isBlankCell } from '../table.ts';
import { Spinner, type Ui } from '../ui.ts';
import { errorText, t, type MenuContext } from './context.ts';
import type { InputChoice } from './data.ts';
import { pickMany, showPanel, type Panel, type PanelRow, type Text } from './widgets.ts';

/** Do `work` on a file, which can take seconds, with a sign of life where the terminal can take it back. */
export async function reading<T>(menu: MenuContext, work: () => Promise<T>): Promise<T> {
  const spinner = new Spinner(menu.host.io.output, menu.ui, t(menu, 'listReading')).start();
  try {
    return await work();
  } finally {
    spinner.stop();
  }
}

/** A column in a sentence: `"SĐT"`, or `Column 3` without a title. */
export function columnLabel(tr: Translator, title: string, index: number): string {
  const label = safeLabel(title).trim();
  return label === '' ? tr('xlsxColumn', { n: index }) : `"${label}"`;
}

/** `choice` with the sheet it was read from: once another column is named, the reader could not tell the sheets apart any more. */
export const onSheet = (choice: InputChoice, sheet: { name: string } | undefined): InputChoice => (sheet === undefined ? choice : { ...choice, sheet: sheet.name });

const warning = (ui: Ui, text: string): Text => ({ text: `${ui.icons.warn} ${text}`, paint: ui.yellow });
const upper = (text: string): string => text.toLocaleUpperCase();

export function sheetPanel(sheets: readonly SheetChoice[], reason: string | undefined, ui: Ui, tr: Translator): Panel<SheetChoice> {
  return {
    title: tr('sheetTitle'),
    body: reason === undefined ? [] : [warning(ui, reason)],
    columns: [{ title: upper(tr('sheetColName')) }, { title: upper(tr('sheetColNumbers')), align: 'right' }],
    rows: sheets.map((sheet) => ({
      value: sheet,
      cells: [safeLabel(sheet.name), sheet.numbers === undefined ? tr('sheetPickColumn') : String(sheet.numbers)],
      ...(sheet.hidden ? { detail: [tr('sheetIsHidden')] } : {}),
    })),
  };
}

const SHEET_REASONS = { excelSeveralSheets: 'sheetSeveral', excelHiddenSheets: 'sheetOnlyHidden', excelSheetMissing: 'sheetGone' } as const;

/** The sheet a person chose, the first one with the most numbers offered; everything else about the list starts over with it. */
export async function pickSheet(menu: MenuContext, path: string, sheets: readonly SheetChoice[], { reason, current }: { reason?: string; current?: number } = {}): Promise<InputChoice | undefined> {
  const best = sheets.find(({ index }) => index === current) ?? [...sheets].sort((a, b) => (b.numbers ?? 0) - (a.numbers ?? 0))[0];
  const picked = await showPanel(menu, sheetPanel(sheets, reason, menu.ui, translator(menu.lang)), { focus: best });
  return picked === undefined ? undefined : { path, sheet: picked.value.name };
}

export interface ColumnPanelOptions {
  /** Why the question comes up; absent when the user asked for it. */
  reason?: string | undefined;
  /** 1-based column that already has the other part, and so cannot be taken. */
  taken?: number | undefined;
  /** Rows of the whole list, when known: the counts may cover only the first ones. */
  total?: number | undefined;
}

/** From this width on all the examples of a column fit on its line. */
const WIDE = 72;

/** One row per column that has a title or anything in it. */
function columnRows(columns: ColumnChoices, count: (column: ColumnChoice) => number, ui: Ui, tr: Translator, row: (column: ColumnChoice) => Partial<PanelRow<number>>): PanelRow<number>[] {
  return columns.columns.filter(({ title, filled }) => title !== '' || filled > 0).map((column) => ({
    value: column.index,
    cells: [column.title === '' ? tr('xlsxColumn', { n: column.index }) : column.title, `${count(column)}/${columns.rows}`, column.samples.slice(0, ui.columns < WIDE ? 2 : undefined).join(' · ')],
    ...row(column),
  }));
}

const countedNote = ({ rows }: ColumnChoices, total: number | undefined, tr: Translator): string[] => (rows === total ? [] : [tr('columnCounted', { rows })]);

/** The columns to choose the phone numbers from; the value is the 1-based column. */
export function phoneColumnPanel(columns: ColumnChoices, { reason, taken, total }: ColumnPanelOptions, ui: Ui, tr: Translator): Panel<number> {
  return {
    title: tr('columnTitle'),
    body: reason === undefined ? [] : [warning(ui, reason)],
    columns: [{ title: upper(tr('columnColName')) }, { title: upper(tr('columnColPhones')), align: 'right' }, { title: upper(tr('columnColSamples')) }],
    rows: columnRows(columns, ({ phones }) => phones, ui, tr, ({ index, title }) => ({
      ...(index === taken ? { off: tr('columnIsConsent') } : {}),
      ...(titleHint(title)?.other === true ? { detail: [warning(ui, tr('columnOther'))] } : {}),
    })),
    notes: countedNote(columns, total, tr),
  };
}

/** The columns to choose the consent from, with "none" first (value 0): the user's list needs no such column. */
export function consentColumnPanel(columns: ColumnChoices, { reason, taken, total }: ColumnPanelOptions, ui: Ui, tr: Translator): Panel<number> {
  return {
    title: tr('agreeTitle'),
    body: [...(reason === undefined ? [] : [warning(ui, reason)]), tr('agreeHow')],
    columns: [{ title: upper(tr('columnColName')) }, { title: upper(tr('agreeColYes')), align: 'right' }, { title: upper(tr('columnColSamples')) }],
    rows: [
      { value: 0, cells: [tr('agreeNone'), '', tr('agreeNoneMeans')] },
      ...columnRows(columns, ({ agreed }) => agreed, ui, tr, ({ index }) => (index === taken ? { off: tr('columnIsPhone') } : {})),
    ],
    notes: countedNote(columns, total, tr),
  };
}

/** The columns of a list, after the user has chosen a sheet where that is needed; `undefined`: back, or the list cannot be read. */
async function columnsOf(menu: MenuContext, choice: InputChoice): Promise<{ choice: InputChoice; columns: ColumnChoices } | undefined> {
  let from = choice;
  for (;;) {
    let several: SheetError;
    try {
      const columns = await reading(menu, () => menu.data.columns(from));
      return { choice: onSheet(from, columns.sheet), columns };
    } catch (error) {
      if (!(error instanceof SheetError)) {
        menu.say(t(menu, 'commandError', { error: errorText(menu, error) }));
        return undefined;
      }
      several = error;
    }
    const picked = await pickSheet(menu, choice.path, several.choices, { reason: t(menu, SHEET_REASONS[several.key]) });
    if (picked === undefined) return undefined;
    from = picked;
  }
}

/** Let the user say which column has the phone numbers. `input`: the list as it was read last, if it could be. */
export async function pickPhoneColumn(menu: MenuContext, choice: InputChoice, { reason, input }: { reason?: string; input?: ParsedInput | undefined } = {}): Promise<InputChoice | undefined> {
  const found = await columnsOf(menu, choice);
  if (found === undefined) return undefined;
  const { columns } = found;
  const own = columns.columns.filter(({ title }) => titleHint(title)?.other !== true);
  const best = [...own].sort((a, b) => b.phones - a.phones)[0]?.index ?? 1;
  const panel = phoneColumnPanel(columns, { reason, taken: input?.consent?.column, total: input?.rows }, menu.ui, translator(menu.lang));
  const picked = await showPanel(menu, panel, { focus: input?.entries.some(({ phone }) => phone !== null) === true ? input.columnNumber : best });
  return picked === undefined ? undefined : { ...found.choice, column: String(picked.value) };
}

/** Let the user say which column tells who agreed, or that none does. */
export async function pickConsentColumn(menu: MenuContext, choice: InputChoice, input: ParsedInput, reason?: string): Promise<InputChoice | undefined> {
  const found = await columnsOf(menu, onSheet(choice, input.sheet));
  if (found === undefined) return undefined;
  const panel = consentColumnPanel(found.columns, { reason, taken: input.columnNumber, total: input.rows }, menu.ui, translator(menu.lang));
  const picked = await showPanel(menu, panel, { focus: input.consent?.column ?? consentLookingColumn(input) ?? 0 });
  if (picked === undefined) return undefined;
  const { consentColumn: _column, consentYes: _yes, ...rest } = found.choice;
  return picked.value === 0 ? rest : { ...rest, consentColumn: String(picked.value) };
}

/** "Đồng ý" and what other languages call it. Without its marks, `dong y` is also in "hợp đồng y tế" (a medical contract). */
const CONSENT_TITLE = /đồng ý|đồng thuận|(?<!hop )\bdong ?y\b|\bconsent|\bagreed?\b|\bopt(?:ed)? ?in\b|setuju|동의|同意/;

/** A column whose title is about consent and that has something in it: worth an offer, never used without a word of the user. */
export function consentLookingColumn({ titles, columnNumber, table }: Pick<ParsedInput, 'titles' | 'columnNumber' | 'table'>): number | undefined {
  const at = titles.findIndex((title, column) => {
    if (column + 1 === columnNumber || !CONSENT_TITLE.test(title.normalize('NFC').toLowerCase().replace(/[_-]+/g, ' '))) return false;
    return table?.rows.some((row, n) => n > table.headerIndex && !isBlankCell(row[column])) === true;
  });
  return at < 0 ? undefined : at + 1;
}

/** An answer of the consent column that is neither a clear yes nor a clear no, and on how many rows it stands. */
export type UnclearAnswer = ConsentFacts['unclear'][number];

export function unclearPanel(answers: readonly UnclearAnswer[], more: number, tr: Translator): Panel<UnclearAnswer> {
  return {
    title: tr('unclearTitle'),
    body: [tr('unclearHow')],
    columns: [{ title: upper(tr('unclearColAnswer')) }, { title: upper(tr('unclearColRows')), align: 'right' }],
    rows: answers.map((answer) => ({ value: answer, cells: [`"${safeLabel(answer.text)}"`, String(answer.rows)] })),
    notes: more > 0 ? [tr('unclearMore', { count: more })] : [],
    backHint: tr('unclearKeep'),
  };
}

/** Which unclear answers count as a yes in this check; those in `accepted` already do. `undefined`: nothing changes. */
export async function pickUnclear(menu: MenuContext, { unclear, unclearKinds }: ConsentFacts, accepted: readonly UnclearAnswer[]): Promise<UnclearAnswer[] | undefined> {
  const panel = unclearPanel([...accepted, ...unclear], unclearKinds - unclear.length, translator(menu.lang));
  return pickMany(menu, () => panel, { ticked: accepted, required: t(menu, 'unclearNone') });
}

/** A list that could be read, and how; or that it could not, with the reason unless the user went back. */
export type Settled<T> = { choice: InputChoice; result: T } | { problem?: string };

/**
 * Read a list, asking for the sheet or the phone column until that works: when only a person can choose, and when the column
 * has no usable number.
 */
export async function readSettled<T>(menu: MenuContext, start: InputChoice, read: (choice: InputChoice) => Promise<T>, inputOf: (result: T) => ParsedInput): Promise<Settled<T>> {
  let choice = start;
  for (;;) {
    let failure: SheetError | PhoneColumnError | undefined;
    let empty: ParsedInput | undefined;
    try {
      const result = await reading(menu, () => read(choice));
      empty = inputOf(result);
      if (empty.entries.some(({ phone }) => phone !== null)) return { choice, result };
    } catch (error) {
      if (!(error instanceof SheetError || error instanceof PhoneColumnError)) return { problem: errorText(menu, error) };
      failure = error;
    }
    let next: InputChoice | undefined;
    if (failure instanceof SheetError) next = await pickSheet(menu, choice.path, failure.choices, { reason: t(menu, SHEET_REASONS[failure.key]) });
    else if (empty === undefined) next = await pickPhoneColumn(menu, choice, { reason: t(menu, failure?.choices.length === 0 ? 'columnNotFound' : 'columnUndecided') });
    else {
      const name = columnLabel(translator(menu.lang), empty.hasHeader ? empty.column : '', empty.columnNumber);
      next = await pickPhoneColumn(menu, onSheet(choice, empty.sheet), { reason: t(menu, 'columnEmpty', { name }), input: empty });
    }
    if (next === undefined) return {};
    choice = next;
  }
}
