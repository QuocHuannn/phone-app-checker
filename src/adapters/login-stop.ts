import { PromptCancelled } from '../prompt.ts';

/*
 * How the logins obey `AdapterContext.signal`. Every one of them ends with `PromptCancelled`, as if the person had gone
 * back at a question, and saves nothing after that.
 */

/** Call right before credentials are saved: from there on a login is no longer given up. */
export function assertNotStopped(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) throw new PromptCancelled();
}

/** `work`, or `PromptCancelled` as soon as `signal` is aborted. That does not end the work itself: the caller closes what it uses. */
export async function untilStopped<T>(signal: AbortSignal | undefined, work: Promise<T>): Promise<T> {
  if (signal === undefined) return work;
  // Once the login is given up nobody waits for the work any more.
  work.catch(() => {});
  assertNotStopped(signal);
  const { promise, reject } = Promise.withResolvers<never>();
  const onStop = (): void => reject(new PromptCancelled());
  signal.addEventListener('abort', onStop, { once: true });
  try {
    return await Promise.race([work, promise]);
  } finally {
    signal.removeEventListener('abort', onStop);
  }
}
