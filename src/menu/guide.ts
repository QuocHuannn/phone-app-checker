import { translator, type Translator } from '../i18n/index.ts';
import { canSelect } from '../select.ts';
import { wrap, type Ui } from '../ui.ts';
import type { MenuContext } from './context.ts';
import { back, type Nav } from './nav.ts';
import { showPanel, type Panel, type PanelAction, type Text } from './widgets.ts';

/** Heading first. The answers are named as the result file names them. */
const sectionsOf = (tr: Translator): [string, ...string[]][] => [
  [tr('guideStart'), tr('guideStartWhat'), tr('guideStartLogin'), tr('guideStartCheck'), tr('guideStartResult')],
  [tr('guideConsent'), tr('guideConsentText'), tr('guideConsentColumn')],
  [tr('guidePlan'), tr('guidePlanText'), tr('guidePlanLimit'), tr('guidePlanContinue')],
  [
    tr('guideAnswers'),
    tr('guideAnswerYes', { answer: tr('xlsxYes') }),
    tr('guideAnswerNotFound', { answer: tr('xlsxNotFound') }),
    tr('guideAnswerUnknown', { answer: tr('xlsxUnknown') }),
    tr('guideAnswerScope'),
    tr('guideAnswerTrial'),
  ],
  [tr('guideAccounts'), tr('guideAccountsText')],
  [tr('guideBlocked'), tr('guideBlockedLimited'), tr('guideBlockedOut')],
  [tr('guideData'), tr('guideDataText')],
];

export type GuideStep = 'next' | 'previous' | 'done';

/** What stands around the text of a page: the frame, three choices, a hint of up to two lines, and the line that stays free. */
const AROUND_PAGE = 8;

/**
 * The guide in pages that fit the window. A section is only broken, between two of its paragraphs, when it is longer than
 * a page. Not `paged`, for a terminal without single keys: everything on one page, to be read in order.
 */
export function guidePages(ui: Ui, tr: Translator, isPaged: boolean): Panel<GuideStep>[] {
  const room = isPaged ? Math.max(4, ui.rows - AROUND_PAGE) : Infinity;
  const heightOf = (lines: readonly string[]): number => lines.reduce((sum, line) => sum + wrap(line, ui.columns - 3).length, 0);
  const pages: { body: Text[]; used: number }[] = [];
  /** Adds lines that belong together, after a gap when they do not start the page. */
  const add = (block: readonly Text[], height: number, gap: number): void => {
    let page = pages.at(-1);
    if (page === undefined || page.used + gap + height > room) pages.push((page = { body: [], used: 0 }));
    else if (gap > 0) {
      page.body.push('');
      page.used += gap;
    }
    page.body.push(...block);
    page.used += height;
  };
  for (const [title, ...texts] of sectionsOf(tr)) {
    const heading = { text: title, paint: (text: string) => ui.accent(ui.bold(text)) };
    const paragraphs = texts.map((text) => `  ${text}`);
    const height = heightOf([title, ...paragraphs]);
    if (height <= room) add([heading, ...paragraphs], height, 1);
    else {
      const [first = '', ...rest] = paragraphs;
      add([heading, first], heightOf([title, first]), 1);
      for (const paragraph of rest) add([paragraph], heightOf([paragraph]), 0);
    }
  }
  return pages.map(({ body }, n): Panel<GuideStep> => {
    const next: PanelAction<GuideStep>[] = n + 1 < pages.length ? [{ value: 'next', label: tr('guideNext') }] : [];
    const previous: PanelAction<GuideStep>[] = n > 0 ? [{ value: 'previous', label: tr('guidePrevious') }] : [];
    const done: PanelAction<GuideStep> = { value: 'done', label: tr('guideDone') };
    return {
      title: pages.length === 1 ? tr('guideTitle') : `${tr('guideTitle')} · ${tr('guidePage', { n: n + 1, m: pages.length })}`,
      body,
      // Enter alone reads on, and closes the guide on its last page.
      ...(isPaged ? { actions: next.length > 0 ? [...next, ...previous, done] : [done, ...previous] } : {}),
    };
  });
}

/** `H`: how the program is used, what its answers mean and how not to lose an account. */
export async function guideScreen(menu: MenuContext): Promise<Nav> {
  let n = 0;
  for (;;) {
    // Again for every page: the window may have another size by now.
    const pages = guidePages(menu.ui, translator(menu.lang), canSelect(menu.host.io, menu.ui));
    n = Math.min(n, pages.length - 1);
    const step = (await showPanel(menu, pages[n] as Panel<GuideStep>))?.value;
    if (step === 'next') n += 1;
    else if (step === 'previous') n -= 1;
    else return back;
  }
}
