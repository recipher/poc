# An External App runs its e2e in Isolation, against a vendored `@poc/stub`

An **External App** should have a few end-to-end tests of its own, but `packages/e2e` can't reach into `external/` across its lockfile ([0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). An External App running in Isolation ([0006](./0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)) still signs itself in, so its e2e needs a stand-in for Auth0, the sign-out record and the Impersonation lookup. That stand-in lives in the platform's stub, mixed in with Events, Nudges, Management and Novu. So those three pieces move into a packable package, `@poc/stub`. The platform's e2e builds its stub on top of it, and an External App vendors it as a dev dependency and runs a small Playwright suite of its own, in Isolation, with `npm run e2e` from its directory. Like `@poc/db`, `@poc/stub` isn't contract ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)) and may drift in a vendored snapshot.

## Considered Options

- **No e2e for External Apps**: their checks would stop at Vitest, and nothing would test sign-in, Administrator-only access or a page end to end.
- **Each External App copies the Auth0 stub**: about 200 lines each, drifting from the platform's and from each other's.
- **Skipping sign-in by minting a session cookie**: cheap, but it leaves sign-in, roles and sign-out untested in exactly the place an External App depends on the platform.
- **Framed (Shell-mode) e2e**: it would need the platform's stack and the External App's up together. Out of scope for now. Framing stays a check by hand and on `qa`.

## Consequences

- When the platform changes how sign-in works, it changes `@poc/stub` too, and External Apps pick that up when they re-vendor.
- An External App's e2e covers only what Isolation can do: it hears no Events and sends no Notifications, so a Notification an External App causes is tested from the platform's e2e, by putting a hand-made Event on the stub.
