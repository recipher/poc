/**
 * What an App's server reads Isolation and the Shell's URL from: its
 * environment variables, and whether it's a dev server. Unit tests stand in
 * for both.
 */
export interface Runtime {
  env: Record<string, string | undefined>;
  dev: boolean;
}

/**
 * This server's {@link Runtime}. Outside Vite, as in a Lambda bundled
 * without it (Holidays' Sync, a sweep), there's no `import.meta.env`, so
 * it's no dev server.
 */
export function currentRuntime(): Runtime {
  return { env: process.env, dev: import.meta.env?.DEV === true };
}

/**
 * Whether this App runs in Isolation (ADR 0006): `POC_ISOLATED=1`, which its
 * `dev:isolated` script sets. Honoured only on a dev server, so a stray
 * variable on a deployed stage can't turn off the Bridge.
 */
export function isolated({ env, dev }: Runtime = currentRuntime()): boolean {
  return dev && env.POC_ISOLATED === "1";
}
