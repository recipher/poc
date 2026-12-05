# @poc/auth

Sign-in for each package as its own Auth0 client ([ADR 0004](../../docs/adr/0004-each-package-signs-in-as-its-own-auth0-client.md)), and sign-out recorded by `sid` ([ADR 0005](../../docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)), on `@auth0/auth0-server-js`.

The framework-neutral core is under `core/` ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Packages import the adapters: `react-router.server` and `react-router`, or `next.server` for Access.

## Wiring a package

- `app/lib/auth.server.ts` calls `appAuth(name, { isolated: isolated(), ...links })`, or `shellAuth({ appUrls, ...links })` in the Shell. It reads each link as `"X" in Resource`: without every link, every page says sign-in isn't configured. `@poc/auth` doesn't read the Isolation switch itself; the package passes it.
- The middleware goes after `@poc/frame`'s `isolationMiddleware` and before `frameMiddleware` (see [its README](../frame/README.md)).
- An App that reads data per User follows it with `withUser((user, context) => …)`, which hands the middleware's User on for every request but `/auth/*`, which has none.
- The `auth/*` splat route is `export const loader = auth.route.loader;`, and the same for `action`. React Router can't strip a destructured export.
- Each root component calls `useRevalidateOnVisible()`.
- In an App, the root renders the User's name in a `hidden` `data-testid="user"` element for e2e: in Shell mode Apps have no visible User UI.

## Roles decide capabilities

`createAuth`'s `role` is `shell`, `app` or `isolated-app`. `core/role`'s `capabilities(role)` is the one place that says what each does: whether it signs in silently and for whom, whether it signs out, and as which client and back to where. The rest of the package asks the client's `can`, never `role.kind`.

## Things the code won't tell you

- **A framed callback needs `SameSite=None` copies of its cookies.** In dev, Auth0's redirect into the frame is cross-site, and Firefox withholds `SameSite=Lax` cookies for the rest of that redirect chain. So the transaction and loop-guard cookies each have a `<cookie>_framed` copy, read when the original is missing. WebKit drops a `Secure` cookie over http, so neither copy works alone.
- **A successful framed silent sign-in continues from a page, not a redirect** (`continuePage`). A redirect would reach the page without the new Session's `SameSite=Lax` cookie, and sign in silently again for ever.
- **The middleware answers 503 if it can't read the sign-out record**, rather than trust a cookie it can't check.
- **A Session without a `sid` is refused.** The callback won't set one, and `/auth/logout` answers 500 rather than leave for Auth0 having recorded nothing.
- **A callback whose new `sid` is already recorded** is an abandoned sign-out: it sets no cookie and finishes the sign-out instead.
- **Roles reach a package at its next sign-in.** The Session cookie keeps the roles claim, so granting or removing a role doesn't change a live Session.
- **The Next adapter hands the User on in the `x-poc-user` request header**, as percent-encoded JSON, since headers take only Latin-1.
- **Lifetimes are repeated** in `core/lifetimes` and `infra/lifetimes.ts`; change both together. So is the roles claim's name, in `core/user`, `infra/auth.ts` and the e2e stub's `config.ts`.
