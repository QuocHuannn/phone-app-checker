import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { menuHost } from '../src/cli.ts';
import type { ParsedInput } from '../src/csv.ts';
import type { AppEstimate } from '../src/estimate.ts';
import { combineEstimates } from '../src/estimate.ts';
import { openRunHistory } from '../src/history.ts';
import { LANGS, translator, type Lang } from '../src/i18n/index.ts';
import { checkScreen } from '../src/menu/check.ts';
import { consentColumnPanel, consentLookingColumn, phoneColumnPanel, unclearPanel } from '../src/menu/columns.ts';
import type { MenuContext } from '../src/menu/context.ts';
import { hostData, type CheckPlan, type HostData, type Job } from '../src/menu/data.ts';
import { appsPanel, outlook, planPanel, rebuildPanel, type PlanView } from '../src/menu/plan.ts';
import { back, go, replace, type Nav, type ScreenParams } from '../src/menu/nav.ts';
import { rebuildScreen } from '../src/menu/rebuild.ts';
import { panelLines } from '../src/menu/widgets.ts';
import type { AppPlan } from '../src/plan.ts';
import { localDay, Store, type AccountState } from '../src/store.ts';
import type { App } from '../src/types.ts';
import { createUi, displayWidth, PLAIN_UI, stripAnsi, type Ui } from '../src/ui.ts';
import { UserError } from '../src/user-error.ts';
import { scriptedTerminal } from './helpers/menu-io.ts';
import { writeTestWorkbook } from './helpers/workbook.ts';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const AT = new Date(2026, 11, 24, 10, 0).getTime();
const vi = translator('vi');

const windowOf = (columns: number, rows: number): Ui => createUi({ isTTY: true, columns, rows }, { TERM: 'xterm-256color' });
const textOf = (view: PlanView, ui: Ui, lang: Lang = 'vi'): string[] => panelLines(planPanel(view, ui, translator(lang)), ui, translator(lang)).map(stripAnsi);

/** `days`: how many days the work takes when it stops at each daily limit; `now`: numbers the run of today asks. */
function appPlan(app: App, toAsk: number, dailyCap: number, minutes: number, more: Partial<AppPlan> & { days?: number; now?: number } = {}): AppPlan {
  const { days = 1, now = Math.min(toAsk, dailyCap), ...plan } = more;
  const estimate: AppEstimate = { app, toAsk, today: Math.min(toAsk, dailyCap), finishAt: AT + minutes * MINUTE, stopping: { days, firstRun: { numbers: now, endsAt: AT } } };
  return { app, toAsk, reused: 0, outOfScope: 0, accounts: 1, dailyCap, roomToday: dailyCap, estimate, ...plan };
}

const input = (more: Partial<ParsedInput> = {}): ParsedInput => ({
  entries: [],
  column: 'SĐT',
  columnNumber: 2,
  otherPhoneColumns: [],
  someoneElse: false,
  hasHeader: true,
  rows: 128,
  duplicates: 5,
  titles: ['Tên', 'SĐT', 'Đã đồng ý'],
  kinds: { check: 116, duplicate: 5, invalid: 3, no_consent: 4 },
  numberCells: 0,
  sheet: { index: 1, name: 'Tháng 12' },
  consent: { column: 3, title: 'Đã đồng ý', rows: { yes: 124, no: 0, empty: 4, unclear: 0 }, conflicts: 0, unclear: [], unclearKinds: 0 },
  ...more,
});

/** The plan of the confirmed preview. */
function preview(plan: Partial<CheckPlan> = {}, view: Partial<PlanView> = {}): PlanView {
  const apps = [appPlan('telegram', 116, 200, 28), appPlan('whatsapp', 116, 300, 13), appPlan('zalo', 116, 30, 62 * 60, { days: 4 })];
  return {
    plan: {
      at: AT,
      counts: { rows: 128, check: 116, duplicate: 5, invalid: 3, noConsent: 4 },
      apps,
      estimate: combineEstimates(apps.map(({ estimate }) => estimate)),
      storedWithoutConsent: 0,
      workbookProblem: undefined,
      input: input(),
      target: { path: '/work/khach-hang-ket-qua.xlsx', state: 'new', isOpen: false, free: '/work/khach-hang-ket-qua-2.xlsx' },
      moved: undefined,
      source: undefined,
      ...plan,
    },
    ticked: ['telegram', 'whatsapp', 'zalo'],
    off: new Set(),
    listName: 'khach-hang.xlsx',
    resultName: 'khach-hang-ket-qua.xlsx',
    force: false,
    ...view,
  };
}

