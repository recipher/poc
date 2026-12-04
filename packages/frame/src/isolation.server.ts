/**
 * Whether this App runs in Isolation (ADR 0006): `POC_ISOLATED=1`, which its
 * `dev:isolated` script sets. Honoured only on a dev server, so a stray
 * variable on a deployed stage can't turn off the Bridge.
 */
export function isolated(
  env: Record<string, string | undefined> = process.env,
  dev: boolean = import.meta.env.DEV,
): boolean {
  return dev && env.POC_ISOLATED === "1";
}
