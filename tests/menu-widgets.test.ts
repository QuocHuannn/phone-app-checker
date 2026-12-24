import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGS, translator } from '../src/i18n/index.ts';
import type { MenuContext } from '../src/menu/context.ts';
import { askText, confirm } from '../src/menu/prompts.ts';
import { panelLines, pickMany, showPanel, type Panel, type PanelRow, type PanelView } from '../src/menu/widgets.ts';
import { PromptCancelled } from '../src/prompt.ts';
import { createUi, displayWidth, PLAIN_UI, stripAnsi, type ResolvedTheme, type Ui } from '../src/ui.ts';
import { fakeTty, type FakeTty } from './helpers/fake-tty.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { screenGrid } from './helpers/screen-grid.ts';

const ESC = '\u001b';
const UP = `${ESC}[A`;
const DOWN = `${ESC}[B`;
const RICH_ENV = { TERM: 'xterm-256color' };
const viTr = translator('vi');

afterEach(() => {
  vi.useRealTimers();
});

const window = (columns: number, rows: number, theme?: ResolvedTheme): Ui => createUi({ isTTY: true, columns, rows }, RICH_ENV, theme);

const textOf = <V>(panel: Panel<V>, ui: Ui, view?: PanelView<V>, tr = viTr): string[] => panelLines(panel, ui, tr, view).map(stripAnsi);

/** Only the parts of the menu the widgets use. */
function menuOn(io: MenuContext['host']['io'], ui: Ui, lang: MenuContext['lang'] = 'en'): MenuContext {
  return { host: { io }, ui, lang, say: (text = '') => void io.output.write(`${text}\n`) } as unknown as MenuContext;
}

function richMenu(columns = 80, rows = 24): { menu: MenuContext; tty: FakeTty; grid: () => string[] } {
  const tty = fakeTty({ columns, rows });
  const menu = menuOn(tty.io, createUi(tty.io.output as never, RICH_ENV));
  return {
    menu,
    tty,
    grid: () => {
      const screen = screenGrid({ columns, rows });
      screen.feed(tty.screen());
      return screen.text().filter((line) => line !== '');
    },
  };
}

/** The plan of the confirmed preview: facts, a table to read, a warning and what can be done. */
const PLAN: Panel<string> = {
  title: 'Kế hoạch kiểm tra',
  body: ['File       khach-hang.xlsx, sheet "Tháng 12"', 'Số         128 dòng: 116 số sẽ tra, 5 trùng, 3 sai số', 'Kết quả    khach-hang-ket-qua.xlsx (và .csv)'],
  columns: [{ title: 'APP' }, { title: 'CẦN TRA', align: 'right' }, { title: 'TỐI ĐA/NGÀY', align: 'right' }, { title: 'SỚM NHẤT XONG' }],
  rows: [
    { cells: ['telegram', '116', '200', 'khoảng 28 phút'] },
    { cells: ['zalo', '116', '30', 'khoảng 4 ngày'] },
  ],
  notes: [{ text: 'Zalo hôm nay chỉ tra được 30 số, còn lại tiếp tục các ngày sau.', paint: (text) => text }],
  actions: [
    { value: 'start', label: 'Bắt đầu, dừng khi hết hạn mức hôm nay' },
    { value: 'wait', label: 'Bắt đầu và chờ qua các ngày', off: 'cần cắm điện' },
    { value: 'apps', label: 'Đổi app', key: 'a' },
  ],
};