const job = (more: Partial<Job> = {}): Job => ({
  id: 'j1',
  input: { path: '/work/khach-hang.xlsx' },
  source: { format: 'xlsx', size: 1, mtimeMs: 1, width: 3, column: 2 },
  file: 'same',
  rows: 128,
  apps: ['zalo'],
  report: '/work/khach-hang-ket-qua.xlsx',
  startedAt: AT - 24 * HOUR,
  at: AT - 23 * HOUR,
  interrupted: false,
  left: 86,
  ...more,
});

describe('the plan as a screen', () => {
  it('says when the folder of the result is copied to the cloud, and refuses nothing', () => {
    const synced = textOf(preview({}, { isSynced: true }), windowOf(100, 40)).join('\n').replace(/\n│ */g, ' ');
    expect(synced).toContain('được chép lên đám mây (OneDrive, Google Drive hoặc tương tự)');
    expect(synced).toContain('Bắt đầu');
    expect(textOf(preview(), windowOf(100, 40)).join('\n')).not.toContain('OneDrive');
  });

  it('shows what is read, what each app has to do, what happens today and the choices, on one 80x24 window', () => {
    expect(textOf(preview(), windowOf(80, 24))).toEqual([
      `╭─ Kế hoạch kiểm tra ${'─'.repeat(58)}`,
      '│ File      sheet "Tháng 12" của khach-hang.xlsx',
      '│ Cột số    "SĐT"',
      '│ Đồng ý    "Đã đồng ý", 4 dòng không được tra',
      '│ Số        128 dòng: 116 số khác nhau, 5 trùng, 3 sai số, 4 chưa đồng ý',
      '│ Kết quả   khach-hang-ket-qua.xlsx (và .csv)',
      '│',
      '│ ỨNG DỤNG       CẦN TRA   ĐÃ CÓ   TỐI ĐA/NGÀY   SỚM NHẤT XONG',
      '│ [x] telegram       116       0           200   khoảng 28 phút',
      '│ [x] whatsapp       116       0           300   khoảng 13 phút',
      '│ [x] zalo           116       0            30   khoảng 4 ngày',
      '│',
      '│ ⚠ Hôm nay zalo chỉ tra 30 số, còn 86 số để các ngày sau.',
      '│ Chỉ tra số của những người đã đồng ý.',
      `╰${'─'.repeat(78)}`,
      '❯ Bắt đầu, dừng khi hết hạn mức hôm nay',
      '  Bắt đầu và chờ đến khi xong hết (máy luôn bật, cắm điện)',
      '  Chọn app',
      '  Đổi cột số điện thoại',
      '  Chọn cột đồng ý',
      '  Đổi sheet',
      '  Đổi nơi lưu kết quả',
      '↑↓ di chuyển · Enter chọn · Esc hoặc b quay lại',
    ]);
  });

  it('keeps every number in sight in a 60x18 window: the changes then share one choice', () => {
    const lines = textOf(preview({ input: input({ consent: undefined, titles: ['Tên', 'SĐT'] }), counts: { rows: 124, check: 116, duplicate: 5, invalid: 3, noConsent: 0 } }), windowOf(60, 18));
    expect(lines.length).toBeLessThanOrEqual(17);
    for (const text of ['chưa chọn, sẽ tra mọi số trong danh sách', '[x] zalo', 'khoảng 4 ngày', 'còn 86 số để các ngày sau.', 'Chỉ tra số của những người đã đồng ý.', 'Đổi app, cột hoặc nơi lưu kết quả']) {
      expect(lines.join('\n')).toContain(text);
    }
    expect(lines.join('\n')).not.toContain('↓ …');
  });

  it('where not all of it fits, the warnings, the times and the reminder come first, and the end says that there is more', () => {
    const lines = textOf(preview({}, { job: job({ file: 'changed' }) }), windowOf(60, 18));
    for (const text of ['khoảng 4 ngày', 'còn 86 số để các ngày sau.', 'Chỉ tra số của những người đã đồng ý.', 'Cột số    "SĐT"', '↓ …']) expect(lines.join('\n')).toContain(text);
  });

  it('never leaves the window in any language, with every warning there is', () => {
    const everything = preview(
      {
        input: input({
          someoneElse: true,
          otherPhoneColumns: [1, 3],
          consent: { column: 3, title: 'Đã đồng ý', rows: { yes: 100, no: 0, empty: 4, unclear: 24 }, conflicts: 2, unclear: [{ text: 'hỏi lại', rows: 24 }], unclearKinds: 1 },
        }),
        storedWithoutConsent: 3,
        workbookProblem: new UserError('excelSheetEmpty', [{ sheet: 'x' }]),
      },
      { job: job({ interrupted: true, file: 'changed' }), notice: 'x', placeProblem: 'y' },
    );
    for (const lang of LANGS) {
      for (const [columns, rows] of [[80, 24], [60, 18], [40, 12]] as const) {
        const lines = textOf(everything, windowOf(columns, rows), lang);
        expect(lines.length).toBeLessThanOrEqual(rows - 1);
        for (const line of lines) expect(displayWidth(line), line).toBeLessThanOrEqual(columns - 1);
        expect(lines.filter((line) => line.startsWith('❯'))).toHaveLength(1);
      }
    }
  });

  it('has the same facts and every change as numbered lines without a frame', () => {
    const lines = textOf(preview(), PLAIN_UI);
    const text = lines.join('\n');
    expect(text).not.toMatch(/[╭│╰✔⚠❯\u001b]/);
    for (const fact of ['128 dòng: 116 số khác nhau, 5 trùng, 3 sai số, 4 chưa đồng ý', '[x] zalo', 'khoảng 4 ngày', '[!] Hôm nay zalo chỉ tra 30 số', 'Chỉ tra số của những người đã đồng ý.']) expect(text).toContain(fact);
    expect(lines).toContain('  1. Bắt đầu, dừng khi hết hạn mức hôm nay');
    expect(lines).toContain('  7. Đổi nơi lưu kết quả');
  });

  it('says why nothing can be started: no app, nobody agreed, no place for the result, no account', () => {
    const start = (view: PlanView): string | undefined => textOf(view, PLAIN_UI).find((line) => line.startsWith('  1. '));
    expect(start(preview({}, { ticked: [] }))).toContain('(chưa chọn app nào)');
    expect(start(preview({ counts: { rows: 4, check: 0, duplicate: 0, invalid: 0, noConsent: 4 } }))).toContain('(chưa ai ghi rõ là đồng ý)');
    expect(start(preview({}, { placeProblem: 'x' }))).toContain('(không lưu được kết quả ở đó)');
    const gone = preview({ apps: [appPlan('zalo', 5, 0, 0, { accounts: 0 })] }, { ticked: [] });
    expect(start(gone)).toContain('(không có tài khoản nào dùng được)');
    expect(textOf(gone, PLAIN_UI)).toContain('  2. Đăng nhập tài khoản');
    for (const view of [preview({}, { ticked: [] }), gone]) expect(textOf(view, PLAIN_UI).join('\n')).not.toContain('chờ đến khi xong');
  });

  it('with the accounts at their limit only waiting can start; with every answer known only the file is written', () => {
    const capped = textOf(preview({ apps: [appPlan('zalo', 86, 30, 60 * 60, { days: 4, now: 0 })] }, { ticked: ['zalo'] }), PLAIN_UI).join('\n');
    expect(capped).toContain('Lúc này chưa tra được zalo');
    expect(capped).toMatch(/1\. Bắt đầu, dừng khi hết hạn mức hôm nay \(tài khoản đang nghỉ hoặc hết hạn\s+mức hôm nay\)/);
    expect(capped).toMatch(/2\. Bắt đầu và chờ đến khi xong hết \(máy luôn bật, cắm điện\)$/m);

    const known = textOf(preview({ apps: [appPlan('zalo', 0, 30, 0, { reused: 116, days: 0 })] }, { ticked: ['zalo'] }), PLAIN_UI).join('\n');
    expect(known).toContain('1. Ghi file kết quả từ các câu trả lời đã có');
    expect(known).toContain('Mọi số đều đã có câu trả lời còn mới');
  });

  it('warns about the column: somebody else\'s, other ones, mostly wrong numbers; and offers a column about consent without using it', () => {
    const doubtful = preview(
      { input: input({ someoneElse: true, column: 'SĐT vợ', otherPhoneColumns: [1], consent: undefined, titles: ['Zalo', 'SĐT vợ'] }), counts: { rows: 10, check: 2, duplicate: 0, invalid: 8, noConsent: 0 } },
    );
    const text = textOf(doubtful, windowOf(100, 40)).join('\n');
    expect(text).toContain('⚠ "SĐT vợ" có vẻ là số của người khác. Họ đã đồng ý chưa?');
    expect(text).toContain('⚠ Còn cột số khác: "Zalo". Đã đúng cột chưa?');
    expect(text).toContain('⚠ Hơn nửa số dòng không có số hợp lệ. Đã đúng cột chưa?');

    const table = { format: 'csv', headerIndex: 0, rows: [['Tên', 'SĐT', 'Đã đồng ý'], ['An', '1', 'có']], width: 3, phoneColumn: 1, columnFormats: [], entryOf: new Int32Array(2) } as const;
    const offered = preview({ input: input({ consent: undefined, table: { ...table, rows: table.rows.map((row) => [...row]), columnFormats: [] } }) });
    expect(textOf(offered, windowOf(80, 24)).join('\n')).toContain('⚠ chưa chọn cột "Đã đồng ý", sẽ tra mọi số');
  });

  it('a job says since when, that it was cut off, and that the list has changed', () => {
    const lines = textOf(preview({}, { job: job({ interrupted: true, file: 'changed', rows: 100 }) }), windowOf(100, 40));
    expect(lines[0]).toContain('Làm tiếp việc đang dở');
    expect(lines.join('\n')).toContain('Bắt đầu từ 23/12 10:00 rồi bị ngắt.');
    expect(lines.join('\n')).toContain('lần trước 100 dòng, nay 128 dòng');
  });
});

