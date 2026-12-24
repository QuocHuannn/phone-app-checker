import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { createProgram } from '../src/cli.ts';
import { translate, type Lang } from '../src/i18n/index.ts';
import { homePanel } from '../src/menu/home.ts';
import { PLAIN_UI } from '../src/ui.ts';

/* What the documentation promises exists: files and anchors behind its links, commands and options, and the keys of the menu. */

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const FILES = [...readdirSync(ROOT).filter((name) => name.endsWith('.md') && name !== 'THIRD_PARTY_LICENSES.md'), ...readdirSync(join(ROOT, 'docs')).filter((name) => name.endsWith('.md')).map((name) => join('docs', name))];
/** Older releases had other commands and keys, and their entries stay as they were. */
const text = (file: string): string => {
  const whole = readFileSync(join(ROOT, file), 'utf8');
  return file === 'CHANGELOG.md' ? whole.slice(0, whole.indexOf('\n## [0.3.0]')) : whole;
};
const withoutFences = (markdown: string): string => markdown.replace(/^[ >]*```[\s\S]*?^[ >]*```/gm, '');

/** The anchors of a page, made from its headings as GitHub does. */
function anchorsOf(path: string): Record<string, true> {
  const anchors: Record<string, true> = {};
  for (const [, heading = ''] of withoutFences(readFileSync(path, 'utf8')).matchAll(/^#{1,6} +(.+)$/gm)) {
    const name = heading.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\-_ ]/gu, '').trim().replace(/ /g, '-');
    let unique = name;
    for (let n = 1; unique in anchors; n += 1) unique = `${name}-${n}`;
    anchors[unique] = true;
  }
  return anchors;
}

describe('links in the documentation', () => {
  it.each(FILES)('%s: every relative link leads somewhere', (file) => {
    const broken = [...withoutFences(readFileSync(join(ROOT, file), 'utf8')).matchAll(/\]\(([^)\s]+)\)|(?:href|src(?:set)?)="([^"]+)"/g)]
      .map(([, link, attribute]) => link ?? attribute ?? '')
      .filter((link) => !/^[a-z]+:/.test(link))
      .filter((link) => {
        const [path = '', anchor] = link.split('#');
        const target = path === '' ? join(ROOT, file) : join(ROOT, dirname(file), path);
        if (!existsSync(target)) return true;
        return anchor !== undefined && statSync(target).isFile() && !(decodeURIComponent(anchor) in anchorsOf(target));
      });
    expect(broken).toEqual([]);
  });

  it.each(['docs/adding-an-adapter.md', 'docs/architecture.md'])('%s: every source file it names exists', (file) => {
    const named = [...text(file).matchAll(/`((?:src|tests|scripts|release|docs)\/[\w./-]+\.(?:ts|sh|md))`/g)].map(([, path = '']) => path);
    expect(named.length).toBeGreaterThan(5);
    expect(named.filter((path) => !existsSync(join(ROOT, path)))).toEqual([]);
  });
});