/** Rows with a coloured state, a detail and keys of their own. */
const states = (ui: Ui): Panel<string> => ({
  title: 'Tài khoản',
  columns: [{ title: 'ứng dụng' }, { title: 'tài khoản' }, { title: 'đã dùng hôm nay', align: 'right' }, { title: 'trạng thái' }],
  rows: [
    { value: 'tg1', cells: ['telegram', 'tg1', '10/200', { text: `${ui.icons.ready} sẵn sàng`, paint: ui.green }], detail: ['chi tiết'], keys: [{ key: 'l', label: 'thêm tài khoản' }] },
    {
      value: 'wa1',
      cells: ['whatsapp', 'wa1', '10/200', { text: `${ui.icons.waiting} nghỉ đến 27/12 00:19`, paint: ui.yellow }],
      detail: ['chi tiết'],
      keys: [{ key: 'l', label: 'thêm tài khoản' }, { key: 'r', label: 'bỏ giới hạn' }],
    },
    {
      value: 'zalo',
      cells: ['zalo', 'tài-khoản-của-chị-Nguyễn', '10/30', { text: `${ui.icons.fail} không dùng được`, paint: ui.red }],
      detail: ['USER_DEACTIVATED_BAN', 'chi tiết'],
      keys: [{ key: 'l', label: 'thêm tài khoản' }, { key: 'r', label: 'bỏ giới hạn' }],
    },
  ],
  enterLabel: 'đăng nhập lại',
});

