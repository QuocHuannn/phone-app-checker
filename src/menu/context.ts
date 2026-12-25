import type { Config } from '../config.ts';
import { translate, type Lang, type MessageArgs, type MessageKey } from '../i18n/index.ts';
import type { RunOutcome } from '../outcome.ts';
import type { SingleAnswer } from '../single-check.ts';
import type { TrialRun } from '../trial.ts';
import type { PromptIo } from '../prompt.ts';
import { openRecentFiles, type RecentFiles } from '../recent.ts';
import { redactPhones, terminalSafe } from '../types.ts';
import type { ThemeMode, Ui } from '../ui.ts';
import { UserError, userMessage } from '../user-error.ts';
import type { DataSource, HostData } from './data.ts';
import type { Nav, ScreenId, ScreenParams } from './nav.ts';

/** Longest user-supplied text (code points) echoed back to the terminal. */
const SHOWN_MAX = 512;

/** Outcome of one CLI command run from the menu; `error` is already terminal-safe. */
export interface CommandResult {
  code: number;
  error?: string;
  /** Which message `error` is, where a screen has to do more about it than show it. */
  errorKey?: MessageKey;
  /** Set when the command wrote a report: where, how many lookups still lack a fresh answer, and why. */
  report?: { path: string; inconclusive: number; notes?: string[] };
  /** Set when a check or a rebuild finished: the same facts as numbers and codes, for a screen that words them itself. */
  outcome?: RunOutcome;
  /** Set when a trial finished, and when a single number was checked. */
  trial?: TrialRun;
  answers?: SingleAnswer[];
}

/** What the menu gives to a login beside its command line. */
export interface LoginRun {
  /**
   * Aborted when the person leaves the login while it waits; Ctrl+C that arrives as a signal aborts it too. Absent when
   * nobody is at a terminal: Ctrl+C then ends the program.
   */
  stop?: AbortController;
  /** Settings of the app that are tried with this login and are not saved yet; they go before those of the config file. */
  options?: Record<string, unknown>;
  /** Called whenever the login shows something: from then on the app may have linked this computer. */
  onShown?: () => void;
}

/** Everything the menu needs from the CLI; tests pass fakes, `cli.ts` passes the real thing. */
export interface MenuHost extends DataSource {
  io: PromptIo;
  version: string;
  /** The user's home directory (for `~`). */
  homeDir: string;
  env: NodeJS.ProcessEnv;
  /** Save the Telegram api_id / api_hash in the config file (atomic, mode 600, other settings kept); throws on failure. */
  saveTelegramCredentials: (apiId: number, apiHash: string) => void;
  /** Run `phone-app-checker <args...>` in the language `lang`, with `piped` as its only line of standard input; never throws. */
  run: (args: string[], lang: Lang, piped?: string, login?: LoginRun) => Promise<CommandResult>;
  /** Language given with `--lang` (beats the environment and the saved choice). */
  langFlag?: string;
  /** Theme given with `--theme` (beats the config's `theme` for this session and the commands the menu runs). */
  themeFlag?: ThemeMode;
  /** The saved language code, if any (never throws). Absent when nothing can be saved. */
  readLanguage?: () => string | undefined;
  /** Save the language choice; throws on failure (the menu then keeps the choice for this session only). */
  saveLanguage?: (lang: Lang) => void;
  /** Save the theme choice in the config file; throws on failure. Absent without an app home: the choice is session-only. */
  saveTheme?: (theme: ThemeMode) => void;
  /** Open an address in the default browser (macOS `open`); resolves false when it could not. Absent: the menu never offers it. */
  openUrl?: (url: string) => Promise<boolean>;
  /** Open a table in the program the user has for it; resolves false when it could not. Absent on a platform without a way: offer nothing. */
  openFile?: (path: string) => Promise<boolean>;
  /** Show a file in its folder; resolves false when it could not. Absent like `openFile`: the menu prints the path instead. */
  revealPath?: (path: string) => Promise<boolean>;
  /** Answers that stand in for those of `hostData` (tests); the menu works out the others itself. */
  data?: Partial<HostData>;
}

