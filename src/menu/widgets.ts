import { translator, type Translator } from '../i18n/index.ts';
import { canSelect, runKeys, scrollTo, wrapAfter, type Closing } from '../select.ts';
import { displayWidth, strip, truncate, wrap, type BoxLine, type Paint, type Tone, type Ui } from '../ui.ts';
import { shown, type MenuContext } from './context.ts';
import { askLine } from './prompts.ts';

/** A line or a table cell; the caller makes it terminal-safe. With `paint` it keeps that colour, also in the highlighted row. */
export type Text = string | BoxLine;

export interface PanelColumn {
  title: string;
  /** Numbers end at the right of their column. */
  align?: 'right';
}

export interface PanelRow<V> {
  /** One per column. The last one is wrapped when the window is narrow, the others are cut. */
  cells: readonly Text[];
  /** What choosing the row gives, different for every row and action of a panel; absent: a row that can only be read. */
  value?: V;
  /** Pressing it chooses the row at once (ticks it in a checklist). `b` and `q` are taken. */
  key?: string;
  /** Why the row cannot be chosen now. */
  off?: string;
  /** Shown below the table while the row is highlighted; a numbered list shows it under the row. More than 4 lines may be cut in a low window. */
  detail?: readonly Text[];
  /** Other keys that work on this row, for the hint line. */
  keys?: readonly { key: string; label: string }[];
}

/** A choice below the frame. */
export interface PanelAction<V> {
  value: V;
  label: string;
  key?: string;
  /** Why it cannot be chosen now, shown behind the label. */
  off?: string;
  detail?: readonly Text[];
}

/** One framed screen as plain data: `panelLines` turns it into rows of text, `showPanel` and `pickMany` let the user act on it. */
export interface Panel<V> {
  title: string;
  /** Puts the state's icon and colour on the title. */
  tone?: Exclude<Tone, 'info'>;
  /** Lines above the table; an empty string is a gap. */
  body?: readonly Text[];
  columns?: readonly PanelColumn[];
  rows?: readonly PanelRow<V>[];
  /** Lines below the table. */
  notes?: readonly Text[];
  actions?: readonly PanelAction<V>[];
  /** What Enter does with a highlighted row, for the hint line (default "select"). */
  enterLabel?: string;
  /** The way out, for the hint line (default "Esc or b back"). */
  backHint?: string;
}

/** What the user has done with a panel so far; every field has a default for a panel that was just opened. */
export interface PanelView<V> {
  /** Highlighted choice, counting the rows with a value and then the actions. */
  focus?: number;
  /** Rows ticked in a checklist; absent: not a checklist. */
  ticked?: ReadonlySet<V>;
  /** First line of the frame's content to show when it is too long and no row of the table is highlighted. */
  scroll?: number;
  /** Why the last key did nothing. */
  problem?: string;
  /** Print every choice with what to type for it, for a terminal without single keys (default: when `ui` is plain). */
  numbered?: boolean;
}

/** Widest a panel is drawn: longer lines are hard to read. */
const PANEL_MAX = 100;
/** Narrowest a column is cut to, and the last one wrapped to. */
const COLUMN_MIN = 6;
const LAST_COLUMN_MIN = 12;

interface Choice<V> {
  value: V;
  key: string | undefined;
  off: string | undefined;
  detail: readonly Text[];
  keys: readonly { key: string; label: string }[];
  /** Set for an action. */
  label?: string;
}

/** Everything that can be highlighted, in the order the arrow keys go through it. */
function choicesOf<V>({ rows = [], actions = [] }: Panel<V>): Choice<V>[] {
  const choices: Choice<V>[] = [];
  for (const { value, key, off, detail = [], keys = [] } of rows) if (value !== undefined) choices.push({ value, key, off, detail, keys });
  for (const { value, key, off, detail = [], label } of actions) choices.push({ value, key, off, detail, keys: [], label });
  return choices;
}

