/**
 * What a write returns: its record, or the expected failure that stopped it,
 * such as `notFound`. Anything unexpected throws instead.
 */
export type Result<T, Failure extends string> =
  { ok: true; value: T } | { ok: false; failure: Failure };
