// The real program with logins that wait for a phone which never answers: Zalo with a QR code, WhatsApp with a pairing
// code, the others in silence. Telegram takes every api_id but 1111111. argv: the command line of the program.
import { untilStopped } from '../../src/adapters/login-stop.ts';
import { main } from '../../src/cli.ts';
import { translator } from '../../src/i18n/index.ts';
import { QrScreen } from '../../src/qr.ts';
import type { App } from '../../src/types.ts';
import { UserError } from '../../src/user-error.ts';

const code = await main(['node', 'phone-app-checker', ...process.argv.slice(2)], {
  loadAdapter: async (app: App) => ({
    app,
    login: async (ctx) => {
      const say = translator(ctx.lang);
      if (app === 'telegram') {
        if (ctx.options.apiId === 1111111) throw new UserError('telegramErrApiId', []);
        return;
      }
      const screen = new QrScreen({ lang: ctx.lang, write: ctx.log, ...(ctx.signal === undefined ? {} : { waiting: say('spinWaitingLeave') }) });
      if (app === 'zalo') {
        ctx.log(`${say('zaloQrTitle')}\n  ${say('zaloQrSteps')}`);
        screen.show('https://zaloapp.com/qr/synthetic');
      } else if (app === 'whatsapp') {
        ctx.log(`${say('whatsappPairingCode', { code: 'ABCD-1234' })}\n  ${say('whatsappPairingSteps')}`);
      }
      const phone = setInterval(() => {}, 60_000);
      try {
        await untilStopped(ctx.signal, new Promise(() => {}));
      } finally {
        clearInterval(phone);
        screen.clear();
      }
    },
    open: async () => {
      throw new Error('not opened');
    },
  }),
});
process.exit(code);
