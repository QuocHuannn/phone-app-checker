import type { App } from '../types.ts';
import type { Job, KnownList } from './data.ts';

export interface LoginParams {
  /** Absent: the user picks one. */
  app?: App;
  /** Absent: the user names one. */
  account?: string;
  /** The user has already agreed to replace this account's session, so that is not asked again. */
  replaceSession?: true;
  /** Where to go once logged in (e.g. back to the check that needed an account); absent: whoever opened the login. */
  then?: Target;
}

/** Every screen of the menu and what it is opened with; `undefined` for nothing. A new screen gets a line here and one in `SCREENS` (menu.ts). */
export interface ScreenParams {
  home: undefined;
  /** `job`: continue that run; `list`: start with this file and with all that was said about it, which for a job can be more than it remembers. */
  check: { job?: Job; list?: KnownList } | undefined;
  login: LoginParams;
  accounts: undefined;
  single: undefined;
  /** `list`: the file with the known answers; absent: the user makes or picks one. */
  trial: { list: KnownList } | undefined;
  privacy: undefined;
  /** `list`: the list to make the result of again; absent: the user picks one. */
  rebuild: { list: KnownList } | undefined;
  history: undefined;
  guide: undefined;
  settings: undefined;
  language: undefined;
}

export type ScreenId = keyof ScreenParams;

/** A screen together with its params. */
export type Target<K extends ScreenId = ScreenId> = { [P in K]: { to: P; params: ScreenParams[P] } }[K];

/** What a screen returns: where the menu goes next. Built with `back`, `quit`, `go` and `replace`. */
export type Nav = { to: 'back' } | { to: 'quit' } | (Target & { replace?: true });

/** To the screen that opened this one; it runs again from its start, with the params it had. The home screen has nothing behind it and just runs again. */
export const back: Nav = { to: 'back' };

/** Say goodbye and end the menu. */
export const quit: Nav = { to: 'quit' };

/** Open a screen on top of this one: `back` from there runs this one again. */
export function go<K extends ScreenId>(to: K, ...[params]: undefined extends ScreenParams[K] ? [params?: ScreenParams[K]] : [params: ScreenParams[K]]): Target {
  return { to, params } as Target;
}

/** Open a screen in place of this one: `back` from there leads to whoever opened this one. */
export const replace = (target: Target): Nav => ({ ...target, replace: true });


