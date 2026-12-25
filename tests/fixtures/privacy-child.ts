// The personal data screen of the real program in a terminal, without the main menu around it. argv: a language code.
import { parseLang } from '../../src/i18n/index.ts';
import { privacyScreen } from '../../src/menu/privacy.ts';
import { prepareConsole } from '../../src/raw-mode.ts';
import { realMenu } from '../helpers/real-menu.ts';

prepareConsole();
const { stdin: input, stdout: output, env } = process;
const { to } = await privacyScreen(realMenu({ input, output }, env, parseLang(process.argv[2]) ?? 'en'));
console.log(`next: ${to}`);
process.exit(0);
