import { AccountBanned, LookupFailed, LookupStopped, RateLimited, type CheckStatus, type PhoneNumber } from '../types.ts';

interface OneByOne {
  /** The numbers the app can be asked about; without it, all. */
  valid?: RegExp;
  /** One request about one number. */
  ask: (e164: string, answers: Map<string, CheckStatus>) => Promise<CheckStatus>;
  /** Resolves when the next request may leave. When it fails, the number was not asked. */
  turn?: () => Promise<void>;
  /** What an error means: RateLimited or AccountBanned with the answers so far, or any other error in the person's words. */
  explain?: (error: unknown, e164: string, answers: Map<string, CheckStatus>) => unknown;
  /** Aborted when the person stops the run: no further number is asked. The request that is out is still waited for. */
  stop?: AbortSignal | undefined;
}

/**
 * Check a batch with one request per number, one after another. The first error ends it, and carries the answers so
 * far and the numbers that were not asked: only the one that failed counts as tried. A number that is not
 * `valid` is never asked; it is missing from the answers, which makes it `unknown`.
 */
export async function askOneByOne(numbers: PhoneNumber[], { valid, ask, turn, explain, stop }: OneByOne): Promise<Map<string, CheckStatus>> {
  const answers = new Map<string, CheckStatus>();
  const unasked = new Set(numbers.map((n) => n.e164));
  for (const e164 of unasked) {
    if (valid?.test(e164) === false) continue;
    try {
      await turn?.();
      stop?.throwIfAborted();
      unasked.delete(e164);
      answers.set(e164, await ask(e164, answers));
    } catch (error) {
      if (stop?.aborted === true && unasked.has(e164)) {
        const stopped = new LookupStopped(answers);
        stopped.unasked = [...unasked];
        throw stopped;
      }
      const reason = explain === undefined ? error : explain(error, e164, answers);
      const failure =
        reason instanceof RateLimited || reason instanceof AccountBanned
          ? reason
          : new LookupFailed(reason instanceof Error ? reason.message : String(reason), answers, { cause: reason });
      failure.unasked = [...unasked];
      throw failure;
    }
  }
  return answers;
}