/** What to type for each choice of a numbered list: its own key, else the next number that is not somebody's key. */
function numbersFor(choices: readonly Choice<unknown>[]): string[] {
  const taken = new Set(choices.map(({ key }) => key));
  let next = 0;
  return choices.map(({ key }) => {
    if (key !== undefined) return key;
    do next += 1;
    while (taken.has(String(next)));
    return String(next);
  });
}

const pad = (text: string, width: number, align?: 'right'): string => {
  const gap = ' '.repeat(Math.max(0, width - displayWidth(text)));
  return align === 'right' ? `${gap}${text}` : `${text}${gap}`;
};

const plainOf = (text: Text): string => (typeof text === 'string' ? text : text.text);

/** Lines wrapped to `width`, each piece in its colour. */
function flow(lines: readonly Text[], width: number): string[] {
  return lines.flatMap((line) => {
    const paint = typeof line === 'string' ? undefined : line.paint;
    return wrap(plainOf(line), width).map((part) => (paint === undefined ? part : paint(part)));
  });
}

/** The columns' widths and the gap between them, so that a row fits in `width`; the last column gives way first. */
function columnWidths(cells: readonly (readonly string[])[], width: number): { widths: number[]; gap: number } {
  const count = Math.max(0, ...cells.map((row) => row.length));
  const widths = Array.from({ length: count }, (_, i) => Math.max(0, ...cells.map((row) => displayWidth(row[i] ?? ''))));
  const sum = widths.reduce((total, column) => total + column, 0);
  const gap = sum + 3 * (count - 1) <= width ? 3 : 2;
  let over = sum + gap * (count - 1) - width;
  const last = count - 1;
  if (over <= 0 || last < 0) return { widths, gap };
  const give = Math.min(over, Math.max(0, (widths[last] ?? 0) - LAST_COLUMN_MIN));
  widths[last] = (widths[last] ?? 0) - give;
  over -= give;
  while (over > 0) {
    const widest = widths.slice(0, last).reduce((best, column, i) => (column > (widths[best] ?? 0) ? i : best), 0);
    if (last === 0 || (widths[widest] ?? 0) <= COLUMN_MIN) break;
    widths[widest] = (widths[widest] ?? 0) - 1;
    over -= 1;
  }
  return { widths, gap };
}

/**
 * The table as lines: the header, and one block per row. `lead` is what stands before a row (pointer, key, tick),
 * the same width for all of them; `paintRow` colours what has no colour of its own.
 */
function tableLines<V>(panel: Panel<V>, ui: Ui, width: number, lead: (row: PanelRow<V>) => string, paintRow: (row: PanelRow<V>) => Paint | undefined): { header: string[]; rows: string[][] } {
  const { columns = [], rows = [] } = panel;
  const leads = rows.map(lead);
  const indent = Math.max(0, ...leads.map(displayWidth));
  const titles = columns.map(({ title }) => title);
  const { widths, gap } = columnWidths([titles, ...rows.map((row) => row.cells.map(plainOf))], width - indent);
  const last = widths.length - 1;
  const block = (cells: readonly Text[], start: string, base: Paint | undefined): string[] => {
    // The last cell takes as many lines as it needs; the others stand on the first one.
    const tail = wrap(plainOf(cells[last] ?? ''), Math.max(4, widths[last] ?? 0));
    return tail.map((part, line) => {
      let out = '';
      // What stands between two cells with a colour of their own is painted in one go.
      let run = pad(line === 0 ? start : '', indent);
      const flush = (): void => {
        out += base === undefined || run === '' ? run : base(run);
        run = '';
      };
      widths.forEach((column, i) => {
        const cell = cells[i] ?? '';
        const text = i === last ? part : line === 0 ? truncate(plainOf(cell), column, ui.icons.ellipsis) : '';
        const padded = i === last && columns[i]?.align !== 'right' ? text : pad(text, column, columns[i]?.align);
        if (typeof cell === 'string' || cell.paint === undefined) run += padded;
        else {
          flush();
          out += cell.paint(padded);
        }
        if (i < last) run += ' '.repeat(gap);
      });
      flush();
      // Only a window too narrow for the narrowest columns gets here with a longer line.
      return truncate(out.trimEnd(), width, ui.icons.ellipsis);
    });
  };
  return {
    header: columns.length === 0 ? [] : block(titles, '', ui.accent),
    rows: rows.map((row, i) => block(row.cells, leads[i] ?? '', paintRow(row))),
  };
}

