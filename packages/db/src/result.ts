/**
 * What a write returns: its record, or the expected failure that stopped it,
 * such as `notFound`. Anything unexpected throws instead. A write with no
 * expected failure, `Result<T, never>`, always holds its record.
 */
export type Result<T, Failure extends string = never> = [Failure] extends [
  never,
]
  ? { ok: true; value: T }
  : { ok: true; value: T } | { ok: false; failure: Failure };