export interface MenuContext {
  host: MenuHost;
  /** What the menu knows about accounts, plans and earlier runs: typed facts, so no screen has to read printed text. */
  data: HostData;
  now: () => number;
  say: (text?: string) => void;
  /** Language the menu is shown in; the user can change it with `L`. */
  lang: Lang;
  /** The last phone list used in this session (the default for "rebuild the report"). */
  lastCsv?: string;
  /** Colours, icons and window size of the menu's output; plain (no ANSI) unless the output is a real terminal. */
  ui: Ui;
  /** The theme preference the menu draws with (`--theme`, then the config, then `auto`). */
  themeMode: ThemeMode;
  /** Set when the theme came from `--theme` or a Settings toggle: the commands the menu runs get `--theme` too, saved or not. */
  themeOverride: boolean;
  /** The api_id and api_hash that were typed and that Telegram has not accepted yet: only then are they saved. */
  telegramCodes?: { apiId: number; apiHash: string };
  /** Recent-file store, opened lazily per data directory (one open per config). */
  recents?: { dir: string; files: RecentFiles | null };
}

/** One screen: it talks to the user, then returns where to go next. It never calls another screen. */
export type Screen<K extends ScreenId> = (menu: MenuContext, params: ScreenParams[K]) => Promise<Nav>;

/** Message `key` in the menu's current language. */
export function t<K extends MessageKey>(menu: MenuContext, key: K, ...args: MessageArgs<K>): string {
  return translate(menu.lang, key, ...args);
}

/** Text from a file, a path or the keyboard, bounded and without control characters. */
export const shown = (text: string): string => terminalSafe(text, SHOWN_MAX);

/** Why something failed, in the menu's language, safe to print. */
export function errorText(menu: MenuContext, error: unknown): string {
  return redactPhones(shown(userMessage(error, menu.lang)));
}

/** The recent-file store for this config's data directory; `null` when the directory cannot be used. */
export function recentsFor(menu: MenuContext, cfg: Config): RecentFiles | null {
  if (menu.recents?.dir !== cfg.dataDir) menu.recents = { dir: cfg.dataDir, files: openRecentFiles(cfg.dataDir) };
  return menu.recents.files;
}

/** Run a command for a menu action; when the theme was forced (--theme or a Settings toggle) the command sees it too. */
export function runCommand(menu: MenuContext, args: string[], piped?: string, login?: LoginRun): Promise<CommandResult> {
  // `--theme` is a program option: it goes before the subcommand — after the `--` terminator it would be an extra positional.
  return menu.host.run(menu.themeOverride ? ['--theme', menu.themeMode, ...args] : args, menu.lang, piped, login);
}

/** Say what went wrong, if anything. Code 130 is Ctrl+C: the user asked for it, so it is not a failure. */
export function reportCommandResult(menu: MenuContext, result: CommandResult): void {
  if (result.error !== undefined) menu.say(t(menu, 'commandError', { error: result.error }));
  if (result.code !== 0 && result.code !== 130) menu.say(t(menu, 'commandFailed', { code: result.code }));
}

/** Load the config for an action; on failure show why and return undefined. */
export function configOrReport(menu: MenuContext): Config | undefined {
  try {
    return menu.host.loadConfig();
  } catch (error) {
    // The folder of the program or an installation that is running can be in the way too: changing the config file would not help.
    if (error instanceof UserError && !error.key.startsWith('errCfg')) {
      menu.say(t(menu, 'commandError', { error: errorText(menu, error) }));
      return undefined;
    }
    menu.say(t(menu, 'configUnreadable', { reason: errorText(menu, error) }));
    menu.say(t(menu, 'configFixHint', { file: shown(menu.host.configFile()) }));
    return undefined;
  }
}