/** The keys that work now, as one dim line; a narrow window drops the obvious ones, then breaks the line between two keys. */
function hintLines<V>(panel: Panel<V>, ui: Ui, tr: Translator, choices: readonly Choice<V>[], at: Choice<V> | undefined, isChecklist: boolean, isCut: boolean): string[] {
  const enter = panel.enterLabel === undefined ? tr(isChecklist ? 'keyHintDone' : 'keyHintSelect') : `Enter ${panel.enterLabel}`;
  const hints = [
    ...(choices.length > 1 ? [tr('keyHintNavigate')] : []),
    ...(isChecklist ? [tr('keyHintTick')] : []),
    ...(isChecklist || (at !== undefined && at.off === undefined) ? [at?.label === undefined ? enter : tr('keyHintSelect')] : []),
    ...(choices.some(({ key }) => key !== undefined) ? [tr('keyHintRowKey')] : []),
    ...(at?.keys ?? []).map(({ key, label }) => `${key} ${label}`),
    ...(isCut ? [tr('keyHintScroll')] : []),
    panel.backHint ?? tr('keyHintBack'),
  ];
  const width = ui.columns - 1;
  for (const obvious of [tr('keyHintRowKey'), tr('keyHintNavigate')]) {
    if (displayWidth(hints.join(' · ')) > width && hints.includes(obvious)) hints.splice(hints.indexOf(obvious), 1);
  }
  return strip(ui, hints, ' · ', width).flatMap((line) => wrap(line, width)).map(ui.dim);
}

interface Layout {
  lines: string[];
  /** How far one PgDn goes, and the furthest `scroll` that shows something new. */
  page: number;
  maxScroll: number;
}

/**
 * The framed screen for a terminal with single keys: at most `ui.rows - 1` rows of at most `ui.columns - 1` columns.
 * `isCut`: the content is known not to fit, so the hint line names the keys that show the rest.
 */
