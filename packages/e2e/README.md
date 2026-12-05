# @poc/e2e

The Playwright suite for framing and sign-in across the Shell and Apps. It has no `test` script, so `npm test` skips it.

```sh
npx playwright install chromium firefox webkit   # first time
npm run e2e
```

It starts its own servers (`playwright.config.ts`, with ports and URLs in `stub/config.ts`), three of them in Isolation, and reuses only its own if they're already up, so it runs alongside `npm run dev`. It needs no AWS and no Auth0: a stub stands in for Auth0, DynamoDB's sign-out record and Auth0's Management API, at `https://localhost:5280` with a self-signed certificate the servers trust through `NODE_EXTRA_CA_CERTS`.

## Databases

It needs Docker. `global-setup.ts` brings up the local Postgres container (`npm run db:up`'s), then drops each App's own e2e database (`worker_e2e`, `account_e2e`, `home_e2e`) `WITH (FORCE)`, and creates, migrates and seeds it again, on every run, so each run starts from the seed and never touches dev data. Playwright starts the servers before the globalSetup runs; a reused server's connections are closed by the drop, and it reconnects on the next page.

Each App server gets an `SST_RESOURCE_<App>Database` link to its e2e database as `<app>_app` (`stub/databases.ts`), built by infra's own `localDatabase` (`infra/local-database.ts`), the same way it gets faked auth links. To add an App's database, add it to `DatabaseApp` in `infra/local-database.ts`, its `LocalApp` to `global-setup.ts`, and its link to its servers in `playwright.config.ts`. Expected Workers come from Worker's seed (`tests/workers.ts`).

## Writing a test

- Import `test` and `expect` from `tests/test.ts`. Its `user` fixture signs each test in at the stub as `alice`; `test.use({ user: "bob" })` picks another User, or `null` for signed out.
- `alice` is an Administrator; `bob` has no role.
- `test.use({ requireConsent: true })` makes silent sign-ins fail with `consent_required` until that client signs in at the top level.
- The fake Management API's directory is shared by every test for the run. A test that changes it uses its own Users, as `invite.spec.ts` and `block.spec.ts` do. Invitees have never signed in, so they come after the Members in the list, and their names must contain neither `member` nor `okafor`, which `users.spec.ts` counts.

## Browsers

- **Firefox** runs only the sign-in specs, for its rules on cookies after a cross-site redirect into a frame.
- **WebKit** runs only `*.webkit.spec.ts`. `framed-cookies.webkit.spec.ts` is expected to fail: Safari counts each `*.poc.localhost` hostname as its own site and blocks a framed package's cookies, so Safari's framing is checked on `qa`.