describe('the apps to tick', () => {
  const said = (ticked: readonly App[]): string => outlook({ ...preview(), ticked }, PLAIN_UI, vi).map((line) => (typeof line === 'string' ? line : line.text)).join('\n');

  it('a result that is made again: the columns, who is left out, and that nobody is asked, before anything is written', () => {
    const consent = { column: 3, title: 'Đồng ý', rows: { yes: 100, no: 20, empty: 4, unclear: 4 }, conflicts: 0, unclear: [{ text: 'hỏi lại', rows: 4 }], unclearKinds: 1 };
    const agreed = preview({ input: input({ consent }), counts: { rows: 128, check: 100, duplicate: 0, invalid: 0, noConsent: 28 } });
    for (const ui of [windowOf(80, 24), windowOf(60, 18), PLAIN_UI]) {
      const text = panelLines(rebuildPanel(agreed, ui, translator('vi')), ui, translator('vi')).map(stripAnsi).join(' ').replace(/ *│? +/g, ' ');
      for (const fact of ['"SĐT"', '"Đồng ý", không đưa câu trả lời của 28 dòng vào', 'Ghi file kết quả từ các câu trả lời đã có']) expect(text).toContain(fact);
      // In the low window that is below the columns, a page down.
      expect(text).toContain(ui.rows < 24 ? 'PgDn' : 'không hỏi app nào');
      expect(text).not.toContain('CẦN TRA');
    }
    const nobody = preview({ counts: { rows: 3, check: 0, duplicate: 0, invalid: 0, noConsent: 3 } });
    expect(rebuildPanel(nobody, PLAIN_UI, translator('vi')).actions?.[0]).toMatchObject({ value: 'start', off: expect.any(String) });
  });

  it('the sentence follows the ticks: what is late, or when it ends and which app is slowest', () => {
    expect(said(['telegram', 'zalo'])).toBe('[!] Hôm nay zalo chỉ tra 30 số, còn 86 số để các ngày sau.');
    expect(said(['telegram', 'whatsapp'])).toBe('Nếu không gặp trục trặc, khoảng 10:28 là xong. Chậm nhất là telegram.');
    expect(said(['whatsapp'])).toBe('Nếu không gặp trục trặc, khoảng 10:13 là xong.');
    expect(said([])).toBe('');
  });

  it('an account that is shut out cannot be ticked, an app that is turned off can, for this check', () => {
    const { plan } = preview({ apps: [appPlan('zalo', 116, 0, 0, { accounts: 0 }), appPlan('line', 116, 50, 10)] });
    const panel = appsPanel({ plan, off: new Set(['line']) }, [], PLAIN_UI, vi);
    expect(panel.rows?.[0]?.off).toBe('tài khoản không dùng được');
    expect(panel.rows?.[1]?.off).toBeUndefined();
    expect(panel.rows?.[1]?.detail).toEqual(['Đang tắt trong phần Cài đặt. Đánh dấu ở đây chỉ áp dụng cho lần này.']);
  });
});