function framed<V>(panel: Panel<V>, ui: Ui, tr: Translator, view: PanelView<V>, isCut = false): Layout {
  const { icons } = ui;
  const { ticked } = view;
  const { rows = [], actions = [], tone } = panel;
  const choices = choicesOf(panel);
  const at = choices[view.focus ?? firstFocus(panel)];
  const width = Math.min(ui.columns - 1, PANEL_MAX);
  const inner = width - 2;
  const selected = (text: string): string => ui.accent(ui.bold(text));
  const pointer = (isAt: boolean): string => pad(isAt ? icons.pointer : '', displayWidth(icons.pointer) + 1);
  const keyWidth = (keys: readonly (string | undefined)[]): number => Math.max(0, ...keys.map((key) => (key === undefined ? 0 : displayWidth(key) + 1)));

  const canChooseRow = rows.some(({ value }) => value !== undefined);
  const rowKeys = keyWidth(rows.map(({ key }) => key));
  const isAt = (item: { value?: V }): boolean => at !== undefined && item.value === at.value;
  const table = tableLines(
    panel,
    ui,
    inner,
    (row) => {
      if (!canChooseRow) return '';
      const tick = ticked === undefined || row.value === undefined ? '' : `${ticked.has(row.value) ? icons.ticked : icons.unticked} `;
      return `${pointer(isAt(row))}${pad(row.key ?? '', rowKeys)}${tick}`;
    },
    (row) => (isAt(row) ? selected : row.off === undefined ? undefined : ui.dim),
  );

  const actionKeys = keyWidth(actions.map(({ key }) => key));
  const actionBlocks = actions.map((action) => {
    const paint = isAt(action) ? selected : action.off === undefined ? String : ui.dim;
    const label = action.off === undefined ? action.label : `${action.label} (${action.off})`;
    return wrapAfter(`${pointer(isAt(action))}${pad(action.key ?? '', actionKeys)}`, label, ui.columns - 1).map(paint);
  });

  const warning = (text: string): Text => ({ text: `${icons.warn} ${text}`, paint: ui.yellow });
  // The reason an action is off already stands behind its label.
  const detailOf = (choice: Choice<V> | undefined): string[] =>
    choice === undefined ? [] : flow([...(choice.off === undefined || choice.label !== undefined ? [] : [warning(choice.off)]), ...choice.detail], inner);
  const problem = view.problem === undefined ? [] : flow([warning(view.problem)], inner);
  const detail = [...problem, ...detailOf(at)];
  // Room for the longest detail keeps the rows below in place while the highlight moves.
  const tallest = Math.max(0, ...choices.map((choice) => detailOf(choice).length));
  const hint = hintLines(panel, ui, tr, choices, at, ticked !== undefined, isCut);

  const sections = [flow(panel.body ?? [], inner), [...table.header, ...table.rows.flat()], flow(panel.notes ?? [], inner)];
  const join = (gap: readonly string[]): { content: string[]; tableAt: number } => {
    const content: string[] = [];
    let tableAt = 0;
    sections.forEach((section, i) => {
      if (section.length === 0) return;
      if (content.length > 0) content.push(...gap);
      if (i === 1) tableAt = content.length;
      content.push(...section);
    });
    return { content, tableAt };
  };

  // Gaps, then the reserved detail lines, are given up before anything the user has to read.
  const room = ui.rows - 1 - 2 - hint.length;
  const actionLines = actionBlocks.flat();
  let { content, tableAt } = join(['']);
  let below = tallest > detail.length ? [...detail, ...Array<string>(tallest - detail.length).fill('')] : detail;
  if (below.length > 0 && content.length > 0) below = ['', ...below];
  const over = (): number => content.length + below.length + actionLines.length - room;
  if (over() > 0) below = detail.length > 0 && content.length > 0 ? ['', ...detail] : detail;
  if (over() > 0) {
    ({ content, tableAt } = join([]));
    below = detail;
  }

  let contentRoom = content.length;
  let actionRoom = actionLines.length;
  let detailRoom = below.length;
  let left = over();
  for (const [least, leastDetail] of [[5, 4], [3, 2], [1, 0]] as const) {
    while (left > 0) {
      if (contentRoom > least && (contentRoom >= actionRoom || actionRoom <= least)) contentRoom -= 1;
      else if (actionRoom > least) actionRoom -= 1;
      else if (detailRoom > leastDetail) detailRoom -= 1;
      else break;
      left -= 1;
    }
  }

  // The longer hint line can take a row more, so what fits is worked out anew with it.
  if (contentRoom < content.length && !isCut) return framed(panel, ui, tr, view, true);

  const rowAt = rows.findIndex((row) => row.value !== undefined && isAt(row));
  let from = view.scroll ?? 0;
  let to = from + Math.max(1, contentRoom - 2);
  if (rowAt >= 0 && view.scroll === undefined) {
    from = tableAt + table.header.length + table.rows.slice(0, rowAt).reduce((sum, block) => sum + block.length, 0);
    to = from + (table.rows[rowAt]?.length ?? 1);
  }
  const visible = scrollTo(content, from, to, contentRoom, ui);
  // The column titles stay when the table scrolls.
  if (rowAt >= 0 && view.scroll === undefined && visible.top > tableAt && contentRoom > 2) visible.lines[0] = table.header[0] ?? visible.lines[0] ?? '';

  const actionAt = actions.findIndex(isAt);
  const actionFrom = actionBlocks.slice(0, Math.max(0, actionAt)).reduce((sum, block) => sum + block.length, 0);
  const visibleActions = scrollTo(actionLines, actionFrom, actionFrom + (actionBlocks[actionAt]?.length ?? 1), actionRoom, ui);

  if (detailRoom > 0 && detailRoom < below.length) below = [...below.slice(0, detailRoom - 1), ui.dim(icons.ellipsis)];
  const bar = ui.accent(icons.bar);
  const lines = [
    titleLine(panel.title, tone, ui, width),
    ...[...visible.lines, ...below.slice(0, detailRoom)].map((line) => (line === '' ? bar : `${bar} ${line}`)),
    ui.accent(`${icons.bottomLeft}${icons.rule.repeat(width - 1)}`),
    ...visibleActions.lines,
    ...hint,
  ];
  return { lines: lines.slice(0, Math.max(1, ui.rows - 1)), page: Math.max(1, contentRoom - 2), maxScroll: isCut ? content.length - contentRoom + 2 : 0 };
}

