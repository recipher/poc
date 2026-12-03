/**
 * The shell's origin, from `PLATFORM_URL`. Undefined when it's unset, in which
 * case the app has no shell to talk to.
 */
export function platformOrigin(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const url = env.PLATFORM_URL;
  return url ? new URL(url).origin : undefined;
}
