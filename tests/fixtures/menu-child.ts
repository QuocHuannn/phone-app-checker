// The real program with fake platforms, for tests that drive it in a terminal. Everybody has every app, except numbers
// that end in an even digit. argv: the command line of the program. LOOKUP_MS: how long a lookup takes.
import { main } from '../../src/cli.ts';
import type { App } from '../../src/types.ts';

const lookup = Number(process.env.LOOKUP_MS ?? 0);

const code = await main(['node', 'phone-app-checker', ...process.argv.slice(2)], {
  loadAdapter: async (app: App) => ({
    app,
    login: async () => {},
    open: async () => ({
      check: async (batch) => {
        if (lookup > 0) await new Promise((resolve) => setTimeout(resolve, lookup));
        return new Map(batch.map(({ e164 }) => [e164, Number(e164.at(-1)) % 2 === 1 ? 'yes' : 'not_found']));
      },
      close: async () => {},
    }),
  }),
});
process.exit(code);
