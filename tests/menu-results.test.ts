import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../src/config.ts';
import { openRunHistory, stampOf, type RunEntry } from '../src/history.ts';
import { LANGS, translator, type Lang } from '../src/i18n/index.ts';
import { closeRun, closingPanel, failedPanel, type ClosingFacts, type RunList } from '../src/menu/closing.ts';
import type { CommandResult, MenuContext, MenuHost } from '../src/menu/context.ts';
import type { AccountView, HostData, Job } from '../src/menu/data.ts';
import { historyScreen, savedRunPanel, savedRunsPanel, type SavedRunFacts } from '../src/menu/history.ts';
import { go, type Nav } from '../src/menu/nav.ts';
import { panelLines, type Panel } from '../src/menu/widgets.ts';
import type { AppOutcome, RunOutcome } from '../src/outcome.ts';
import type { App } from '../src/types.ts';
import { createUi, displayWidth, PLAIN_UI, stripAnsi, type Ui } from '../src/ui.ts';
import { fakeTty, type FakeTty } from './helpers/fake-tty.ts';

const NOW = new Date(2026, 11, 24, 11, 0).getTime();
const HOUR = 3_600_000;
const RICH_ENV = { TERM: 'xterm-256color' };
const viTr = translator('vi');
const REPORT = '/Users/lan/Downloads/khach-hang-ket-qua.xlsx';

const window = (columns: number, rows: number): Ui => createUi({ isTTY: true, columns, rows }, RICH_ENV);
const SIZES = [['80x24', window(80, 24)], ['60x18', window(60, 18)], ['plain', PLAIN_UI]] as const;
const lines = <V>(panel: Panel<V>, ui: Ui, tr = viTr): string[] => panelLines(panel, ui, tr).map(stripAnsi);
/** The panel as running text: no frame, no line breaks. */
const textOf = <V>(panel: Panel<V>, tr = viTr): string => lines(panel, PLAIN_UI, tr).join(' ').replace(/\s+/g, ' ');

const app = (name: App, more: Partial<AppOutcome> = {}): AppOutcome => ({
  app: name,
  yes: 44,
  notFound: 72,
  unknown: 0,
  skipped: 0,
  stale: 0,
  asked: 116,
  left: 0,
  reasons: [],
  resumeAt: undefined,
  ...more,
});

const account = (name: App, state: AccountView['state'], id = 'a1'): AccountView => ({
  app: name,
  name: id,
  state,
  reason: undefined,
  restEndsAt: undefined,
  usedToday: 0,
  dailyCap: 30,
  roomToday: 30,
  usageResetsAt: 0,
  avgBatchMs: null,
  lastBatchMs: null,
});

const outcomeOf = (apps: AppOutcome[], state: RunOutcome['state'] = 'incomplete', more: Partial<RunOutcome> = {}): RunOutcome => ({
  state,
  reports: [REPORT, REPORT.replace('.xlsx', '.csv')],
  apps,
  resumeAt: apps.find(({ resumeAt }) => resumeAt !== undefined)?.resumeAt,
  durationMs: 13 * 60_000,
  ...more,
});

const factsOf = (outcome: RunOutcome, more: Partial<ClosingFacts> = {}): ClosingFacts => ({
  isCheck: true,
  outcome,
  asked: REPORT,
  list: undefined,
  accounts: outcome.apps.map((one) => account(one.app, 'ready')),
  canContinue: false,
  files: ['open', 'reveal'],
  ...more,
});

const panelOf = (outcome: RunOutcome, more: Partial<ClosingFacts> = {}, tr = viTr) => closingPanel(factsOf(outcome, more), PLAIN_UI, tr, NOW);

const listOf = (withheld: string[] = []): RunList => ({
  known: { input: { path: '/Users/lan/khach-hang.xlsx', consentColumn: '4', consentYes: 'da ky' }, source: undefined },
  parsed: { rows: 128, kinds: { check: 116, duplicate: 5, invalid: 3, no_consent: 4 }, withheld: new Set(withheld) },
});