describe('the column pickers', () => {
  const columns = {
    rows: 128,
    columns: [
      { index: 1, title: 'Tên', samples: ['An', 'Bình'], filled: 128, phones: 0, agreed: 0 },
      { index: 2, title: 'SĐT', samples: ['+8490****567'], filled: 128, phones: 123, agreed: 0 },
      { index: 3, title: 'SĐT vợ', samples: ['+8491****678'], filled: 9, phones: 9, agreed: 0 },
      { index: 4, title: '', samples: [], filled: 0, phones: 0, agreed: 0 },
      { index: 5, title: '', samples: ['có'], filled: 120, phones: 0, agreed: 120 },
    ],
  };

  it('show title, how many cells fit and masked examples; an empty column is left out, one without a title gets its number', () => {
    const ui = windowOf(80, 24);
    const lines = panelLines(phoneColumnPanel(columns, { reason: 'Vì sao', taken: 5, total: 128 }, ui, vi), ui, vi, { focus: 2 }).map(stripAnsi);
    expect(lines).toEqual([
      `╭─ Cột nào chứa số điện thoại cần tra? ${'─'.repeat(40)}`,
      '│ ⚠ Vì sao',
      '│',
      '│   CỘT      SỐ HỢP LỆ   VÍ DỤ',
      '│   Tên          0/128   An · Bình',
      '│   SĐT        123/128   +8490****567',
      '│ ❯ SĐT vợ       9/128   +8491****678',
      '│   Cột 5        0/128   có',
      '│',
      '│ ⚠ Có vẻ là số của người khác (người thân, nhân viên, người giới thiệu), không',
      '│ phải của khách.',
      `╰${'─'.repeat(78)}`,
      '↑↓ di chuyển · Enter chọn · Esc hoặc b quay lại',
    ]);
    const long = panelLines(phoneColumnPanel(columns, { total: 9000 }, ui, vi), ui, vi).map(stripAnsi).join('\n');
    expect(long).toContain('Đếm trong 128 dòng đầu.');
  });

  it('consent: none comes first, the phone column cannot be taken, and one line says what the choice does', () => {
    const panel = consentColumnPanel(columns, { taken: 2, total: 128 }, PLAIN_UI, vi);
    expect(panel.rows?.map(({ value, off }) => [value, off])).toEqual([[0, undefined], [1, undefined], [2, 'Đang là cột số điện thoại.'], [3, undefined], [5, undefined]]);
    expect(panelLines(panel, PLAIN_UI, vi).join('\n')).toMatch(/Chỉ tra những người có ô ghi rõ là đồng ý[\s\S]*1\. Không dùng cột nào/);
  });

  it('answers with many digits are not shown, and answers that do not fit are counted', () => {
    const text = panelLines(unclearPanel([{ text: 'gọi 0901234567', rows: 2 }, { text: 'hỏi lại', rows: 1 }], 7, vi), PLAIN_UI, vi, { ticked: new Set() }).join('\n');
    expect(text).not.toContain('0901234567');
    expect(text).toContain('"hỏi lại"');
    expect(text).toContain('Còn 7 câu khác');
  });

  it.each([
    [['SĐT', 'Đã đồng ý'], 2],
    [['SĐT', 'Dong_y'], 2],
    [['SĐT', 'Marketing Consent'], 2],
    [['SĐT', '同意'], 2],
    [['SĐT', '동의'], 2],
    [['SĐT', 'Hop dong y te'], undefined],
    [['SĐT', 'Hợp đồng y tế'], undefined],
    [['Đồng ý', 'Ghi chú'], undefined],
  ])('%j: the column about consent is %s', (titles, expected) => {
    const table = { format: 'csv' as const, headerIndex: 0, rows: [titles, ['x', 'x']], width: 2, phoneColumn: 0, columnFormats: [], entryOf: new Int32Array(2) };
    expect(consentLookingColumn({ titles, columnNumber: 1, table })).toBe(expected);
    expect(consentLookingColumn({ titles, columnNumber: 1, table: { ...table, rows: [titles, ['x', '']] } })).toBeUndefined();
  });
});

