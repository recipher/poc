/**
 * Waiting on work, or on a signal, whichever comes first: the one place the
 * Assistant's server listens for an abort while it waits, and stops
 * listening after.
 */

/**
 * What `work` comes to, or what `onAbort` gives once `signal` aborts,
 * whichever is first: at once, where it has aborted already. The wait ends
 * there, but `work` already started runs on by itself; its rejection after
 * the abort is ignored.
 */
export function orAborted<T, U>(
  work: Promise<T>,
  signal: AbortSignal,
  onAbort: () => U,
): Promise<T | U> {
  let listener = () => {};
  const aborted = new Promise<U>((resolve) => {
    listener = () => resolve(onAbort());
    if (signal.aborted) listener();
    else signal.addEventListener("abort", listener, { once: true });
  });
  return Promise.race([work, aborted]).finally(() =>
    signal.removeEventListener("abort", listener),
  );
}

/** Why a {@link deadline}'s signal aborted when its time ran out. */
const timedOut = Symbol("timed out");

/**
 * A signal that aborts after `ms`, or as soon as `signal` does, if it's
 * given. `timedOut` says which it was; `clear` stops the timer and the
 * listening, once the wait is over.
 */
export function deadline(
  ms: number,
  signal?: AbortSignal,
): { signal: AbortSignal; timedOut: () => boolean; clear: () => void } {
  const waiting = new AbortController();
  const timer = setTimeout(() => waiting.abort(timedOut), ms);
  const ended = () => waiting.abort(signal?.reason);
  if (signal?.aborted) ended();
  else signal?.addEventListener("abort", ended, { once: true });
  return {
    signal: waiting.signal,
    timedOut: () => waiting.signal.reason === timedOut,
    clear() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", ended);
    },
  };
}

/**
 * `events`, until `signal` aborts: then it stops waiting for the next and
 * returns, even if the source is slow to honour the abort itself.
 */
export async function* untilAborted<T>(
  events: AsyncIterable<T>,
  signal: AbortSignal,
): AsyncGenerator<T> {
  const iterator = events[Symbol.asyncIterator]();
  try {
    for (;;) {
      const next = await orAborted(iterator.next(), signal, () => undefined);
      if (next === undefined || next.done === true) return;
      yield next.value;
    }
  } finally {
    // Not awaited: a source stuck mid-call would hold the caller up.
    void iterator.return?.()?.catch(() => {});
  }
}
