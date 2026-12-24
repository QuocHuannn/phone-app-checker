import { CATALOGS } from '../../src/i18n/index.ts';
import { stripAnsi } from '../../src/ui.ts';

/**
 * English words that stand in a Vietnamese text without making it English: names, keys, settings, words the menu uses
 * untranslated, and Vietnamese syllables that are written without an accent.
 */
const SHARED = new Set(
  [
    'an ban bang bao bay be can cap cao cho co con cong cu cua da dang danh dau day do dung em gian giao gom ha hai hay ho hon khi khu ma mang may me mi moi nam nay ngay nhau nho no ra ran run sai sang sau se so ta tai tam tay ten thay theo thi thu tin to toi ton trang trong tu tui vi xa xem xong',
    'a b c d e g h i k l m n o p q s t u v x y id ms kr jp hk tw th vn us gb sg',
    'adb android api app apple apps box ctrl cmd csv desktop discord doctor dropbox drive email enter esc excel file finder gateway google homeserver https icloud id internet key link login mac mail matrix menu numbers onedrive openid other passkey phone pin platform python server sheet sim sms space status tab telegram terminal text threema trial usb viber web whatsapp wifi windows workbook zalo zip line',
    'true false auto dark light',
  ].flatMap((line) => line.split(' ')),
);

/** Words of errors that no English text of the menu happens to use. */
const ERROR_WORDS = ['abandoned', 'aborted', 'adapter', 'config', 'corrupt', 'cooldown', 'denied', 'directory', 'exceeded', 'expected', 'failed', 'fetch', 'invalid', 'json', 'lock', 'locked', 'malformed', 'missing', 'null', 'operation', 'permitted', 'permission', 'read', 'refused', 'such', 'undefined', 'unexpected', 'unknown', 'usable', 'waiting'];

/** What a message of a catalog says when nothing is filled in. */
export function catalogTexts(lang: 'en' | 'vi'): string[] {
  // A number keeps plural forms working; it is no word.
  const nothing = new Proxy({}, { get: () => 7 });
  return Object.values(CATALOGS[lang]).map((message) => (typeof message === 'string' ? message : (message as (params: object) => string)(nothing)));
}

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{M}]+/u);

let english: ReadonlySet<string> | undefined;
const isEnglish = (word: string): boolean => {
  english ??= new Set([...ERROR_WORDS, ...catalogTexts('en').flatMap(wordsOf)].filter((entry) => /^[a-z]+$/.test(entry) && !SHARED.has(entry)));
  return english.has(word);
};

/** What is not prose: paths, addresses, options, dotted or snake_case names, codes such as `EACCES`, and commands of the program. */
const NOT_PROSE = [/phone-app-checker(?: [a-z][\w-]*)?/g, /\S*[/\\]\S*/g, /--?[a-z][\w-]*(?:=\S+)?/g, /[\w-]+(?:[._][\w-]+)+/g, /\b[A-Z][A-Z0-9_]{2,}\b/g];

/**
 * The parts of `screen` that read as an English sentence: words side by side of which two or more are English. A single
 * English word is none, because names and settings are full of them. `own`: text of the user that may stand there (names of files and columns).
 */
export function englishIn(screen: string, own: readonly string[] = []): string[] {
  let text = stripAnsi(screen);
  for (const part of [...own].sort((a, b) => b.length - a.length)) text = text.replaceAll(part, ' 0 ');
  for (const pattern of NOT_PROSE) text = text.replace(pattern, ' 0 ');
  const found: string[] = [];
  // A run ends at a word with an accent, at whatever was taken out above, and at the frame or the gap between two columns.
  for (const run of text.split(/[\p{L}\p{M}'’]*[^\x00-\x7f][\p{L}\p{M}'’]*|\d+| {3,}|\n\s*\n/u)) {
    const words = wordsOf(run).filter((word) => word !== '');
    if (words.filter(isEnglish).length >= 2) found.push(run.replace(/\s+/g, ' ').trim());
  }
  return found;
}
