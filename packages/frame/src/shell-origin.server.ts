export function shellOrigin(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const url = env.SHELL_URL;
  return url ? new URL(url).origin : undefined;
}