describe('panelLines: a framed screen', () => {
  it('puts the facts and an aligned table in the frame, the choices and the keys below it', () => {
    expect(textOf(PLAN, window(80, 24))).toEqual([
      `╭─ Kế hoạch kiểm tra ${'─'.repeat(58)}`,
      '│ File       khach-hang.xlsx, sheet "Tháng 12"',
      '│ Số         128 dòng: 116 số sẽ tra, 5 trùng, 3 sai số',
      '│ Kết quả    khach-hang-ket-qua.xlsx (và .csv)',
      '│',
      '│ APP        CẦN TRA   TỐI ĐA/NGÀY   SỚM NHẤT XONG',
      '│ telegram       116           200   khoảng 28 phút',
      '│ zalo           116            30   khoảng 4 ngày',
      '│',
      '│ Zalo hôm nay chỉ tra được 30 số, còn lại tiếp tục các ngày sau.',
      `╰${'─'.repeat(78)}`,
      '❯   Bắt đầu, dừng khi hết hạn mức hôm nay',
      '    Bắt đầu và chờ qua các ngày (cần cắm điện)',
      '  a Đổi app',
      '↑↓ di chuyển · Enter chọn · hoặc bấm phím đầu dòng · Esc hoặc b quay lại',
    ]);
  });

  it('shows the state with an icon and the detail and keys of the highlighted row', () => {
    const lines = (focus: number, ui = window(80, 24)): string[] => textOf(states(ui), ui, { focus });
    expect(lines(0)[1]).toBe('│   ứng dụng  tài khoản                 đã dùng hôm nay  trạng thái');
    expect(lines(1)[3]).toBe('│ ❯ whatsapp  wa1                                10/200  ◷ nghỉ đến 27/12 00:19');
    // In a narrow window the state goes on in its own column; only the long name is cut.
    expect(lines(1, window(60, 18)).slice(3, 7)).toEqual([
      '│ ❯ whatsapp  wa1                      10/200  ◷ nghỉ đến',
      '│                                              27/12 00:19',
      '│   zalo      tài-khoản-của…            10/30  ✖ không dùng',
      '│                                              được',
    ]);
    expect(lines(2).join('\n')).toContain('│ USER_DEACTIVATED_BAN');
    expect(lines(1).join('\n')).not.toContain('USER_DEACTIVATED_BAN');
    expect(lines(0).at(-1)).toBe('↑↓ di chuyển · Enter đăng nhập lại · l thêm tài khoản · Esc hoặc b quay lại');
    // One key more does not fit in the line, so the hint everybody knows makes room for it.
    expect(lines(1).at(-1)).toBe('Enter đăng nhập lại · l thêm tài khoản · r bỏ giới hạn · Esc hoặc b quay lại');
    // The frame keeps its height while the highlight moves, so nothing jumps.
    expect(new Set([0, 1, 2].map((focus) => lines(focus).length)).size).toBe(1);
  });

  it('says in words and in the title why something is wrong, and why a row cannot be chosen', () => {
    const panel: Panel<string> = {
      title: 'Chưa xong',
      tone: 'warn',
      rows: [{ value: 'gone', cells: ['a.xlsx'], off: 'file không còn ở đó' }, { value: 'here', cells: ['b.xlsx'] }],
    };
    const lines = textOf(panel, window(60, 18), { focus: 0 });
    expect(lines[0]).toMatch(/^╭─ ⚠ Chưa xong ─+$/);
    expect(lines).toContain('│ ⚠ file không còn ở đó');
    // Enter does nothing on it, so it is not among the keys.
    expect(lines.at(-1)).toBe('↑↓ di chuyển · Esc hoặc b quay lại');
  });

  it.each([[80, 24], [60, 18], [40, 12], [24, 7]])('never exceeds %d x %d, keeps the highlighted choice on screen and the title on top, in every language', (columns, rows) => {
    const ui = window(columns, rows);
    const many: Panel<number> = {
      title: '한국어 제목 과 tiếng Việt 中文标题',
      body: ['确认此列属于已同意的人。'.repeat(4), 'Hãy chắc chắn đây là cột của những người đã đồng ý.'],
      columns: [{ title: '应用' }, { title: 'SỐ', align: 'right' }, { title: 'TRẠNG THÁI' }],
      rows: Array.from({ length: 20 }, (_, i): PanelRow<number> => ({ value: i, cells: [`계정 ${i}`, String(i * 1000), 'đang nghỉ đến 27/12 00:19 vì ứng dụng yêu cầu'], detail: [`chi tiết ${i}`] })),
      notes: ['Ghi chú dài hơn một dòng ở cửa sổ hẹp để kiểm tra việc xuống dòng.'],
      actions: Array.from({ length: 6 }, (_, i) => ({ value: 100 + i, label: `Hành động số ${i} có tên khá dài`, key: String(i) })),
    };
    for (const lang of LANGS) {
      for (let focus = 0; focus < 26; focus += 1) {
        const lines = textOf(many, ui, { focus }, translator(lang));
        expect(lines.length).toBeLessThanOrEqual(rows - 1);
        for (const line of lines) expect(displayWidth(line), line).toBeLessThanOrEqual(columns - 1);
        expect(lines[0]).toMatch(/^╭─ /);
        expect(lines.filter((line) => line.includes('❯')), `${lang} ${focus}`).toHaveLength(1);
      }
    }
  });

  it('keeps the column titles in sight when the table scrolls, and says that there is more', () => {
    const rows = Array.from({ length: 40 }, (_, i): PanelRow<number> => ({ value: i, cells: [`row ${i}`, `state ${i}`] }));
    const lines = textOf({ title: 'Long', columns: [{ title: 'NAME' }, { title: 'STATE' }], rows }, window(80, 12), { focus: 30 });
    expect(lines[1]).toBe('│   NAME     STATE');
    expect(lines.join('\n')).toContain('❯ row 30   state 30');
    expect(lines.join('\n')).toContain('↓ …');
  });

  it('paints selection, frame and header in the accent of the theme, and nothing in plain cyan or yellow on a light one', () => {
    const ui = window(80, 24, 'light');
    const raw = panelLines(states(ui), ui, viTr, { focus: 1 }).join('\n');
    expect(raw).toContain(ui.accent('│'));
    expect(raw).toMatch(/\u001b\[38;5;94m◷ nghỉ đến/);
    expect(raw).not.toMatch(/\u001b\[3[36]m/);
  });
});

describe('panelLines: the plain tier', () => {
  it('has the same facts, a number for every choice and no escape sequence, box or colour', () => {
    const lines = panelLines(states(PLAIN_UI), PLAIN_UI, viTr);
    expect(lines).toEqual([
      '',
      'Tài khoản',
      '     ứng dụng  tài khoản                 đã dùng hôm nay  trạng thái',
      '  1. telegram  tg1                                10/200  [ok] sẵn sàng',
      '      chi tiết',
      '      1 = đăng nhập lại',
      '      l1 = thêm tài khoản',
      '  2. whatsapp  wa1                                10/200  ~ nghỉ đến 27/12',
      '                                                          00:19',
      '      chi tiết',
      '      2 = đăng nhập lại',
      '      l2 = thêm tài khoản',
      '      r2 = bỏ giới hạn',
      '  3. zalo      tài-khoản-của-chị-Nguyễn            10/30  [x] không dùng được',
      '      USER_DEACTIVATED_BAN',
      '      chi tiết',
      '      3 = đăng nhập lại',
      '      l3 = thêm tài khoản',
      '      r3 = bỏ giới hạn',
    ]);
  });

  it('numbers around the keys that choices already have', () => {
    const lines = textOf({ title: 'Menu', actions: [{ value: 'c', label: 'Continue', key: 'C' }, { value: 'x', label: 'Other' }, { value: 'one', label: 'New', key: '1' }] }, PLAIN_UI);
    expect(lines.slice(2)).toEqual(['  C. Continue', '  2. Other', '  1. New']);
  });
});

describe('showPanel on a terminal', () => {
  it('starts on the first action, moves over rows and actions, and gives the value of the choice', async () => {
    const { menu, tty, grid } = richMenu();
    const panel: Panel<string> = { title: 'T', rows: [{ value: 'row', cells: ['a row'] }], actions: [{ value: 'go', label: 'Go' }, { value: 'stop', label: 'Stop' }] };
    const pending = showPanel(menu, panel);
    expect(grid()).toContain('❯ Go');
    await tty.send(UP);
    expect(grid()).toContain('│ ❯ a row');
    await tty.send(`${UP}\r`);
    expect(await pending).toEqual({ value: 'stop' });
    // The panel is gone; one line says what was chosen.
    expect(grid()).toEqual(['› Stop']);
    expect(tty.rawModes).toEqual([true, false]);
  });

  it('a row key gives the highlighted row, only where the row has it; a choice key works from anywhere', async () => {
    const rows: PanelRow<string>[] = [{ value: 'a', cells: ['a'] }, { value: 'b', cells: ['b'], keys: [{ key: 'r', label: 'reset' }] }];
    const reset = richMenu();
    const pending = showPanel(reset.menu, { title: 'T', rows });
    await reset.tty.send('r');
    await reset.tty.send(DOWN);
    await reset.tty.send('R');
    expect(await pending).toEqual({ value: 'b', key: 'r' });

    const direct = richMenu();
    const picked = showPanel(direct.menu, { title: 'T', rows, actions: [{ value: 'open', label: 'Open', key: 'O' }] });
    await direct.tty.send('o');
    expect(await picked).toEqual({ value: 'open' });
  });

  it('Space chooses like Enter where nothing is ticked', async () => {
    const { menu, tty } = richMenu();
    const pending = showPanel(menu, { title: 'T', rows: [{ value: 'a', cells: ['a'], off: 'gone' }, { value: 'b', cells: ['b'] }] }, { focus: 'a' });
    await tty.send(' ');
    await tty.send(DOWN);
    await tty.send(' ');
    expect(await pending).toEqual({ value: 'b' });
  });

  it('a choice that is off says why and cannot be chosen, by Enter or by its key', async () => {
    const { menu, tty, grid } = richMenu();
    const pending = showPanel(menu, { title: 'T', actions: [{ value: 'x', label: 'Start', key: '1', off: 'no usable number' }, { value: 'y', label: 'Column', key: '2' }] });
    expect(grid()).toContain('❯ 2 Column');
    await tty.send('1');
    await tty.send('\r');
    expect(grid()).toContain('❯ 1 Start (no usable number)');
    await tty.send('2');
    expect(await pending).toEqual({ value: 'y' });
  });

  it.each(['b', 'q', ESC])('%j goes back', async (key) => {
    const { menu, tty } = richMenu();
    const pending = showPanel(menu, PLAN);
    await tty.send(key);
    expect(await pending).toBeUndefined();
  });

  it('Ctrl+C cancels as everywhere, and the terminal is restored', async () => {
    const { menu, tty } = richMenu();
    const pending = showPanel(menu, PLAN);
    pending.catch(() => undefined);
    await tty.send('\u0003');
    await expect(pending).rejects.toBeInstanceOf(PromptCancelled);
    expect(tty.rawModes).toEqual([true, false]);
    expect(tty.io.output.listenerCount('resize')).toBe(0);
  });

  it('a dropped file becomes a value where the panel takes files and nothing where it does not', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const deaf = richMenu();
    let settled = false;
    const ignored = showPanel(deaf.menu, PLAN).finally(() => (settled = true));
    await deaf.tty.send('/a/bang.xlsx');
    vi.advanceTimersByTime(40);
    await deaf.tty.send('z');
    expect(settled).toBe(false);
    await deaf.tty.send('b');
    await ignored;

    const open = richMenu();
    const pending = showPanel(open.menu, PLAN, { fromText: (text) => `file:${text}` });
    await open.tty.send('/a/bang.xlsx\n');
    vi.advanceTimersByTime(40);
    expect(await pending).toEqual({ value: 'file:/a/bang.xlsx' });
  });

  it('a text longer than the window scrolls with the arrows and with PgDn, down to its last line and back', async () => {
    const { menu, tty, grid } = richMenu(60, 12);
    const body = Array.from({ length: 30 }, (_, i) => `line ${i}`);
    const pending = showPanel(menu, { title: 'Guide', body });
    expect(grid()).toContain('│ line 0');
    expect(grid().at(-1)).toBe('PgUp/PgDn show more · Esc or b back');
    await tty.send(DOWN);
    expect(grid()).not.toContain('│ line 0');
    for (let page = 0; page < 6; page += 1) await tty.send(`${ESC}[6~`);
    expect(grid()).toContain('│ line 29');
    await tty.send(UP);
    expect(grid()).not.toContain('│ line 29');
    for (let page = 0; page < 6; page += 1) await tty.send(`${ESC}[5~`);
    expect(grid()).toContain('│ line 0');
    await tty.send('\r');
    expect(await pending).toBeUndefined();
  });

  it('names the keys that show the rest only while something is cut', () => {
    const cut = textOf(PLAN, window(60, 12)).at(-1);
    expect(cut).toBe('Enter chọn · PgUp/PgDn xem tiếp · Esc hoặc b quay lại');
    expect(textOf(PLAN, window(80, 24)).join()).not.toContain('PgDn');
  });

  it('takes facts found while it is open: the highlight stays on its choice, and nothing is drawn after it is closed', async () => {
    const { menu, tty, grid } = richMenu();
    const panel = (first: string[]): Panel<string> => ({ title: 'Home', actions: [...first, 'check', 'quit'].map((value) => ({ value, label: value })) });
    let update = (_panel: Panel<string>): void => {};
    const pending = showPanel(menu, panel([]), { onOpen: (show) => (update = show) });
    expect(grid()).toContain('❯ check');
    update(panel(['continue']));
    expect(grid()).toEqual(expect.arrayContaining(['  continue', '❯ check']));
    await tty.send('\r');
    expect(await pending).toEqual({ value: 'check' });
    const before = tty.screen();
    update(panel([]));
    expect(tty.screen()).toBe(before);
  });

  it('is drawn again when the window changes', async () => {
    const { menu, tty } = richMenu(80, 24);
    const pending = showPanel(menu, PLAN);
    const before = tty.screen().length;
    Object.assign(tty.io.output, { columns: 60, rows: 18 });
    tty.io.output.emit('resize');
    const frame = stripAnsi(tty.screen().slice(before)).replace('\r', '').trimEnd().split('\n');
    expect(frame.length).toBeLessThanOrEqual(17);
    for (const line of frame) expect(displayWidth(line)).toBeLessThanOrEqual(59);
    expect(frame.join('\n')).toContain('❯   Bắt đầu, dừng khi hết hạn mức hôm nay');
    await tty.send('b');
    await pending;
  });
});

describe('showPanel without single keys', () => {
  const ask = async (answers: string[], panel: Panel<string>, fromText?: (text: string) => string) => {
    const terminal = scriptedTerminal(answers);
    const result = await showPanel(menuOn(terminal.io, PLAIN_UI), panel, { fromText });
    return { result, screen: terminal.screen(), remaining: terminal.remaining() };
  };
  const rows: PanelRow<string>[] = [{ value: 'a', cells: ['a'] }, { value: 'b', cells: ['b'], keys: [{ key: 'r', label: 'reset' }], detail: ['why'] }];

  it('takes a number, a key, or a row key with the number of its row', async () => {
    const actions = [{ value: 'open', label: 'Open', key: 'O' }];
    expect((await ask(['2'], { title: 'T', rows, actions })).result).toEqual({ value: 'b' });
    expect((await ask(['o'], { title: 'T', rows, actions })).result).toEqual({ value: 'open' });
    expect((await ask(['R 2'], { title: 'T', rows, actions })).result).toEqual({ value: 'b', key: 'r' });
  });

  it('asks again after Enter alone, an unknown answer or a choice that is off, and says why', async () => {
    const { result, screen, remaining } = await ask(['', 'r1', '9', '1', '2'], { title: 'T', rows: [{ value: 'x', cells: ['x'], off: 'gone' }, ...rows.slice(1)] });
    expect(result).toEqual({ value: 'b' });
    expect(remaining).toEqual([]);
    expect(screen).toContain('There is no choice "r1" here.');
    expect(screen).toContain('There is no choice "9" here.');
    expect(screen).toContain('[!] gone\n');
    expect(screen).not.toContain(ESC);
  });

  it('b goes back; a panel without a choice only waits', async () => {
    expect((await ask(['b'], { title: 'T', rows })).result).toBeUndefined();
    const { result, remaining } = await ask(['', 'next'], { title: 'T', body: ['done'] });
    expect(result).toBeUndefined();
    expect(remaining).toEqual(['next']);
  });

  it('hands a typed path to a panel that takes files', async () => {
    expect((await ask(['/a/B.csv'], { title: 'T', rows }, (text) => `file:${text}`)).result).toEqual({ value: 'file:/a/B.csv' });
  });
});

describe('pickMany: a checklist', () => {
  const APPS = ['telegram', 'whatsapp', 'zalo'];
  const options = { required: 'Tick at least one app.' };
  const table = (ticked: readonly string[]): Panel<string> => ({
    title: 'Which apps?',
    columns: [{ title: 'APP' }, { title: 'NUMBERS', align: 'right' }],
    rows: APPS.map((app) => ({ value: app, cells: [app, '116'], ...(app === 'zalo' ? { off: 'no account' } : {}) })),
    notes: [`${ticked.length} chosen`],
  });

  it('Space ticks and unticks, the lines around the table follow, Enter gives the ticked rows in their order', async () => {
    const { menu, tty, grid } = richMenu();
    const pending = pickMany(menu, table, { ticked: ['whatsapp'], ...options });
    expect(grid()).toContain('│ ❯ [ ] telegram       116');
    expect(grid()).toContain('│   [x] whatsapp       116');
    expect(grid()).toContain('│ 1 chosen');
    expect(grid().at(-1)).toBe('↑↓ move · Space ticks · Enter done · Esc or b back');
    await tty.send(' ');
    expect(grid()).toContain('│ 2 chosen');
    await tty.send('\r');
    expect(await pending).toEqual(['telegram', 'whatsapp']);
  });

  it('with nothing ticked Enter explains, and everything stays unticked', async () => {
    const { menu, tty, grid } = richMenu();
    const pending = pickMany(menu, table, { ticked: ['telegram'], ...options });
    await tty.send(' ');
    await tty.send('\r');
    expect(grid()).toContain('│ ⚠ Tick at least one app.');
    expect(grid().join('\n')).not.toContain('[x]');
    await tty.send(`${DOWN} \r`);
    expect(await pending).toEqual(['whatsapp']);
  });

  it('a row that is off cannot be ticked and says why; Esc goes back', async () => {
    const { menu, tty, grid } = richMenu();
    const pending = pickMany(menu, table, { ticked: [], ...options });
    await tty.send(`${UP} `);
    expect(grid()).toContain('│ ❯ [ ] zalo           116');
    expect(grid()).toContain('│ ⚠ no account');
    await tty.send(ESC);
    expect(await pending).toBeUndefined();
  });

  it('as a numbered list: Enter keeps the ticks, numbers replace them, nonsense is asked again', async () => {
    const ask = async (answers: string[], ticked: string[]) => {
      const terminal = scriptedTerminal(answers);
      return { result: await pickMany(menuOn(terminal.io, PLAIN_UI), table, { ticked, ...options }), screen: terminal.screen() };
    };
    expect((await ask([''], ['whatsapp'])).result).toEqual(['whatsapp']);
    const { result, screen } = await ask(['', '9', '1,3', '2 1'], []);
    expect(result).toEqual(['telegram', 'whatsapp']);
    expect(screen).toContain('  1. [ ] telegram');
    expect(screen).toContain('[!] Tick at least one app.');
    expect(screen).toContain('There is no choice "9" here.');
    expect(screen).toContain('[!] no account');
    expect((await ask(['b'], ['whatsapp'])).result).toBeUndefined();
  });
});

describe('askText and confirm', () => {
  const on = (answers: string[]) => {
    const terminal = scriptedTerminal(answers);
    return { menu: menuOn(terminal.io, PLAIN_UI), terminal };
  };

  it('a text field names its default and keys, explains a wrong answer and asks again', async () => {
    const { menu, terminal } = on(['', 'x', ' 42 ']);
    const field = { question: 'Daily limit', problem: (text: string) => (/^\d+$/.test(text) ? undefined : 'Only digits.') };
    expect(await askText(menu, field)).toBe('42');
    expect(terminal.screen()).toBe('Daily limit (Esc or b back): Daily limit (Esc or b back): [!] Only digits.\nDaily limit (Esc or b back): ');
    const withDefault = on(['']);
    expect(await askText(withDefault.menu, { ...field, fallback: '30' })).toBe('30');
    expect(withDefault.terminal.screen()).toBe('Daily limit (Enter = 30 · Esc or b back): ');
    expect(await askText(on(['B']).menu, field)).toBeUndefined();
  });

  it('Esc leaves a text field and a question on a real terminal', async () => {
    for (const ask of [(menu: MenuContext) => askText(menu, { question: 'Name' }), (menu: MenuContext) => confirm(menu, 'Sure?', true)]) {
      const { menu, tty } = richMenu();
      const pending = ask(menu);
      await tty.send(ESC);
      expect(await pending).toBeUndefined();
      expect(tty.rawModes.at(-1)).toBe(false);
    }
  });

  it('a question tells yes, no, Enter and going back apart', async () => {
    expect(await confirm(on(['']).menu, 'Erase?', false)).toBe(false);
    expect(await confirm(on(['']).menu, 'Log in?', true)).toBe(true);
    expect(await confirm(on(['maybe', 'y']).menu, 'Erase?', false)).toBe(true);
    expect(await confirm(on(['b']).menu, 'Log in?', true)).toBeUndefined();
    const { menu, terminal } = on(['n']);
    await confirm(menu, 'Erase?', false);
    expect(terminal.screen()).toBe('Erase? (y/N; y = yes, n = no · Esc or b back): ');
  });
});