/** The top of the frame; a state's icon and colour are on the title alone. */
function titleLine(title: string, tone: Panel<unknown>['tone'], ui: Ui, width: number): string {
  const { icons } = ui;
  const state = tone === undefined ? undefined : { ok: { icon: icons.ok, paint: ui.green }, warn: { icon: icons.warn, paint: ui.yellow }, error: { icon: icons.fail, paint: ui.red } }[tone];
  const text = truncate(state === undefined ? title : `${state.icon} ${title}`, width - 6, icons.ellipsis);
  const rule = icons.rule.repeat(Math.max(1, width - displayWidth(text) - 4));
  return `${ui.accent(`${icons.topLeft}${icons.rule} `)}${(state?.paint ?? ui.accent)(ui.bold(text))}${ui.accent(` ${rule}`)}`;
}

/** The same facts as lines to be read in order, each choice with what to type for it. Nothing is cut to the window's height. */
function numbered<V>(panel: Panel<V>, ui: Ui, { ticked, problem }: PanelView<V>): string[] {
  const { icons } = ui;
  const width = ui.columns - 1;
  const { rows = [], actions = [], tone, title, enterLabel } = panel;
  const choices = choicesOf(panel);
  const numbers = numbersFor(choices);
  const numberWidth = Math.max(0, ...numbers.map(displayWidth)) + 2;
  const icon = tone === undefined ? '' : `${{ ok: icons.ok, warn: icons.warn, error: icons.fail }[tone]} `;
  const numberOf = new Map(choices.map((choice, i) => [choice.value, numbers[i] ?? '']));
  const canChooseRow = rows.some(({ value }) => value !== undefined);
  const table = tableLines(
    panel,
    ui,
    width,
    (row) => {
      if (!canChooseRow) return '  ';
      if (row.value === undefined) return ' '.repeat(numberWidth + 2);
      const tick = ticked === undefined ? '' : `${ticked.has(row.value) ? icons.ticked : icons.unticked} `;
      return `  ${pad(`${numberOf.get(row.value) ?? ''}.`, numberWidth)}${tick}`;
    },
    () => undefined,
  );
  const more = (choice: Choice<V> | undefined, number: string): string[] => {
    if (choice === undefined) return [];
    const { off, label: actionLabel, detail, keys } = choice;
    const lines = [
      ...(off === undefined || actionLabel !== undefined ? [] : [off]),
      ...detail,
      ...(enterLabel === undefined || off !== undefined || actionLabel !== undefined ? [] : [`${number} = ${enterLabel}`]),
      ...keys.map(({ key, label }) => `${key}${number} = ${label}`),
    ];
    return flow(lines, width - 6).map((line) => `      ${line}`);
  };
  let choice = 0;
  const tableBlock = rows.flatMap((row, i) => {
    const block = table.rows[i] ?? [];
    if (row.value === undefined) return block;
    const extra = more(choices[choice], numbers[choice] ?? '');
    choice += 1;
    return [...block, ...extra];
  });
  const actionBlock = actions.flatMap((action, i) => {
    const number = numbers[choices.length - actions.length + i] ?? '';
    const label = action.off === undefined ? action.label : `${action.label} (${action.off})`;
    return [...wrapAfter(`  ${number}. `, label, width), ...more(choices[choices.length - actions.length + i], number)];
  });
  return [
    '',
    ui.bold(`${icon}${title}`),
    ...flow(panel.body ?? [], width),
    ...table.header,
    ...tableBlock,
    ...flow(panel.notes ?? [], width),
    ...actionBlock,
    ...(problem === undefined ? [] : flow([`${icons.warn} ${problem}`], width)),
  ];
}