const CAPPED = app('zalo', { yes: 23, notFound: 7, unknown: 86, asked: 30, left: 86, reasons: [{ kind: 'daily_cap' }], resumeAt: new Date(2026, 11, 25).getTime() });
const TODAY = outcomeOf([app('telegram'), app('whatsapp', { yes: 98, notFound: 18 }), CAPPED], 'daily_cap');

describe('the closing screen', () => {
  it("today's limit: a table with what is missing and why, when it goes on and how, the rows left out, the files", () => {
    const panel = closingPanel(factsOf(TODAY, { canContinue: true, list: listOf() }), window(80, 24), viTr, NOW);
    expect(lines(panel, window(80, 24))).toEqual([
      '╭─ ⚠ Hôm nay xong 262/348 lượt ────────────────────────────────────────────────',
      '│ ỨNG DỤNG   CÓ   KHÔNG THẤY   CÒN THIẾU   VÌ SAO',
      '│ telegram   44           72           0',
      '│ whatsapp   98           18           0',
      '│ zalo       23            7          86   hết hạn mức hôm nay, mai tiếp',
      '│',
      '│ Phần còn lại đã được ghi nhớ. Từ 25/12 00:00, bấm C ở màn hình chính để làm',
      '│ tiếp; số đã xong không bị hỏi lại.',
      '│ Trong 128 dòng, không tra: 5 dòng trùng số, 3 dòng sai số, 4 dòng chưa đồng',
      '│ ý.',
      '│ "Không thấy" cũng có thể do người đó ẩn số khỏi tìm kiếm.',
      '│ File kết quả: /Users/lan/Downloads/khach-hang-ket-qua.xlsx (kèm bản .csv bên',
      '│ cạnh)',
      '╰──────────────────────────────────────────────────────────────────────────────',
      '❯ O Mở file kết quả',
      '  F Hiện trong thư mục',
      '  0 Về màn hình chính',
      '↑↓ di chuyển · Enter chọn · hoặc bấm phím đầu dòng · Esc hoặc b quay lại',
    ]);
  });

  const BLOCKED = factsOf(
    outcomeOf([
      app('telegram'),
      app('whatsapp', { yes: 5, notFound: 15, unknown: 96, left: 96, asked: 20, reasons: [{ kind: 'resting' }], resumeAt: NOW + 5 * HOUR }),
      app('zalo', { yes: 1, notFound: 0, unknown: 115, left: 115, asked: 1, reasons: [{ kind: 'no_accounts' }] }),
    ]),
    { canContinue: true, accounts: [account('telegram', 'ready'), account('whatsapp', 'resting', 'wa1'), account('zalo', 'disabled', 'z1')] },
  );

  it('limited and blocked accounts: each app has its own reason, and the blocked one can be dealt with from here', () => {
    const text = textOf(closingPanel(BLOCKED, PLAIN_UI, viTr, NOW));
    expect(text).toContain('Chưa xong: mới có 137/348 lượt');
    expect(text).toContain('whatsapp 5 15 96 tài khoản nghỉ tới 16:00');
    expect(text).toContain('zalo 1 0 115 z1 không dùng được');
    expect(text).toContain('Chưa có tài khoản dùng được cho: zalo. Hãy bấm 3');
    expect(text).toContain('Từ 16:00, bấm C ở màn hình chính');
    expect(text).toContain('3. Xử lý tài khoản zalo z1');
  });

  it.each(SIZES)('keeps the title, the whole table and every choice in the window: %s', (_name, ui) => {
    for (const lang of LANGS) {
      const shown = lines(closingPanel({ ...BLOCKED, list: listOf() }, ui, translator(lang), NOW), ui, translator(lang));
      for (const line of shown) expect(displayWidth(line), `${lang}: ${line}`).toBeLessThan(ui.columns);
      if (ui.rich) expect(shown.length).toBeLessThan(ui.rows);
      for (const name of ['telegram', 'whatsapp', 'zalo']) expect(shown.some((line) => new RegExp(`^[│ ]+${name} `).test(line)), `${lang} ${name}`).toBe(true);
      for (const key of ['O', 'F', '3', '0']) expect(shown.some((line) => new RegExp(`^[❯ ]+${key}[. ]`).test(line)), `${lang} ${key}`).toBe(true);
    }
  });

  it('a stop with Ctrl+C is no failure: going on now is offered, and C later', () => {
    const stopped = outcomeOf([app('zalo', { yes: 10, notFound: 0, unknown: 106, asked: 10, left: 106, reasons: [{ kind: 'stopped' }] })], 'stopped');
    const text = textOf(panelOf(stopped, { canContinue: true }));
    expect(text).toContain('Đã dừng: xong 10/116 lượt');
    expect(text).toContain('bạn đã dừng');
    expect(text).toContain('Bấm C ở màn hình chính để làm tiếp');
    expect(text).toContain('C. Làm tiếp ngay bây giờ');
    // Without a job behind it, `C` would lead nowhere.
    expect(textOf(panelOf(stopped))).not.toMatch(/bấm C|C\. Làm/);
  });

  it('after a stop with every account at its limit it names the time and does not offer to go on now', () => {
    const text = textOf(panelOf({ ...outcomeOf([CAPPED], 'stopped'), resumeAt: new Date(2026, 11, 25).getTime() }, { canContinue: true }));
    expect(text).toContain('Từ 25/12 00:00, bấm C ở màn hình chính');
    expect(text).not.toContain('Làm tiếp ngay bây giờ');
  });

  it('after a stop with one app at its limit and another with room, going on now is offered', () => {
    const roomy = app('telegram', { yes: 1, notFound: 0, unknown: 115, asked: 1, left: 115, reasons: [{ kind: 'stopped' }] });
    const text = textOf(panelOf(outcomeOf([roomy, CAPPED], 'stopped'), { canContinue: true }));
    expect(text).toContain('Bấm C ở màn hình chính để làm tiếp');
    expect(text).toContain('Làm tiếp ngay bây giờ');
    // An app whose only account needs the user first has no work that could go on now.
    const locked = app('telegram', { left: 115, unknown: 115, reasons: [{ kind: 'no_accounts' }] });
    const accounts = [account('telegram', 'disabled'), account('zalo', 'ready')];
    expect(textOf(panelOf(outcomeOf([locked, CAPPED], 'stopped'), { canContinue: true, accounts }))).toContain('Từ 25/12 00:00, bấm C');
    const alone = textOf(panelOf(outcomeOf([locked], 'stopped'), { canContinue: true, accounts }));
    expect(alone).toContain('Hãy bấm 3');
    expect(alone).not.toContain('Làm tiếp ngay bây giờ');
  });

  it('a finished run is a plain success: how long it took, no reasons, nothing left to do', () => {
    const text = textOf(panelOf(outcomeOf([app('telegram')], 'complete')));
    expect(text).toContain('[ok] Xong: đã tra đủ 116 lượt (13 phút)');
    expect(text).not.toMatch(/VÌ SAO|menu chính|hỏi lại/);
  });

  it('says so when the saved answers were enough, when nothing could be asked, and when there was nothing to ask', () => {
    expect(textOf(panelOf(outcomeOf([app('telegram', { asked: 0 })], 'complete')))).toContain('Không phải hỏi app nào');
    const none = app('zalo', { yes: 0, notFound: 0, unknown: 9, asked: 0, left: 9, reasons: [{ kind: 'no_accounts' }] });
    const nothing = textOf(panelOf(outcomeOf([none]), { accounts: [], canContinue: true }));
    expect(nothing).toContain('Lần này chưa tra được số nào');
    expect(nothing).toContain('chưa đăng nhập tài khoản nào');
    expect(nothing).toContain('3. Đăng nhập tài khoản zalo');
    expect(nothing).not.toContain('Không thấy');
    expect(textOf(panelOf(outcomeOf([app('zalo', { yes: 0, notFound: 0, asked: 0, skipped: 7 })], 'complete')))).toContain('[!] Không có số nào để tra');
  });

  it('numbers without a clear answer are not called unchecked, and nobody is sent to C for them', () => {
    const text = textOf(panelOf(outcomeOf([app('zalo', { unknown: 3, left: 3, reasons: [{ kind: 'unclear', numbers: 3 }] })])));
    expect(text).toContain('Đã tra hết, còn 3 lượt chưa có câu trả lời rõ');
    expect(text).toContain('app không trả lời rõ 3 số');
    expect(text).toContain('kiểm tra lại danh sách này vào hôm khác');
    expect(text).not.toContain('bấm C');
  });

  it('every reason has words of its own in every language', () => {
    const reasons: AppOutcome['reasons'] = [
      { kind: 'no_accounts' },
      { kind: 'adapter_error' },
      { kind: 'stopped' },
      { kind: 'resting' },
      { kind: 'daily_cap' },
      { kind: 'errors', batches: 2 },
      { kind: 'given_up', numbers: 2 },
      { kind: 'unclear', numbers: 2 },
      { kind: 'not_reached' },
    ];
    for (const lang of LANGS) {
      const said = reasons.map((reason) => {
        const { rows = [] } = panelOf(outcomeOf([app('zalo', { unknown: 9, left: 9, reasons: [reason] })]), {}, translator(lang));
        const why = rows[0]?.cells[4];
        return typeof why === 'object' ? why.text : why;
      });
      expect(new Set(said).size, lang).toBe(reasons.length);
      expect(said.join(' ')).not.toMatch(/cooldown|adapter|session/i);
    }
  });

  it('accounts that rest and others that used up their day: the first time that is known, and no promise of tomorrow', () => {
    const both = app('zalo', { unknown: 9, left: 9, reasons: [{ kind: 'resting' }, { kind: 'daily_cap' }], resumeAt: NOW + HOUR });
    const text = textOf(panelOf(outcomeOf([both]), { canContinue: true }));
    expect(text).toContain('hết hạn mức hoặc đang nghỉ, tra tiếp từ 12:00');
    expect(text).not.toContain('mai tiếp');
  });

  it('tells people without consent from numbers an app is not checked for', () => {
    const apps = [app('telegram', { skipped: 2 }), app('zalo', { skipped: 7 })];
    expect(textOf(panelOf(outcomeOf(apps, 'complete'), { list: listOf(['+84901234567', '+84901234568']) }))).toContain('Không hỏi, vì app không tra số của nước đó: zalo 5.');
    expect(textOf(panelOf(outcomeOf(apps, 'complete')))).toContain('Không hỏi, vì chưa đồng ý hoặc app không tra số của nước đó: telegram 2, zalo 7.');
  });

  it('says where the result went when it is not the file that was chosen, and that old answers are old', () => {
    const text = textOf(panelOf(outcomeOf([app('zalo', { left: 2, stale: 2, reasons: [{ kind: 'stopped' }] })], 'stopped'), { asked: '/Users/lan/other.xlsx' }));
    expect(text).toContain('xong 114/116 lượt');
    expect(text).toContain('có 2 câu trả lời cũ');
    expect(text).toContain('Đây không phải tên bạn đã chọn');
  });

  it('a rebuilt result with gaps is no success: how many are missing, and the check that fills them', () => {
    const rebuilt = outcomeOf([app('telegram', { yes: 14, notFound: 27, unknown: 139, asked: 0, left: 139 })], 'incomplete', { durationMs: undefined });
    const text = textOf(panelOf(rebuilt, { isCheck: false, accounts: undefined }));
    expect(text).toContain('[!] Đã tạo lại, nhưng còn thiếu 139/180 lượt');
    expect(text).toContain('1. Kiểm tra phần còn thiếu');
    const whole = textOf(panelOf(outcomeOf([app('telegram', { asked: 0 })], 'complete', { durationMs: undefined }), { isCheck: false, accounts: undefined }));
    expect(whole).toContain('[ok] Đã tạo lại file kết quả');
    expect(whole).not.toContain('còn thiếu');
  });

  it('the note about "not found" uses the very words of the column it explains', () => {
    for (const lang of LANGS) expect(translator(lang)('closeNotFoundNote').toLowerCase()).toContain(translator(lang)('dashColNotFound').toLowerCase());
  });

  it('offers no file action where the computer has none, and names the file all the same', () => {
    const text = textOf(panelOf(TODAY, { files: [] }));
    expect(text).not.toMatch(/O\. |F\. /);
    expect(text).toContain(REPORT);
  });

  it('a command that failed says why, without a code', () => {
    const text = textOf(failedPanel(true, 'Ổ đĩa đã đầy.', viTr));
    expect(text).toContain('[x] Không kiểm tra được Lỗi: Ổ đĩa đã đầy. 0. Về màn hình chính');
  });
});

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pac-results-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const JOB = { id: 'job-1', report: REPORT } as Job;

