// One screen of the real menu in a terminal, with fake platforms: everybody has every app, except numbers that end in an
// even digit. argv: `single` or `trial`. Ends with `-> <screen>` when the user leaves for another screen.
import { menuHost } from '../../src/cli.ts';
import { loadConfig } from '../../src/config.ts';
import type { MenuContext } from '../../src/menu/context.ts';
import { hostData } from '../../src/menu/data.ts';
import { singleScreen } from '../../src/menu/single.ts';
import { trialScreen } from '../../src/menu/trial.ts';
import { prepareConsole } from '../../src/raw-mode.ts';
import type { App } from '../../src/types.ts';
import { createUi, resolveTheme, wrap } from '../../src/ui.ts';

prepareConsole();
const host = menuHost(
  { input: process.stdin, output: process.stdout },
  {
    loadAdapter: async (app: App) => ({
      app,
      login: async () => {},
      open: async () => ({
        check: async (batch) => new Map(batch.map(({ e164 }) => [e164, Number(e164.at(-1)) % 2 === 1 ? 'yes' : 'not_found'])),
        close: async () => {},
      }),
    }),
  },
  {},
);
// No program is started by a test: "opening" the file only succeeds.
host.openFile = async () => true;
const ui = createUi(process.stdout, process.env, resolveTheme('auto', process.env));
const menu: MenuContext = {
  host,
  data: hostData(host, () => 'vi'),
  now: Date.now,
  say: (text = '') => void process.stdout.write(`${wrap(text, ui.columns - 1).join('\n')}\n`),
  lang: 'vi',
  ui,
  themeMode: loadConfig(undefined, process.env.PHONE_APP_CHECKER_HOME).theme ?? 'auto',
  themeOverride: false,
};
const nav = await (process.argv[2] === 'single' ? singleScreen(menu) : trialScreen(menu, undefined));
process.stdout.write(`-> ${nav.to}\n`);
process.exit(0);