/** The rows of a panel as they appear on screen, for tests and for screens that only print. Pure: the same input gives the same rows. */
export function panelLines<V>(panel: Panel<V>, ui: Ui, tr: Translator, view: PanelView<V> = {}): string[] {
  return (view.numbered ?? !ui.rich) ? numbered(panel, ui, view) : framed(panel, ui, tr, view).lines;
}

/** Highlighted when a panel opens: `wanted`, else the first action that can be chosen, else the first such row. */
function firstFocus<V>(panel: Panel<V>, wanted?: V): number {
  const choices = choicesOf(panel);
  const asked = wanted === undefined ? -1 : choices.findIndex(({ value }) => value === wanted);
  if (asked >= 0) return asked;
  const action = choices.findIndex(({ label, off }) => label !== undefined && off === undefined);
  return Math.max(0, action >= 0 ? action : choices.findIndex(({ off }) => off === undefined));
}

/** Runs a panel on single keys; `enter` and `key` decide what a key gives, `undefined` when the user goes back. */
function runPanel<V, R>(
  menu: MenuContext,
  panelOf: () => Panel<V>,
  view: PanelView<V> & { focus: number },
  act: {
    enter: (choice: Choice<V> | undefined) => Closing<R | undefined> | undefined;
    key?: (key: string, choice: Choice<V>) => Closing<R | undefined> | undefined;
    tick?: (choice: Choice<V>) => undefined;
    text?: (text: string) => Closing<R | undefined>;
    open?: (redraw: () => void) => void;
  },
): Promise<R | undefined> {
  const tr = translator(menu.lang);
  let layout: Layout = { lines: [], page: 1, maxScroll: 0 };
  const scrollBy = (rows: number): undefined => {
    const before = view.scroll ?? 0;
    // Leaving either end uncovers a marker in place of a line, so that first step is two lines: one would change nothing.
    const isEnd = before === (rows > 0 ? 0 : layout.maxScroll);
    view.scroll = Math.max(0, Math.min(before + (isEnd && Math.abs(rows) === 1 ? 2 * rows : rows), layout.maxScroll));
  };
  return runKeys<R | undefined>(menu.host.io, menu.ui, {
    lines: () => {
      layout = framed(panelOf(), menu.ui, tr, view);
      return layout.lines;
    },
    ...(act.text === undefined ? {} : { onText: act.text }),
    ...(act.open === undefined ? {} : { onOpen: act.open }),
    onKey: (key) => {
      const choices = choicesOf(panelOf());
      const at = choices[view.focus];
      const moveTo = (focus: number): undefined => {
        view.focus = (focus + choices.length) % choices.length;
        view.scroll = undefined;
      };
      view.problem = undefined;
      switch (key.name) {
        case 'up':
        case 'down': {
          const step = key.name === 'up' ? -1 : 1;
          // Without a choice to go to, the arrows move through a text that is longer than the window.
          return choices.length > 1 ? moveTo(view.focus + step) : scrollBy(step);
        }
        case 'home':
          return choices.length > 0 ? moveTo(0) : undefined;
        case 'end':
          return choices.length > 0 ? moveTo(choices.length - 1) : undefined;
        case 'pageup':
          return scrollBy(-layout.page);
        case 'pagedown':
          return scrollBy(layout.page);
        case 'enter':
          return act.enter(at);
        case 'esc':
          return { result: undefined };
        case 'char': {
          const char = key.char.toLowerCase();
          const byKey = choices.find((choice) => choice.key?.toLowerCase() === char);
          if (byKey !== undefined) {
            view.focus = choices.indexOf(byKey);
            return act.tick === undefined ? act.enter(byKey) : act.tick(byKey);
          }
          // Without ticks the space bar does what Enter does, as on a button.
          if (at !== undefined && char === ' ') return (act.tick ?? act.enter)(at);
          const rowKey = at?.keys.find((candidate) => candidate.key.toLowerCase() === char);
          if (at !== undefined && rowKey !== undefined) return act.key?.(rowKey.key, at);
          return char === 'b' || char === 'q' ? { result: undefined } : undefined;
        }
        default:
          return undefined;
      }
    },
  });
}