/** A menu on an 80x24 terminal, with only what these screens use. */
function menuOn(host: Partial<MenuHost> = {}, data: Partial<HostData> = {}, lang: Lang = 'vi'): { menu: MenuContext; tty: FakeTty } {
  const tty = fakeTty({ columns: 80, rows: 24 });
  const menu = {
    host: { io: tty.io, loadConfig: () => ({ dataDir: dir }) as Config, ...host },
    data: { lastJob: async () => undefined, accountViews: () => [], ...data },
    now: () => NOW,
    say: (text = '') => void tty.io.output.write(`${text}\n`),
    lang,
    ui: createUi(tty.io.output as never, RICH_ENV),
  } as unknown as MenuContext;
  return { menu, tty };
}

const said = (tty: FakeTty): string => stripAnsi(tty.screen()).replace(/\n│ ?/g, ' ').replace(/\s+/g, ' ');

/** Press a key as soon as `see` was drawn since the last one. */
async function press(tty: FakeTty, steps: readonly (readonly [see: string, key: string])[]): Promise<void> {
  let from = 0;
  for (const [see, key] of steps) {
    for (let tries = 0; !said(tty).slice(from).includes(see); tries += 1) {
      if (tries > 400) throw new Error(`never saw "${see}":\n${said(tty).slice(from)}`);
      await nextTurn();
    }
    from = said(tty).length;
    await tty.send(key);
  }
}

