/**
 * Whether `request` comes from a page on `publicUrl`'s origin, so a
 * cross-site form or fetch carrying a signed-in User's cookies can't act
 * for them. `publicUrl` is the package's own: `APP_URL` for an App, framed
 * or not, and `SHELL_URL` for the Shell. It's never the request's URL, which
 * behind CloudFront isn't the public one. `@poc/auth` checks every request
 * with a Session that isn't a read (`requireSignIn`), and the POSTs
 * `/auth/*` handles; an endpoint outside that step calls this itself
 * (CODING_STANDARDS "Behaviour"). It reads `Origin`, which browsers send on
 * a POST or DELETE. A missing `Origin`, or no `publicUrl`, is refused.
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