/** Nobody has read a screen that has been there for a shorter time than this. */
const UNREAD_MS = 500;

/**
 * Tells an Enter meant for this screen from one meant for the screen before: pressed twice, several times in a row or held
 * down, it counts only after a pause.
 */
class EnterPause {
  private quietSince = performance.now();

  /** The screen is there from now on. */
  start(): void {
    this.quietSince = performance.now();
  }

  isTooEarly(): boolean {
    const now = performance.now();
    const isEarly = now - this.quietSince < UNREAD_MS;
    if (isEarly) this.quietSince = now;
    return isEarly;
  }
}

/** What the user chose in a panel: the row or action, and the row key when one was pressed instead of Enter. */
export interface PanelResult<V> {
  value: V;
  key?: string;
}

export interface PanelOptions<V> {
  /** Highlighted at first (compared with `===`). Default: the first action, else the first row. */
  focus?: V;
  /** The panel takes files: what a dropped or pasted text (or, in a numbered list, a typed one) means. Absent: such text is ignored. */
  fromText?: (text: string) => V;
  /** Enter starts something that cannot be taken back: it does not count before the panel can have been read. */
  unhurried?: boolean;
  /**
   * Called once the panel is on screen, with what puts a newer one in its place: for facts that are found out while the
   * user is already looking. The highlight stays on its choice. Not for a numbered list, which is printed once.
   */
  onOpen?: (update: (panel: Panel<V>) => void) => void;
}

/**
 * Show a panel until the user chooses a row or an action; `undefined`: the user goes back. A panel without a choice waits
 * for Enter, Esc or `b`. A terminal without single keys gets the numbered list and a prompt.
 */
export async function showPanel<V>(menu: MenuContext, panel: Panel<V>, { focus, fromText, unhurried, onOpen }: PanelOptions<V> = {}): Promise<PanelResult<V> | undefined> {
  if (!canSelect(menu.host.io, menu.ui)) return askPanel(menu, panel, fromText);
  let current = panel;
  const view = { focus: firstFocus(panel, focus) };
  const pause = new EnterPause();
  return runPanel<V, PanelResult<V>>(menu, () => current, view, {
    enter: (choice) => {
      if (choice === undefined) return { result: undefined };
      if (choice.off !== undefined) return undefined;
      if (unhurried === true && pause.isTooEarly()) return undefined;
      return { result: { value: choice.value }, ...(choice.label === undefined ? {} : { echo: choice.label }) };
    },
    key: (key, { value }) => ({ result: { value, key } }),
    ...(fromText === undefined ? {} : { text: (text: string) => ({ result: { value: fromText(text) } }) }),
    open: (redraw) => {
      pause.start();
      onOpen?.((next) => {
        view.focus = firstFocus(next, choicesOf(current)[view.focus]?.value);
        current = next;
        redraw();
      });
    },
  });
}

