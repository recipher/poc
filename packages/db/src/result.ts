export type Result<T, Failure extends string = never> = [Failure] extends [
  never,
]
  ? { ok: true; value: T }
  : { ok: true; value: T } | { ok: false; failure: Failure };
