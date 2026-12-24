import { menuHost, type CliDeps } from '../../src/cli.ts';
import type { Lang } from '../../src/i18n/index.ts';
import type { MenuContext, MenuHost } from '../../src/menu/context.ts';
import { hostData } from '../../src/menu/data.ts';
import { createUi, resolveTheme, wrap, type UiStream } from '../../src/ui.ts';

/** The menu as `runMenu` makes it, over the app home that `env` names, to open one screen without the main menu around it. */
export function realMenu(io: MenuHost['io'], env: NodeJS.ProcessEnv, lang: Lang, change: Partial<MenuHost> = {}, deps: CliDeps = {}): MenuContext {
  const host: MenuHost = { ...menuHost(io, { env, ...(env.HOME === undefined ? {} : { lifecycleDir: `${env.HOME}/lifecycle` }), ...deps }, {}), ...change };
  const menu: MenuContext = {
    host,
    data: { ...hostData(host, () => menu.lang), ...host.data },
    now: Date.now,
    say: (text = '') => void io.output.write(`${wrap(text, menu.ui.columns - 1).join('\n')}\n`),
    lang,
    ui: createUi(io.output as UiStream, env, resolveTheme('auto', env)),
    themeMode: 'auto',
    themeOverride: false,
  };
  return menu;
}