/** `showPanel` for a terminal without single keys. */
async function askPanel<V>(menu: MenuContext, panel: Panel<V>, fromText?: (text: string) => V): Promise<PanelResult<V> | undefined> {
  const tr = translator(menu.lang);
  const choices = choicesOf(panel);
  const numbers = numbersFor(choices);
  for (const line of panelLines(panel, menu.ui, tr, { numbered: true })) menu.say(line);
  const back = panel.backHint ?? tr('keyHintBack');
  if (choices.length === 0) {
    await askLine(menu, `${back}: `);
    return undefined;
  }
  for (;;) {
    const answer = await askLine(menu, `${tr('keyPromptPick')} (${back}): `);
    if (answer === undefined) return undefined;
    if (answer === '') continue;
    const typed = answer.toLowerCase();
    const at = choices.findIndex((_, i) => numbers[i]?.toLowerCase() === typed);
    const choice = choices[at];
    if (choice !== undefined && choice.off === undefined) return { value: choice.value };
    for (const [i, { value, keys }] of choices.entries()) {
      const rowKey = keys.find(({ key }) => `${key}${numbers[i]}`.toLowerCase() === typed.replace(/\s+/g, ''));
      if (rowKey !== undefined) return { value, key: rowKey.key };
    }
    if (choice?.off !== undefined) menu.say(`${menu.ui.icons.warn} ${choice.off}`);
    else if (fromText !== undefined) return { value: fromText(answer) };
    else menu.say(tr('keyPromptUnknown', { input: shown(answer) }));
  }
}

export interface PickManyOptions<V> {
  /** Ticked at the start (compared with `===`). */
  ticked: readonly V[];
  /** What to say when the user finishes with nothing ticked. */
  required: string;
  /** As in `PanelOptions`. */
  unhurried?: boolean;
}

/**
 * A checklist: the rows with a value can be ticked, Enter finishes with the ticked values in the order of the rows, never
 * with none. `undefined`: the user goes back. `panelOf` is called again after every tick, so the lines around the
 * table can follow the choice.
 */
export async function pickMany<V>(menu: MenuContext, panelOf: (ticked: readonly V[]) => Omit<Panel<V>, 'actions'>, { ticked: initial, required, unhurried }: PickManyOptions<V>): Promise<V[] | undefined> {
  const ticked = new Set(initial);
  const valuesOf = (): V[] => choicesOf(panelOf([...ticked])).flatMap(({ value }) => (ticked.has(value) ? [value] : []));
  if (!canSelect(menu.host.io, menu.ui)) return askMany(menu, panelOf([...ticked]), ticked, required);
  const view: PanelView<V> & { focus: number } = { focus: firstFocus(panelOf([...ticked])), ticked };
  const pause = new EnterPause();
  return runPanel<V, V[]>(menu, () => panelOf([...ticked]), view, {
    open: () => pause.start(),
    enter: () => {
      if (unhurried === true && pause.isTooEarly()) return undefined;
      const values = valuesOf();
      if (values.length > 0) return { result: values };
      view.problem = required;
      return undefined;
    },
    tick: ({ value, off }) => {
      if (off !== undefined) return;
      if (!ticked.delete(value)) ticked.add(value);
    },
  });
}

/** `pickMany` for a terminal without single keys: Enter keeps the ticks shown, numbers replace them. */
async function askMany<V>(menu: MenuContext, panel: Omit<Panel<V>, 'actions'>, ticked: ReadonlySet<V>, required: string): Promise<V[] | undefined> {
  const tr = translator(menu.lang);
  const choices = choicesOf(panel);
  const numbers = numbersFor(choices);
  for (const line of panelLines(panel, menu.ui, tr, { ticked, numbered: true })) menu.say(line);
  for (;;) {
    const answer = await askLine(menu, `${tr('keyPromptTick')} (${panel.backHint ?? tr('keyHintBack')}): `);
    if (answer === undefined) return undefined;
    const typed = answer.toLowerCase().split(/[\s,;]+/).filter((token) => token !== '');
    const unknown = typed.find((token) => !numbers.some((number) => number.toLowerCase() === token));
    if (unknown !== undefined) {
      menu.say(tr('keyPromptUnknown', { input: shown(unknown) }));
      continue;
    }
    const picked = choices.filter(({ value }, i) => (typed.length === 0 ? ticked.has(value) : typed.includes(numbers[i]?.toLowerCase() ?? '')));
    const blocked = picked.find(({ off }) => off !== undefined);
    if (blocked?.off !== undefined) menu.say(`${menu.ui.icons.warn} ${blocked.off}`);
    else if (picked.length === 0) menu.say(`${menu.ui.icons.warn} ${required}`);
    else return picked.map(({ value }) => value);
  }
}
