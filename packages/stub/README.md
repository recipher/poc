# @poc/stub

The e2e stand-in for Auth0 that a suite runs its packages’ sign-in against, with no AWS and no Auth0 ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)). It provides only what a package needs to sign in and an External agent needs to connect:

- **The OIDC provider** (`oidc-provider`), configured to behave like Auth0 for `@poc/auth`’s `auth0-server-js`: Auth0’s paths, one `sid` per Session across every client, no consent prompt, and a password-less “Sign in as…” form. A blocked User (`isBlocked`) is refused with `unauthorized`, matching Auth0.
- **The records**: in-memory DynamoDB `GetItem`, `PutItem` and `DeleteItem`, keeping the sign-out record ([ADR 0005](../../docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)) and the Impersonation record ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)) separate. Packages reach it through `@poc/auth`’s adapters via `AWS_ENDPOINT_URL_DYNAMODB`.
- **External agents** (`externalAgents`): signs an MCP client in for the gateway ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)), matching `qa`’s Claude setup: PKCE with no secret, a 10-minute token with the gateway audience and the User’s email, renewed by a rotating refresh token (no consent prompt, unlike Auth0). Also swaps such a token for the gateway’s own client (`swap`), matching Auth0’s on-behalf-of exchange, refusing tokens it didn’t issue or tokens for a blocked User. Only listed clients may connect, and package clients receive no such token.
- **The Impersonation lookup**: the subset of Auth0’s Management API that `@poc/auth`’s `managementUserLookup` reads, over the stub’s Users.

Tests drive it only through the browser, `signInAt` (`src/browser.ts`), or `/__test/*`: `POST /__test/session` with `{ user, requireConsent? }` signs a browser context in and returns the `sid`. With `requireConsent`, silent sign-ins fail with `consent_required` until that client signs in at the top level.

`@poc/stub` is not on `@poc/frame`’s contract list ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)): an External App vendors it as a dev dependency with the rest of `@poc/*`, and a vendored snapshot may drift from the platform’s.

## Using it

`createStub` and `serveStub` (`src/stub.ts`) take its URL, clients and Users; `packages/e2e/stub/server.ts` is a full example.

- **The certificate.** It serves HTTPS, as Auth0 does. `@poc/stub/certificate`’s `ensureCertificate(dir)` generates a self-signed one for `localhost` (git-ignore `dir`) before servers start, trusted via `NODE_EXTRA_CA_CERTS`.
- **Package links**, pointed at the stub: `Auth0` with the stub’s host as `domain`; each package’s `<Package>Auth`; `SignOutRecord` and `ImpersonationRecord` with any table names plus `AWS_ENDPOINT_URL_DYNAMODB`, `AWS_REGION` and dummy credentials (the stub ignores signatures); and `ImpersonationLookup` with the stub’s host and `lookupClient`. Impersonation is active only with `POC_IMPERSONATE` set too.
- **Extending the stub**: pass `answer(ctx)` to intercept requests before the records, test routes and sign-in form (return `true` when handled), reading bodies with `readBody(ctx)` so multiple handlers can inspect them. Platform e2e adds Auth0’s Management API, EventBridge and Realtime this way.

## Tests

`src/stub.test.ts` drives the stub as packages do, trusting its certificate with `tls.setDefaultCACertificates`.