describe('closeRun', () => {
  const close = (menu: MenuContext, result: CommandResult, isCheck = true): Promise<Nav> => closeRun(menu, REPORT, result, isCheck, listOf());

  it('opens the result or shows it in its folder and stays; says so when that did not work', async () => {
    const used: string[] = [];
    const { menu, tty } = menuOn({
      openFile: async (path) => used.push(`open ${path}`) > 0,
      revealPath: async (path) => used.push(`reveal ${path}`) < 0,
    });
    const nav = close(menu, { code: 0, outcome: TODAY });
    await press(tty, [['Mở file kết quả', 'o'], ['Đã mở file.', 'f'], ['Không mở được. Bạn hãy tự mở file', '0']]);
    expect(await nav).toEqual({ to: 'back' });
    expect(used).toEqual([`open ${REPORT}`, `reveal ${REPORT}`]);
  });

  it.each([
    ['3', 'a blocked account leads to the accounts', { accountViews: () => [account('zalo', 'disabled')] }, { to: 'accounts', params: undefined, replace: true }],
    ['3', 'an app without an account leads to its login', { accountViews: () => [account('telegram', 'ready'), account('whatsapp', 'ready')] }, { to: 'login', params: { app: 'zalo' }, replace: true }],
    ['b', 'b leads back', {}, { to: 'back' }],
  ] as const)('%s: %s', async (key, _name, data, expected) => {
    const { menu, tty } = menuOn({}, data as Partial<HostData>);
    const nav = close(menu, { code: 0, outcome: TODAY });
    await press(tty, [['Về màn hình chính', key]]);
    expect(await nav).toEqual(expected);
  });

  it('C goes on with this very job, and is not offered for another one', async () => {
    const outcome = outcomeOf([app('zalo', { unknown: 9, left: 9, reasons: [{ kind: 'stopped' }] })], 'stopped');
    const own = menuOn({}, { lastJob: async () => JOB });
    const nav = close(own.menu, { code: 130, outcome });
    await press(own.tty, [['Làm tiếp ngay bây giờ', 'c']]);
    expect(await nav).toEqual({ to: 'check', params: { job: JOB }, replace: true });

    const other = menuOn({}, { lastJob: async () => ({ ...JOB, report: '/elsewhere.xlsx' }) });
    const gone = close(other.menu, { code: 130, outcome });
    await press(other.tty, [['Về màn hình chính', '0']]);
    await gone;
    expect(said(other.tty)).not.toContain('Làm tiếp ngay');
  });

  it('the gaps of a rebuilt result lead to a check of the same list', async () => {
    const { menu, tty } = menuOn();
    const nav = close(menu, { code: 0, outcome: outcomeOf([app('zalo', { unknown: 9, left: 9, asked: 0 })]) }, false);
    await press(tty, [['Kiểm tra phần còn thiếu', '1']]);
    expect(await nav).toEqual({ to: 'check', params: { list: listOf().known }, replace: true });
  });

  it('still shows the result when the config was broken during the run, and then claims nothing about accounts', async () => {
    const { menu, tty } = menuOn({}, {
      lastJob: async () => {
        throw new Error('broken');
      },
    });
    const nav = close(menu, { code: 0, outcome: outcomeOf([app('zalo', { unknown: 9, left: 9, asked: 0, reasons: [{ kind: 'no_accounts' }] })]) });
    await press(tty, [['không còn tài khoản nào tra tiếp được', '0']]);
    expect(await nav).toEqual({ to: 'back' });
    expect(said(tty)).not.toContain('Đăng nhập tài khoản');
  });

  it('a failure waits to be read before the menu comes back', async () => {
    const { menu, tty } = menuOn();
    const nav = close(menu, { code: 1, error: 'Ổ đĩa đã đầy.' });
    await press(tty, [['Ổ đĩa đã đầy.', '\r']]);
    expect(await nav).toEqual({ to: 'back' });
  });
});