/* The screen over the data the program really gives it: files and a database in a scratch home, fake platforms. */
describe('the check screen', () => {
  let dir: string;
  let dataDir: string;
  let csv: string;
  let time: number;
  let asked: string[];
  let runs: string[][];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pac-menu-plan-'));
    dataDir = join(dir, 'home', 'data');
    csv = join(dir, 'list.csv');
    time = AT;
    asked = [];
    runs = [];
    mkdirSync(join(dir, 'home'), { recursive: true });
    write('name,phone\nAn,0901234567\nBinh,0912345678\nChi,0987654321\n');
    configure(30);
    session('zalo', 'z');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** The clock of the tests is not that of the file system. */
  function write(text: string, at = AT - HOUR): void {
    writeFileSync(csv, text);
    utimesSync(csv, at / 1000, at / 1000);
  }

  function configure(zaloCap: number): void {
    const pacing = { minIntervalMs: 0, jitterMs: 0, batchSize: 1 };
    writeFileSync(join(dir, 'home', 'checker.config.json'), JSON.stringify({ configVersion: 3, dataDir: 'data', apps: { telegram: pacing, zalo: { ...pacing, dailyCap: zaloCap } } }));
  }

  function session(app: App, name: string): void {
    mkdirSync(join(dataDir, 'sessions', app, name), { recursive: true });
  }

  function record(app: App, name: string, state: Partial<AccountState>): void {
    const store = Store.open(dataDir);
    store.saveAccount({ ...store.getAccount(app, name), day: localDay(AT), ...state });
    store.close();
  }

  /** Answer the questions of the screen, on a terminal without single keys. */
  async function visit(
    answers: string[],
    params?: ScreenParams['check'],
    data: (real: HostData) => Partial<HostData> = () => ({}),
    open: (menu: MenuContext) => Promise<Nav> = (menu) => checkScreen(menu, params),
  ) {
    const terminal = scriptedTerminal(answers);
    const host = menuHost(
      terminal.io,
      {
        env: { PHONE_APP_CHECKER_HOME: join(dir, 'home') },
        lifecycleDir: join(dir, 'lifecycle'),
        loadAdapter: async (app) => ({
          app,
          async login() {},
          async open() {
            return {
              async check(batch) {
                asked.push(...batch.map(({ e164 }) => e164));
                return new Map(batch.map(({ e164 }) => [e164, 'yes' as const]));
              },
              async close() {},
            };
          },
        }),
        now: () => time,
        sleep: async (ms) => void (time += ms),
        random: () => 0,
        log: () => {},
        print: () => {},
        exit: () => {},
      },
      {},
    );
    const { run } = host;
    host.run = (args, lang, piped) => {
      runs.push(args);
      return run(args, lang, piped);
    };
    const real = hostData(host, () => 'en');
    const menu: MenuContext = {
      host,
      data: { ...real, ...data(real) },
      now: () => time,
      say: (text = '') => void terminal.io.output.write(`${text}\n`),
      lang: 'en',
      ui: PLAIN_UI,
      themeMode: 'auto',
      themeOverride: false,
    };
    const nav = await open(menu);
    expect(terminal.remaining()).toEqual([]);
    return { nav, screen: terminal.screen(), flat: terminal.screen().replace(/\s+/g, ' '), lastJob: await real.lastJob() };
  }

  const option = (name: string): string | undefined => runs.at(-1)?.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const out = (): string | undefined => runs.at(-1)?.[2];

  it('goes on with a job under its own name: the same choices, only the number that is left', async () => {
    configure(2);
    const first = await visit([csv, '1', 'b']);
    expect(first.flat).toContain('Today zalo can only be asked about 2, the other 1 on later days.');
    expect(first.lastJob).toMatchObject({ left: 1 });
    time = AT + 24 * HOUR;
    asked = [];
    const { nav, flat, lastJob } = await visit(['1', 'b'], { job: first.lastJob as Job });
    expect(flat).toContain('Continue the unfinished check Started 24 Dec 10:00.');
    expect(flat).toContain('list-result.xlsx (and .csv), updates the last result');
    expect(flat).toMatch(/\[x\] zalo 1 2 2 /);
    expect(option('resume')).toBe(first.lastJob?.id);
    expect(asked).toHaveLength(1);
    expect(lastJob).toBeUndefined();
    expect(nav).toEqual(back);
  });

  it('b at the plan of a job goes back to whoever opened it, without a word about files', async () => {
    configure(2);
    const { lastJob } = await visit([csv, '1', 'b']);
    const { nav, flat } = await visit(['b'], { job: lastJob as Job });
    expect(nav).toEqual(back);
    expect(flat).not.toContain('Phone list');
    expect(runs).toHaveLength(1);
  });

  it('a job with other apps is a new one: what is left on the old app is still there to continue', async () => {
    configure(2);
    session('telegram', 't');
    const { lastJob } = await visit([csv, '1', 'b']);
    expect(lastJob).toMatchObject({ apps: ['telegram', 'zalo'] });
    await visit(['3', '1', '1', 'b'], { job: lastJob as Job });
    expect(runs.at(-1)?.[4]).toBe('telegram');
    expect(option('resume')).toBeUndefined();
    expect(openRunHistory(dataDir)?.list()).toHaveLength(2);
  });

  describe('a job whose list was renamed, and checked again under the new name', () => {
    let renamed: string;
    const NO = '+84912345678';
    /** One check of `list.csv` that is not finished, then the file gets its new name; `consentColumn` of both checks. */
    async function renameAfterCheck(before: string | undefined, after: string | undefined): Promise<Job> {
      renamed = join(dir, 'renamed.csv');
      write('name,phone,ok\nAn,0901234567,yes\nBinh,0912345678,no\nChi,0987654321,yes\n');
      const chosen = (path: string, consentColumn: string | undefined) => ({ list: { input: { path, ...(consentColumn === undefined ? {} : { consentColumn }) }, source: undefined } });
      configure(1);
      const { lastJob } = await visit(['1', 'b'], chosen(csv, before));
      renameSync(csv, renamed);
      configure(30);
      time = AT + 24 * HOUR;
      await visit(['1', 'b'], chosen(renamed, after));
      time = AT + 48 * HOUR;
      asked = [];
      return { ...(lastJob as Job), file: 'missing' };
    }

    it('goes by the consent column of the check under the new name', async () => {
      const job = await renameAfterCheck(undefined, '3');
      const { flat } = await visit([renamed, 'b', 'b'], { job });
      expect(flat).toContain('Consent "ok"');
      expect(flat).not.toContain('everybody in the list is looked up');
      expect(asked).not.toContain(NO);
    });

    it('asks for the consent column again when only the job had one', async () => {
      const job = await renameAfterCheck('3', undefined);
      const { flat } = await visit([renamed, 'b', 'b'], { job });
      expect(flat).toContain('Which column says who agreed?');
      expect(asked).not.toContain(NO);
    });

    it('a rebuild of the earlier check asks for it again as well, before it shows the answers of everybody', async () => {
      await renameAfterCheck('3', undefined);
      const run = openRunHistory(dataDir)?.list().find((entry) => entry.csv === csv);
      const list = { input: { path: csv, column: '2', consentColumn: '3' }, source: run?.input };
      const { flat } = await visit([renamed, 'b', 'b'], undefined, undefined, (menu) => rebuildScreen(menu, { list }));
      expect(flat).toContain('Which column says who agreed?');
      expect(flat).not.toContain('the result shows the answers of everybody in the list');
    });
  });

  it('a job whose list is gone asks for the file and starts a new check with it', async () => {
    configure(2);
    const { lastJob } = await visit([csv, '1', 'b']);
    const moved = join(dir, 'moved.csv');
    rmSync(csv);
    writeFileSync(moved, 'phone\n0901234567\n0934567890\n');
    time = AT + 24 * HOUR;
    const { flat } = await visit([moved, '1', '1', 'b'], { job: { ...(lastJob as Job), file: 'missing' } });
    expect(flat).toContain('list.csv is not where it was. Choose the file again; answers you already have are used again.');
    expect(option('resume')).toBeUndefined();
    expect(runs.at(-1)?.at(-1)).toBe(moved);
    // It took the place of the old one, which is not offered any more.
    expect(openRunHistory(dataDir)?.list().filter(({ state }) => state !== 'finished').map((run) => run.csv)).not.toContain(csv);
  });

  it.each([
    ['where the phone column was is another one', ['name,home,phone,consent', 'An,0901111111,0901234567,yes', 'Binh,,0912345678,no', 'Chi,,0987654321,yes'], '3', 'The column "phone" is not where it was last time. Choose it again.'],
    ['where the phone column was are no numbers', ['phone,name,note,consent', '0901234567,An,x,yes', '0912345678,Binh,x,no', '0987654321,Chi,x,yes'], '1', '"name" has no valid phone number.'],
  ])('a job whose columns moved, %s: asks for both again and never takes another column for the consent', async (_name, lines, column, why) => {
    configure(1);
    write('name,phone,consent\nAn,0901234567,yes\nBinh,0912345678,no\nChi,0987654321,yes\n');
    const { lastJob } = await visit([csv, '4', '1', 'b']);
    expect(lastJob?.input).toMatchObject({ column: '2', consentColumn: '3' });
    write(`${lines.join('\n')}\n`, AT);
    asked = [];
    time = AT + 24 * HOUR;
    // The numbers are in another column now, so the old result is not simply replaced: 1 takes the free name.
    const { flat } = await visit([column, '5', '1', '1', 'b'], { job: lastJob as Job });
    expect(flat).toContain(why);
    expect(flat).toContain('The sheet or the columns are different now, so choose the consent column again.');
    expect([option('column'), option('consent-column'), option('resume')]).toEqual([column, '4', undefined]);
    expect(asked).not.toContain('+84912345678');
  });

  it('a consent column: the unclear answers are gone through at once, and only who agreed is asked', async () => {
    write('name,phone,consent\nAn,0901234567,yes\nBinh,0912345678,no\nChi,0987654321,"sure, why not"\nDung,0934567890,call back\n');
    const { flat } = await visit([csv, '4', '2', '1', 'b']);
    expect(flat).toContain('Which of these answers mean yes?');
    expect(flat).toContain('4 rows: 2 different numbers, 0 repeated, 0 wrong, 2 without consent');
    expect(flat).toContain('1 row is unclear, so not looked up: "sure, why not".');
    expect(option('consent-yes')).toBe('call back');
    expect(asked.sort()).toEqual(['+84901234567', '+84934567890']);
  });

  it('nobody agreed: nothing can be started until another column is chosen', async () => {
    write('name,phone,consent\nAn,0901234567,no\n');
    const { flat } = await visit([csv, '4', '1', '4', '1', '1', 'b']);
    expect(flat).toContain('1. Start (nobody has a clear yes)');
    expect(option('consent-column')).toBeUndefined();
    expect(asked).toHaveLength(1);
  });

  it('several sheets: one is chosen first, and another one later asks for the consent column again', async () => {
    const book = join(dir, 'book.xlsx');
    const rows = [['Tên', 'SĐT', 'Đồng ý'], ['An', '0901234567', 'có'], ['Bình', '0912345678', 'không']];
    writeTestWorkbook(book, [{ name: 'Một', rows }, { name: 'Hai', rows: [...rows, ['Chi', '0987654321', 'có']] }]);
    // Sheet 1; its consent column; sheet 2; the consent column again; start.
    const { flat } = await visit([book, '1', '4', '5', '2', '4', '1', 'b']);
    expect(flat).toContain('More than one sheet of this file has phone numbers.');
    expect(flat).toContain('The sheet or the columns are different now');
    expect([option('sheet'), option('consent-column')]).toEqual(['Hai', '3']);
    expect(asked.sort()).toEqual(['+84901234567', '+84987654321']);
  });

  it('a workbook with one sheet says so instead of an empty choice', async () => {
    const book = join(dir, 'one.xlsx');
    writeTestWorkbook(book, [{ name: 'Một', rows: [['Tên', 'SĐT'], ['An', '0901234567']] }]);
    expect((await visit([book, '5', 'b', 'b'])).flat).toContain('[!] This file has only one sheet.');
  });

  it('a result that is open in a spreadsheet program: close it, or take the free name', async () => {
    const target = join(dir, 'list-result.xlsx');
    await visit([csv, '1', 'b']);
    writeFileSync(join(dir, '~$list-result.xlsx'), '');
    const { flat } = await visit([csv, '1', '1', '2', 'b']);
    expect(flat).toContain('The result file is open in another program. Close it there.');
    // "I have closed it" is not believed while it is still open.
    expect(flat.match(/It cannot be written until you close it there\./g)).toHaveLength(2);
    expect(out()).toBe(join(dir, 'list-result-2.xlsx'));
    expect(existsSync(target)).toBe(true);
  });

  it('every answer known: writes the file and asks nobody', async () => {
    await visit([csv, '1', 'b']);
    asked = [];
    const { flat } = await visit([csv, '1', 'b']);
    expect(flat).toContain('1. Write the result file from the answers there are');
    expect(asked).toEqual([]);
  });

  it('at the daily limit the default start is off with the reason, and waiting is still there', async () => {
    record('zalo', 'z', { usedToday: 30 });
    const { flat } = await visit([csv, '1', '2', 'b']);
    expect(flat).toContain("1. Start, and stop at today's limit (the accounts rest or have used up today's limit)");
    expect(runs.at(-1)).not.toContain('--no-wait');
  });

  it('a list too large for a workbook gets a CSV without being asked', async () => {
    const tooBig = new UserError('excelSheetEmpty', [{ sheet: 'x' }]);
    const { flat } = await visit([csv, '1', 'b'], undefined, (real) => ({ plan: async (request) => ({ ...(await real.plan(request)), workbookProblem: tooBig }) }));
    expect(flat).toContain('so the result is saved as .csv.');
    expect(out()).toBe(join(dir, 'list-result.csv'));
  });

  it('without an account that can be used it leads to a login that comes back to this list', async () => {
    record('zalo', 'z', { disabledReason: 'banned' });
    const { nav } = await visit([csv, '2']);
    expect(nav).toEqual(replace(go('login', { then: { to: 'check', params: { list: expect.objectContaining({ input: { path: csv }, accepted: [] }) } } })));
    rmSync(join(dataDir, 'sessions'), { recursive: true });
    const params = { list: { input: { path: csv }, source: undefined } };
    expect((await visit(['1'], params)).nav).toEqual(replace(go('login', { then: { to: 'check', params } })));
  });

  it('a job whose list is gone can be given up, and is then not offered again', async () => {
    configure(2);
    const { lastJob } = await visit([csv, '1', 'b']);
    rmSync(csv);
    const given = await visit(['x'], { job: { ...(lastJob as Job), file: 'missing' } });
    expect(given.flat).toContain('list.csv is not where it was.');
    expect(given.nav).toEqual(back);
    expect(given.lastJob).toBeUndefined();
    // The run itself stays among the saved results.
    expect(openRunHistory(dataDir)?.list()).toHaveLength(1);
  });

  it('a file that cannot be read says why, in front of the same question', async () => {
    const old = join(dir, 'old.xls');
    writeFileSync(old, Buffer.from('d0cf11e0a1b11ae1', 'hex'));
    const { flat, nav } = await visit([old, 'b']);
    expect(flat).toContain('This is an old Excel file (.xls)');
    expect(nav).toEqual(back);
  });
});
