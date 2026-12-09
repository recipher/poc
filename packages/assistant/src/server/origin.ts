/**
 * Whether `request` comes from a page on the Shell's own origin, as the
 * panel's requests do, so a cross-site form carrying a signed-in User's
 * cookies can't act for them. It reads `Origin`, which browsers send on a
 * POST, against the Shell's public URL (`SHELL_URL`) rather than the
 * request's, which behind CloudFront isn't the public one. A missing
 * `Origin`, or no `SHELL_URL`, is refused. As the Shell's Page views
 * endpoint checks it.
 */
export function fromShell(
  request: Request,
  shellUrl: string | undefined,
): boolean {
  const origin = request.headers.get("Origin");
  return (
    origin !== null &&
    shellUrl !== undefined &&
    origin === new URL(shellUrl).origin
  );
}
