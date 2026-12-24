/** An aside that names a command or an option of the command line, and one that ends a sentence with the login to type. */
const ASIDE = / ?\([^()]*--[a-z][^()]*\)/g;
const LOGIN_TO_TYPE = /: login [a-z]+ --account .*/g;

/**
 * A message without the commands it tells the reader to type. The command line prints it whole; in the menu nobody has a
 * place to type them, and what they do is one key away.
 */
export function withoutCommands(text: string): string {
  // Chinese ends a sentence with a full stop of its own.
  return text.replace(ASIDE, '').replace(LOGIN_TO_TYPE, (_, at: number) => (/\p{Script=Han}$/u.test(text.slice(0, at)) ? '。' : '.'));
}
