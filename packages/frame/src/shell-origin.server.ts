/**
 * The shell's origin, from `SHELL_URL`. Undefined when it's unset, in which
 * case the app has no shell to talk to.
 */
export function shellOrigin(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const url = env.SHELL_URL;
  return url ? new URL(url).origin : undefined;
}
