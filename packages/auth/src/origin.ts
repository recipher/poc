/**
 * Whether `request` comes from a page on `publicUrl`'s origin, so a
 * cross-site form or fetch carrying a signed-in User's cookies can't act
 * for them: the check every cookie-authenticated endpoint that isn't a GET
 * makes (CODING_STANDARDS "Behaviour"). It reads `Origin`, which browsers
 * send on a POST or DELETE, against the public URL (such as the Shell's
 * `SHELL_URL`) rather than the request's, which behind CloudFront isn't the
 * public one. A missing `Origin`, or no `publicUrl`, is refused.
 */
export function fromOrigin(
  request: Request,
  publicUrl: string | undefined,
): boolean {
  const origin = request.headers.get("Origin");
  return (
    origin !== null &&
    publicUrl !== undefined &&
    origin === new URL(publicUrl).origin
  );
}
