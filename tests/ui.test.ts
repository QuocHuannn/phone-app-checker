import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  box,
  charWidth,
  createUi,
  displayWidth,
  formatDuration,
  formatLocalTime,
  isRich,
  PLAIN_UI,
  resolveTheme,
  Spinner,
  stripAnsi,
  strip,
  truncate,
  truncatePath,
  wrap,
} from '../src/ui.ts';
import { LANGS, translator } from '../src/i18n/index.ts';

const ESC = '\u001b';
const TTY = { isTTY: true, columns: 100, rows: 30 };
const RICH_ENV = { TERM: 'xterm-256color' };

afterEach(() => {
  vi.useRealTimers();
});

describe('resolveTheme / accent', () => {
  it('auto reads the last COLORFGBG segment: a bright background means light, another colour dark, nothing usable neutral', () => {
    expect(resolveTheme('auto', { COLORFGBG: '7;0' })).toBe('dark');
    expect(resolveTheme('auto', { COLORFGBG: '0;15' })).toBe('light');
    expect(resolveTheme('auto', { COLORFGBG: '12;8;15' })).toBe('light');
    expect(resolveTheme('auto', { COLORFGBG: ' 9 ' })).toBe('light');
    for (const value of [undefined, '', 'junk', '7;', ';', '7;-1', '0;15junk', '1;2;']) {
      expect(resolveTheme('auto', { COLORFGBG: value }), JSON.stringify(value)).toBe('neutral');
    }
    // macOS Terminal sets nothing: its background may be white or black.
    expect(resolveTheme('auto', {})).toBe('neutral');
  });

  it('explicit modes pass through untouched', () => {
    for (const mode of ['dark', 'light', 'high-contrast'] as const) {
      expect(resolveTheme(mode, { COLORFGBG: '0;15' })).toBe(mode);
      expect(resolveTheme(mode, {})).toBe(mode);
    }
  });

  it('the accent follows the resolved theme and the theme is visible on the Ui', () => {
    const dark = createUi(TTY, RICH_ENV, 'dark');
    const light = createUi(TTY, RICH_ENV, 'light');
    const contrast = createUi(TTY, RICH_ENV, 'high-contrast');
    expect(dark.theme).toBe('dark');
    expect(light.theme).toBe('light');
    expect(contrast.theme).toBe('high-contrast');
    expect(dark.accent('x')).toBe(`${ESC}[36mx${ESC}[39m`);
    expect(light.accent('x')).toBe(`${ESC}[34mx${ESC}[39m`);
    expect(contrast.accent('x')).toBe(`${ESC}[7m${ESC}[1mx${ESC}[22m${ESC}[27m`);
    expect(createUi(TTY, RICH_ENV).theme).toBe('neutral');
    // Semantic tones are not the accent: a warn frame is amber on the light theme.
    expect(box(light, 't', ['line'], 'warn').join('\n')).toContain(light.yellow('│'));
  });

  it('on an unknown background every colour can be read on white and on black, and so can warnings on a light one', () => {
    /** Relative luminance of a colour of the 6x6x6 cube (the only colours whose value does not depend on the terminal). */
    const luminance = (index: number): number => {
      const cube = index - 16;
      const channel = (level: number): number => {
        const value = (level === 0 ? 0 : 55 + 40 * level) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(Math.floor(cube / 36)) + 0.7152 * channel(Math.floor(cube / 6) % 6) + 0.0722 * channel(cube % 6);
    };
    const colourOf = (painted: string): number => Number(/38;5;(\d+)m/.exec(painted)?.[1]);
    for (const theme of ['neutral', 'high-contrast'] as const) {
      const ui = createUi(TTY, RICH_ENV, theme);
      for (const paint of [ui.red, ui.green, ui.yellow, ...(theme === 'neutral' ? [ui.accent] : [])]) {
        const at = luminance(colourOf(paint('x')));
        expect(1.05 / (at + 0.05), theme).toBeGreaterThan(3.8);
        expect((at + 0.05) / 0.05, theme).toBeGreaterThan(3.8);
      }
    }
    expect(1.05 / (luminance(colourOf(createUi(TTY, RICH_ENV, 'light').yellow('x'))) + 0.05)).toBeGreaterThan(4.5);
  });

  it('info box frames (banner, report box) pick up the accent colour', () => {
    const frame = (theme: 'dark' | 'light' | 'high-contrast') => box(createUi(TTY, RICH_ENV, theme), 'Title', ['body'])[0] ?? '';
    expect(frame('dark')).toContain(`${ESC}[36m`);
    expect(frame('light')).toContain(`${ESC}[34m`);
    expect(frame('high-contrast')).toContain(`${ESC}[7m`);
    expect(stripAnsi(frame('light'))).toBe(stripAnsi(frame('dark')));
  });

  it('the plain tier ignores the theme: identity paints, ASCII icons', () => {
    for (const theme of ['dark', 'light', 'high-contrast'] as const) {
      const ui = createUi({}, {}, theme);
      for (const paint of [ui.accent, ui.bold, ui.inverse, ui.yellow]) expect(paint('t'), theme).toBe('t');
    }
    expect(PLAIN_UI.accent).toBe(PLAIN_UI.bold);
    expect(box(PLAIN_UI, 't', ['l']).join('\n')).not.toContain(ESC);
  });
});

describe('isRich / createUi: when ANSI is allowed', () => {
  it('needs a terminal, a usable TERM and no NO_COLOR', () => {
    expect(isRich(TTY, RICH_ENV)).toBe(true);
    expect(isRich({ isTTY: false }, RICH_ENV)).toBe(false);
    expect(isRich({}, RICH_ENV)).toBe(false);
    expect(isRich(TTY, { TERM: 'dumb' })).toBe(false);
    expect(isRich(TTY, { TERM: 'DUMB' })).toBe(false);
    expect(isRich(TTY, {}, 'linux')).toBe(false);
    expect(isRich(TTY, { TERM: '' }, 'linux')).toBe(false);
    expect(isRich(TTY, { ...RICH_ENV, NO_COLOR: '1' })).toBe(false);
    // no-color.org: an empty NO_COLOR counts as not set.
    expect(isRich(TTY, { ...RICH_ENV, NO_COLOR: '' })).toBe(true);
  });

  it('PHONE_APP_CHECKER_PLAIN (anything but empty) forces the plain tier on a good terminal', () => {
    expect(isRich(TTY, { ...RICH_ENV, PHONE_APP_CHECKER_PLAIN: '1' })).toBe(false);
    expect(isRich(TTY, { ...RICH_ENV, PHONE_APP_CHECKER_PLAIN: '' })).toBe(true);
    const ui = createUi(TTY, { ...RICH_ENV, PHONE_APP_CHECKER_PLAIN: '1' });
    expect(ui.rich).toBe(false);
    expect(ui.bold('x')).toBe('x');
    expect(ui.icons.ok).toBe('[ok]');
  });

  it('paints with standard SGR codes on a rich terminal, closing each style on its own so they nest', () => {
    const ui = createUi(TTY, RICH_ENV, 'dark');
    expect(ui.rich).toBe(true);
    expect(ui.bold('x')).toBe(`${ESC}[1mx${ESC}[22m`);
    expect(ui.dim('x')).toBe(`${ESC}[2mx${ESC}[22m`);
    expect(ui.green('x')).toBe(`${ESC}[32mx${ESC}[39m`);
    expect(ui.yellow('x')).toBe(`${ESC}[33mx${ESC}[39m`);
    expect(ui.red('x')).toBe(`${ESC}[31mx${ESC}[39m`);
    expect(ui.inverse('x')).toBe(`${ESC}[7mx${ESC}[27m`);
    expect(stripAnsi(ui.bold(ui.red('nested')))).toBe('nested');
  });

  it.each([
    ['NO_COLOR', TTY, { ...RICH_ENV, NO_COLOR: '1' }],
    ['TERM=dumb', TTY, { TERM: 'dumb' }],
    ['not a TTY', { isTTY: false, columns: 100 }, RICH_ENV],
    ['no stream info at all', {}, {}],
  ])('writes no ANSI at all and uses ASCII icons: %s', (_name, stream, env) => {
    const ui = createUi(stream, env);
    expect(ui.rich).toBe(false);
    for (const paint of [ui.bold, ui.dim, ui.red, ui.green, ui.yellow, ui.accent, ui.inverse]) expect(paint('text')).toBe('text');
    const icons = Object.values(ui.icons).flat().join('');
    expect(icons).toMatch(/^[\x20-\x7e]*$/);
    expect(ui.icons.ok).toBe('[ok]');
  });

  it('uses Unicode icons on a rich terminal and PLAIN_UI is plain', () => {
    expect(createUi(TTY, RICH_ENV).icons.ok).toBe('✔');
    expect(PLAIN_UI.rich).toBe(false);
    expect(PLAIN_UI.bold('a')).toBe('a');
  });

  it('reads the window size each time, with sane defaults and a floor', () => {
    const stream = { isTTY: true, columns: 120, rows: 40 };
    const ui = createUi(stream, RICH_ENV);
    expect([ui.columns, ui.rows]).toEqual([120, 40]);
    stream.columns = 90;
    expect(ui.columns).toBe(90);
    stream.columns = 5;
    expect(ui.columns).toBe(20);
    expect([createUi({}, {}).columns, createUi({}, {}).rows]).toEqual([80, 24]);
  });
});

describe('display width', () => {
  it('counts ASCII 1, CJK / Hangul / full-width / emoji 2, combining marks 0', () => {
    expect(charWidth('a')).toBe(1);
    expect(charWidth('中')).toBe(2);
    expect(charWidth('한')).toBe(2);
    expect(charWidth('Ａ')).toBe(2);
    expect(charWidth('✅')).toBe(2);
    expect(charWidth('⬜')).toBe(2);
    expect(charWidth('🔍')).toBe(2);
    expect(charWidth('\u0301')).toBe(0);
    expect(charWidth('ế')).toBe(1);
    expect(displayWidth('abc')).toBe(3);
    expect(displayWidth('中文')).toBe(4);
    expect(displayWidth('e\u0301')).toBe(1);
    expect(displayWidth(`${ESC}[31mred${ESC}[39m`)).toBe(3);
  });
});

describe('truncate', () => {
  it('leaves text that fits alone', () => {
    expect(truncate('hello', 5)).toBe('hello');
    expect(truncate('', 3)).toBe('');
  });

  it('cuts to the width including the ellipsis', () => {
    expect(truncate('hello world', 8)).toBe('hello w…');
    expect(displayWidth(truncate('hello world', 8))).toBe(8);
    expect(truncate('hello world', 8, '...')).toBe('hello...');
  });

  it('never splits a wide character and never exceeds the width', () => {
    for (const text of ['한국어 텍스트입니다', '简体中文，很长的一行文字', '🔍🔑👤📄🩺 emoji row', 'Tiếng Việt có dấu rất dài']) {
      for (const max of [4, 5, 6, 7, 10]) {
        const cut = truncate(text, max);
        expect(displayWidth(cut), `${text} @ ${max}`).toBeLessThanOrEqual(max);
      }
    }
    // The 2-column hangul does not fit in the 1 column left before the ellipsis.
    expect(truncate('한한한', 4)).toBe('한…');
  });

  it('keeps colour codes and closes a span the cut falls into', () => {
    const cut = truncate(`${ESC}[32mgreen text here${ESC}[39m`, 7);
    expect(stripAnsi(cut)).toBe('green …');
    expect(cut.endsWith(`${ESC}[0m…`)).toBe(true);
    expect(displayWidth(cut)).toBe(7);
  });
});

describe('truncatePath', () => {
  it('keeps short paths and cuts long ones from the left, keeping the file name', () => {
    expect(truncatePath('/tmp/report.csv', 40)).toBe('/tmp/report.csv');
    const long = '/Users/boss/Documents/Customers 2026/October/batch-17/report.csv';
    const cut = truncatePath(long, 30);
    expect(displayWidth(cut)).toBeLessThanOrEqual(30);
    expect(cut.startsWith('…/')).toBe(true);
    expect(cut.endsWith('/report.csv')).toBe(true);
  });

  it('falls back to a hard cut when even the file name is too long, and never exceeds the width', () => {
    const cut = truncatePath('/a/b/' + 'x'.repeat(100) + '.csv', 20);
    expect(displayWidth(cut)).toBeLessThanOrEqual(20);
    expect(cut.endsWith('.csv')).toBe(true);
    for (const max of [8, 12, 40]) expect(displayWidth(truncatePath('/Users/khách hàng/báo cáo/한국어/中文.csv', max))).toBeLessThanOrEqual(max);
  });
});

describe('wrap', () => {
  it('breaks at spaces, keeps explicit line breaks, and never exceeds the width', () => {
    expect(wrap('one two three four', 9)).toEqual(['one two', 'three', 'four']);
    expect(wrap('a\nb', 10)).toEqual(['a', 'b']);
    expect(wrap('', 10)).toEqual(['']);
    expect(wrap('short', 10)).toEqual(['short']);
  });

  it('breaks long words and CJK text anywhere without splitting a wide character', () => {
    const lines = wrap('这是一段没有空格的很长的中文文字需要折行', 10);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(10);
    expect(lines.join('')).toBe('这是一段没有空格的很长的中文文字需要折行');
    for (const line of wrap('x'.repeat(25), 10)) expect(line.length).toBeLessThanOrEqual(10);
  });

  it('carries escape sequences along unbroken', () => {
    const lines = wrap(`${ESC}[1mbold words that wrap${ESC}[22m`, 10);
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(10);
    expect(stripAnsi(lines.join(' '))).toBe('bold words that wrap');
    expect(lines.join('')).toContain(`${ESC}[1m`);
  });

  it('keeps a paragraph\'s leading indent on every wrapped line (hanging indent) and never indents a blank line', () => {
    const lines = wrap('  1) Open the page and sign in with the phone number\n\n    deeper indent text that wraps too', 24);
    expect(lines).toEqual(['  1) Open the page and', '  sign in with the phone', '  number', '', '    deeper indent text', '    that wraps too']);
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(24);
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0 s'],
    [42_000, '42 s'],
    [59_400, '59 s'],
    [60_000, '1 min'],
    [5 * 60_000, '5 min'],
    [3_600_000, '1 h'],
    [3_600_000 + 5 * 60_000, '1 h 05 min'],
    [47 * 3_600_000, '47 h'],
    [48 * 3_600_000 - 1, 'about 2 days'],
    [4.4 * 24 * 3_600_000, 'about 4 days'],
    [-5, '0 s'],
  ])('%d ms -> %s', (ms, text) => {
    expect(formatDuration(ms, translator())).toBe(text);
  });

  it('is in the words of the language', () => {
    const vi = translator('vi');
    expect([28_000, 13 * 60_000, 6 * 3_600_000, 6 * 3_600_000 + 5 * 60_000, 4 * 24 * 3_600_000].map((ms) => formatDuration(ms, vi))).toEqual(['28 giây', '13 phút', '6 giờ', '6 giờ 5 phút', 'khoảng 4 ngày']);
    expect(LANGS.map((lang) => formatDuration(90 * 60_000, translator(lang)))).toEqual(['1 h 30 min', '1 giờ 30 phút', '1 jam 30 menit', '1 jam 30 minit', '1시간 30분', '1 小时 30 分钟']);
  });
});

describe('formatLocalTime', () => {
  const at = new Date(2026, 11, 7, 0, 19).getTime();

  it('is the clock alone on the same day, and has the day in the order of the language on another', () => {
    for (const lang of LANGS) expect(formatLocalTime(at, translator(lang), at + 60_000), lang).toBe('00:19');
    const before = new Date(2026, 11, 6, 23, 59).getTime();
    expect(LANGS.map((lang) => formatLocalTime(at, translator(lang), before))).toEqual(['07 Dec 00:19', '07/12 00:19', '07/12 00:19', '07/12 00:19', '12월 7일 00:19', '12月7日 00:19']);
  });
});

describe('box and strip', () => {
  const rich = createUi({ isTTY: true, columns: 80, rows: 24 }, RICH_ENV);

  it('draws a titled frame with a left bar only, so mixed-width text can never misalign a border', () => {
    const lines = box(rich, 'Report saved to /tmp/r.csv', ['plain line', '한국어 텍스트', '✅ emoji line'], 'ok');
    const plain = lines.map(stripAnsi);
    expect(plain[0]).toMatch(/^╭─ Report saved to \/tmp\/r\.csv ─+$/);
    expect(plain.at(-1)).toMatch(/^╰─+$/);
    expect(plain.slice(1, -1)).toEqual(['│ plain line', '│ 한국어 텍스트', '│ ✅ emoji line']);
    expect(plain.every((line) => displayWidth(line) <= rich.columns - 1)).toBe(true);
  });

  it('wraps long lines inside the window and truncates a long title', () => {
    const narrow = createUi({ isTTY: true, columns: 40, rows: 24 }, RICH_ENV);
    const lines = box(narrow, 'A very long title that cannot possibly fit in forty columns', ['word '.repeat(30)]).map(stripAnsi);
    expect(lines.length).toBeGreaterThan(3);
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(39);
    expect(lines[0]).toContain('…');
  });

  it('is plain ASCII with no escape sequences when not rich', () => {
    const lines = box(PLAIN_UI, 'Title', ['body', { text: 'warn', paint: (text) => `<${text}>` }], 'warn');
    expect(lines[0]).toMatch(/^\+- Title -+$/);
    expect(lines.slice(1, -1)).toEqual(['| body', '| <warn>']);
    expect(lines.at(-1)).toMatch(/^\+-+$/);
    expect(lines.join('\n')).not.toContain(ESC);
  });

  it('strip joins items and wraps to the window', () => {
    expect(strip(rich, ['✅ whatsapp 1', '⬜ telegram –'])).toEqual(['✅ whatsapp 1 · ⬜ telegram –']);
    const narrow = createUi({ isTTY: true, columns: 30, rows: 24 }, RICH_ENV);
    const lines = strip(narrow, ['✅ whatsapp 1', '⬜ telegram –', '⬜ zalo –', '⬜ viber –']);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(displayWidth(line)).toBeLessThanOrEqual(26);
  });
});

describe('Spinner', () => {
  function sink() {
    const writes: string[] = [];
    return { writes, stream: { write: (text: string) => writes.push(text) } };
  }

  it('writes nothing at all when the output is not a rich terminal', () => {
    vi.useFakeTimers();
    const { writes, stream } = sink();
    const spinner = new Spinner(stream, PLAIN_UI, 'Connecting...').start();
    vi.advanceTimersByTime(1000);
    spinner.update('Still connecting');
    spinner.stop();
    expect(writes).toEqual([]);
    const noColor = createUi(TTY, { ...RICH_ENV, NO_COLOR: '1' });
    new Spinner(stream, noColor, 'x').start().stop();
    expect(writes).toEqual([]);
  });

  it('animates in place on a rich terminal and erases its line on stop (once)', () => {
    vi.useFakeTimers();
    const { writes, stream } = sink();
    const ui = createUi(TTY, RICH_ENV);
    const spinner = new Spinner(stream, ui, 'Connecting...', 100).start();
    // First frame: a line of its own (ends with a newline); later frames move up one line and redraw it.
    expect(stripAnsi(writes[0] ?? '')).toBe('⠋ Connecting...\n');
    vi.advanceTimersByTime(250);
    expect(writes.length).toBe(3);
    expect(stripAnsi(writes[1] ?? '')).toBe('\r⠙ Connecting...\n'.replace('\r', '\r'));
    spinner.update('Waiting...');
    expect(stripAnsi(writes.at(-1) ?? '')).toContain('Waiting...');
    const before = writes.length;
    spinner.stop();
    expect(writes.at(-1)).toBe(`${ESC}[1A\r${ESC}[J`);
    spinner.stop();
    vi.advanceTimersByTime(1000);
    expect(writes.length).toBe(before + 1);
  });
});
