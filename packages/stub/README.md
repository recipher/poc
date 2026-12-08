# @poc/stub

The e2e stand-in for Auth0 that a suite runs its packages' sign-in against, with no AWS and no Auth0 ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)). It's three things a package needs to sign in, and nothing more:

- **The OIDC provider** (`oidc-provider`), set up to behave like Auth0 for `@poc/auth`'s `auth0-server-js`: Auth0's paths (`/authorize`, `/oauth/token`, `/oidc/logout`, …), one `sid` per Session for every client, the roles claim in every ID token, no consent asked, and a password-less "Sign in as…" form listing its Users. A blocked User (`isBlocked`) is refused with `unauthorized`, as Auth0 refuses one.
- **The records**: DynamoDB's `GetItem`, `PutItem` and `DeleteItem`, by `TableName` then `sid`, in memory for the run, so it holds the sign-out record ([ADR 0005](../../docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)) and the Impersonation record ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)) apart. The packages reach it through `@poc/auth`'s own adapters, at `AWS_ENDPOINT_URL_DYNAMODB`.
- **The Impersonation lookup**: as much of the Management API as `@poc/auth`'s `managementUserLookup` reads, for the `ImpersonationLookup` client (`lookupClient`, unless the suite picks one): its client-credentials token, `users-by-email` and a User's `roles`, over the stub's own Users.

Tests drive it only through the browser and `/__test/*`: `POST /__test/session` with `{ user, requireConsent? }` signs that browser context in as one of its Users and answers with the `sid`. With `requireConsent`, silent sign-ins fail with `consent_required` until that client signs in at the top level.

It isn't on `@poc/frame`'s contract list ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)): an External App vendors it as a dev dependency with the rest of `@poc/*` (`npm run pack:poc`), and a vendored snapshot may drift from the platform's.

## Using it

```ts
import { createStub, serveStub } from "@poc/stub/stub";

const stub = createStub({
  url: "https://localhost:5280", // Auth0's domain, as the `Auth0` link has it
  clients: [{ clientId, clientSecret, redirectUris, postLogoutRedirectUris }],
  users: { alice: { name, email, roles: ["administrator"] } },
});
serveStub(stub, { port: 5280, keyFile, certificateFile });
```

- **The certificate.** It serves https, as Auth0 does. `@poc/stub/certificate`'s `ensureCertificate(dir)` makes a self-signed one for `localhost` in `dir` (git-ignore it) unless one there is good for another day, before the suite's servers start, and they trust it through `NODE_EXTRA_CA_CERTS`. `certificateFiles(dir)` names its files.
- **The packages' links**, at the stub: `Auth0` with the stub's host as `domain`; each package's `<Package>Auth` with its client; `SignOutRecord` and `ImpersonationRecord` with any table names, and `AWS_ENDPOINT_URL_DYNAMODB` at the stub, with `AWS_REGION` and dummy credentials (the stub ignores the signature); and `ImpersonationLookup` with the stub's host and `lookupClient`. Impersonation is on only with `POC_IMPERSONATE` set too.
- **Users** are keyed by id, which is their ID tokens' `sub`.
- **Anything more** the suite fakes goes in `answer(ctx)`, asked for every request after the lookup and before the records, test routes and sign-in form, returning true when it answered. Read a body with `readBody(ctx)`, which reads it once for every handler. `serveStub` returns the https server, to attach more to. The platform's e2e adds Auth0's Management API for Access, EventBridge and Realtime this way (`packages/e2e/stub/server.ts`).
- `createStub` returns the request `listener` too, for a server of the caller's: the tests serve it on a free port.

## Tests

`src/stub.test.ts` serves the stub on https with its own certificate, and drives it as the packages do, through `@poc/auth`'s DynamoDB adapters and `managementUserLookup`, and `fetch`. They don't check the certificate (`NODE_TLS_REJECT_UNAUTHORIZED=0`, which Node warns about).