describe('commands in the documentation', () => {
  const program = createProgram();
  const commands: Record<string, Command> = Object.fromEntries(program.commands.map((command) => [command.name(), command]));
  const optionsOf = (command: Command): string[] => command.options.flatMap(({ long, short }) => [long, short].filter((name) => name != null));
  const always = [...optionsOf(program), '--help', '-h', '--lang'];

  /** Every command line in a text, with the command and the options it uses. */
  function commandLines(markdown: string): { line: string; name: string; options: string[] }[] {
    const lines = markdown.replace(/\\\n/g, ' ').split('\n').flatMap((line) => [...line.matchAll(/(?:npm run (?:--silent )?cli --|(?<![\w/.-])phone-app-checker|bin\/phone-app-checker\.js) ([^`|\n]*)/g)].map(([, rest = '']) => rest));
    return lines.flatMap((line) => {
      const words = (line.split(/ #| >|;|&&/)[0] ?? '').replace(/^(?:--(?:lang|config|theme) \S+|--plain)\s*/, '').trim().split(/\s+/);
      const name = words.find((word) => !word.startsWith('-')) ?? '';
      return /^[a-z][a-z-]+$/.test(name) && (name in commands || words.some((word) => word.startsWith('--')))
        ? [{ line, name, options: words.map((word) => word.replace(/=.*|[^\w-]+$/g, '')).filter((word) => /^--?[a-z]/.test(word)) }]
        : [];
    });
  }

  it.each(FILES)('%s: the commands take these options', (file) => {
    const wrong = commandLines(text(file)).filter(({ name, options }) => {
      const command = commands[name];
      return command === undefined || options.some((option) => ![...always, ...optionsOf(command)].includes(option));
    });
    expect(wrong).toEqual([]);
  });

  it('the README lists every command with exactly its options', () => {
    const [, block = ''] = /## CLI reference\s+```text\n([\s\S]*?)```/.exec(text('README.md')) ?? [];
    const listed = block.split(/\n(?= {2}[a-z])/).slice(1).map((entry) => {
      const usage = entry.split(/\n {6}[A-Z-]/)[0] ?? '';
      return [usage.trim().split(' ')[0] ?? '', [...usage.matchAll(/--[a-z-]+/g)].map(([option]) => option).sort()];
    });
    const real = program.commands.map((command) => [command.name(), command.options.filter(({ hidden }) => !hidden).map(({ long }) => long).sort()]);
    const byName = (a: unknown[], b: unknown[]): number => String(a[0]).localeCompare(String(b[0]));
    expect(listed.sort(byName)).toEqual(real.filter(([name]) => name !== 'data-dir').sort(byName));
  });

  it.each(['README.md', 'docs/reference.md', 'docs/install-macos.md', 'docs/install-macos.vi.md', 'docs/responsible-use.md'])('%s: every option it names in passing exists', (file) => {
    const known = [...always, ...program.commands.flatMap(optionsOf)];
    // Options of the other programs that these pages name.
    const foreign = ['--purge-data', '--omit', '--noEmit', '--yes', '--silent', '--save-exact', '--master-disable'];
    const named = [...text(file).matchAll(/`[^`\n]*`/g)].flatMap(([code]) => [...code.matchAll(/(?<![\w-])--[a-z][a-z-]*/g)].map(([option]) => option));
    expect(named.filter((option) => !known.includes(option) && !foreign.includes(option))).toEqual([]);
  });
});

describe('the menu in the documentation', () => {
  const job = { file: 'same', left: 30, input: { path: '/customers.xlsx' } } as Parameters<typeof homePanel>[0]['job'];
  /** Key and label of each line of the main menu, as the menu draws them. */
  function menuLines(lang: Lang): string[] {
    const { actions = [] } = homePanel({ version: '', lang, now: 0, accounts: [], job }, PLAIN_UI);
    return actions.map(({ key, label }) => `${key ?? ''} ${typeof label === 'string' ? label : ''}`);
  }

  it.each([['README.md', 'en'], ['docs/install-macos.md', 'en'], ['docs/install-macos.vi.md', 'vi']] as const)('%s shows the main menu as it is', (file, lang) => {
    const real = menuLines(lang);
    expect(real.length).toBeGreaterThan(9);
    const [, shown = ''] = /╰─+\n((?:[❯ ] [C1-7HL0] .+\n){8,})/.exec(text(file)) ?? [];
    expect(shown.trimEnd().split('\n').map((line) => line.slice(2))).toEqual(real);
  });

  it('the tables of keys name every key of the main menu', () => {
    const keys = menuLines('en').map((line) => line[0]).sort();
    for (const file of ['docs/reference.md', 'docs/install-macos.md', 'docs/install-macos.vi.md']) {
      const table = /^\| (?:Key|Phím) \|.*\n\|.*\n((?:\|.*\n)+)/m.exec(text(file))?.[1] ?? '';
      expect(table.split('\n').flatMap((row) => (row.split('|')[1] ?? '').match(/[C1-7HL0]/g) ?? []).sort(), file).toEqual(keys);
    }
  });

  it('the names of screens and choices that the guides quote are those of the menu', () => {
    const quoted: [string, Lang, Parameters<typeof translate>[1][]][] = [
      ['docs/install-macos.md', 'en', ['settingsApps', 'settingsTheme', 'planPickColumn']],
      ['docs/install-macos.vi.md', 'vi', ['settingsApps', 'settingsTheme', 'planPickColumn']],
      ['docs/threema-setup.md', 'en', ['settingsApps']],
      ['docs/matrix-setup.md', 'en', ['settingsApps']],
    ];
    const say = translate as (lang: Lang, key: Parameters<typeof translate>[1]) => string;
    for (const [file, lang, keys] of quoted) for (const key of keys) expect(text(file), file).toContain(`*${say(lang, key)}*`);
  });
});