const totals = (yes: number, unknown = 0) => ({ yes, not_found: 2, unknown, skipped: 0, invalid: 1 });
const runOf = (more: Partial<RunEntry> = {}): RunEntry => ({
  at: NOW - HOUR,
  csv: join(dir, 'khach-hang.xlsx'),
  apps: ['telegram', 'zalo'],
  rows: 128,
  report: join(dir, 'khach-hang-ket-qua.xlsx'),
  log: '',
  counts: { valid: 12, invalid: 1, apps: { telegram: totals(10), zalo: totals(3, 7) }, stale: { telegram: 0, zalo: 0 } },
  ...more,
});

describe('saved results', () => {
  const fact = (run: RunEntry, more: Partial<SavedRunFacts> = {}): SavedRunFacts => ({
    run,
    state: 'counted',
    summary: { rows: 13, valid: 12, invalid: 1, perApp: run.counts?.apps as never, stale: { telegram: 0, zalo: 0 } as never, yesByCountry: new Map() },
    file: 'same',
    canContinue: false,
    hasLog: false,
    files: ['open', 'reveal'],
    ...more,
  });

  it('lists when, which list, which apps and how complete, newest first', () => {
    const runs = [
      fact(runOf()),
      fact(runOf({ at: NOW - 24 * HOUR, csv: '/x/thang-11.csv', apps: ['telegram'] }), { file: 'missing' }),
      fact(runOf({ at: NOW - 48 * HOUR }), { state: 'interrupted', summary: undefined }),
      fact(runOf({ at: NOW - 72 * HOUR }), { state: 'running', summary: undefined }),
      fact(runOf({ at: NOW - 96 * HOUR }), { state: 'unread', summary: undefined }),
    ];
    expect(lines(savedRunsPanel(runs, window(80, 24), viTr, NOW), window(80, 24)).slice(3, 9)).toEqual([
      '│   LÚC           DANH SÁCH         ỨNG DỤNG         KẾT QUẢ',
      expect.stringMatching(/^│ . 10:00         khach-hang\.xlsx   telegram, zalo   17\/24 lượt$/),
      expect.stringMatching(/^│ . 23\/12 11:00   thang-11\.csv      telegram         đủ 12 lượt$/),
      expect.stringMatching(/^│ . 22\/12 11:00   khach-hang\.xlsx   telegram, zalo   bị ngắt giữa chừng$/),
      expect.stringMatching(/^│ . 21\/12 11:00   khach-hang\.xlsx   telegram, zalo   đang chạy$/),
      expect.stringMatching(/^│ . 20\/12 11:00   khach-hang\.xlsx   telegram, zalo   mở để xem$/),
    ]);
    // Without highlighting, the lost file is named under its row, and only there.
    expect(textOf(savedRunsPanel(runs, PLAIN_UI, viTr, NOW)).match(/File kết quả không còn ở chỗ cũ/g)).toHaveLength(1);
  });

  it.each(SIZES)('one run fits with its table and choices in every language: %s', (_name, ui) => {
    const facts = fact(runOf({ log: '/Users/lan/data/check-1.log' }), { canContinue: true, hasLog: true, file: 'changed' });
    for (const lang of LANGS) {
      const tr = translator(lang);
      for (const panel of [savedRunPanel(facts, ui, tr, NOW), savedRunsPanel([facts], ui, tr, NOW), savedRunsPanel([], ui, tr, NOW)]) {
        const shown = lines<unknown>(panel as Panel<unknown>, ui, tr);
        for (const line of shown) expect(displayWidth(line), `${lang}: ${line}`).toBeLessThan(ui.columns);
        if (ui.rich) expect(shown.length).toBeLessThan(ui.rows);
      }
    }
  });

  it('a file that is gone cannot be opened, one that was edited can, with a word of warning', () => {
    const missing = textOf(savedRunPanel(fact(runOf(), { file: 'missing' }), PLAIN_UI, viTr, NOW));
    expect(missing).toContain('File kết quả không còn ở chỗ cũ');
    expect(missing).not.toMatch(/O\. |F\. /);
    expect(missing).toContain('telegram 10 2 0');
    expect(missing).toContain('R. Tạo lại file kết quả của danh sách này');
    const changed = textOf(savedRunPanel(fact(runOf(), { file: 'changed' }), PLAIN_UI, viTr, NOW));
    expect(changed).toContain('đã được sửa hoặc thay');
    expect(changed).toContain('O. Mở file kết quả');
  });

  it('a run that was cut short has no numbers and no file of its own, but its answers are safe', () => {
    const text = textOf(savedRunPanel(fact(runOf(), { state: 'interrupted', summary: undefined, canContinue: true }), PLAIN_UI, viTr, NOW));
    expect(text).toContain('Các câu trả lời đã có vẫn được lưu');
    expect(text).toContain('C. Làm tiếp lần kiểm tra này');
    expect(text).not.toMatch(/O\. |ỨNG DỤNG/);
  });

  const remember = (...runs: RunEntry[]): void => {
    for (const run of runs.toReversed()) openRunHistory(dir)?.add(run);
  };
  const input = { format: 'xlsx', size: 1, mtimeMs: 1, width: 2, column: 2 } as const;

  it('opens a run with its own numbers, goes on with it only when it is the last unfinished job', async () => {
    writeFileSync(join(dir, 'khach-hang-ket-qua.xlsx'), 'x');
    const stamp = stampOf(join(dir, 'khach-hang-ket-qua.xlsx'));
    remember(
      runOf({ id: 'job-1', startedAt: 1, state: 'stopped', input, reportStamp: stamp }),
      runOf({ id: 'job-0', startedAt: 1, state: 'stopped', input, at: NOW - 30 * HOUR, reportStamp: { size: 9, mtimeMs: 9 } }),
    );
    const opened: string[] = [];
    const { menu, tty } = menuOn({ openFile: async (path) => opened.push(path) > 0 }, { lastJob: async () => JOB });
    const nav = historyScreen(menu);
    await press(tty, [
      ['Kết quả đã lưu', '\u001b[B'],
      ['Enter xem chi tiết', '\r'],
      ['đã được sửa hoặc thay', '\u001b'],
    ]);
    expect(said(tty)).not.toContain('Làm tiếp lần kiểm tra này');
    await press(tty, []);
    await tty.send('\u001b[A');
    await tty.send('\r');
    await press(tty, [['Làm tiếp lần kiểm tra này', 'o']]);
    await tty.send('c');
    expect(await nav).toEqual({ to: 'check', params: { job: JOB }, replace: true });
    expect(opened).toEqual([join(dir, 'khach-hang-ket-qua.xlsx')]);
  });

  it('makes the result of a list again whose columns were not remembered', async () => {
    remember(runOf());
    const { menu, tty } = menuOn();
    const nav = historyScreen(menu);
    await press(tty, [['Kết quả đã lưu', '\r'], ['Tạo lại file kết quả', 'r']]);
    expect(await nav).toEqual(go('rebuild', { list: { input: { path: join(dir, 'khach-hang.xlsx') }, source: undefined } }));
  });

  it('makes it again with the columns of that run, and with what the list looked like then', async () => {
    const csv = join(dir, 'khach-hang.xlsx');
    const source = { ...input, width: 3, consentColumn: 3 };
    remember(runOf({ id: 'job-1', startedAt: 1, state: 'finished', input: source }));
    const { menu, tty } = menuOn();
    const nav = historyScreen(menu);
    await press(tty, [['Kết quả đã lưu', '\r'], ['Tạo lại file kết quả', 'r']]);
    expect(await nav).toEqual(go('rebuild', { list: { input: { path: csv, column: '2', consentColumn: '3' }, source } }));
  });

  it('with nothing checked yet it says so, and Esc leaves', async () => {
    const { menu, tty } = menuOn();
    const nav = historyScreen(menu);
    await press(tty, [['Chưa có lần kiểm tra nào', '\u001b']]);
    expect(await nav).toEqual({ to: 'back' });
  });

  it('a check in another window is running, not cut short', async () => {
    remember(runOf({ id: 'job-1', startedAt: 1, state: 'running', pid: process.pid, input, counts: undefined }));
    const lock = join(dir, 'check.lock');
    mkdirSync(dir, { recursive: true });
    writeFileSync(lock, JSON.stringify({ pid: process.pid }));
    utimesSync(lock, NOW / 1000, NOW / 1000);
    const { menu, tty } = menuOn();
    const nav = historyScreen(menu);
    await press(tty, [['đang chạy', '\r'], ['đang chạy ở cửa sổ khác', 'b'], ['Enter xem chi tiết', 'b']]);
    expect(await nav).toEqual({ to: 'back' });
    expect(said(tty)).not.toContain('Tạo lại file kết quả của danh sách này');
  });
});
