# poc

SST v4 monorepo on AWS (`eu-west-2`): four React Router SSR packages (the Shell and the three Apps it frames), plus shared packages for UI and framing and a Playwright suite. npm workspaces, Node 24.

Use the terms in `GLOSSARY.md` (Shell, App, Bridge, Own URL, Shell URL, Location report). The decisions behind the framing are in `docs/adr/`: read them before changing how the Shell and Apps fit together.

## Layout

- `packages/shell`, `packages/home`, `packages/worker`, `packages/account`: React Router framework apps, each deployed by `sst.aws.React` from its own file in `infra/`, which `sst.config.ts` imports. `shell` is the Shell; the rest are Apps.
- Each package is served at the root of its own origin. The Shell frames each App's origin at `/<slug>/*`, using the registry in `packages/shell/app/lib/apps.ts`. On the `qa` stage they get `poc-<name>.qa.testglobal.net` (the Shell is `poc-platform`), from `infra/domain.ts`; other stages use their CloudFront URLs. In dev, ports are fixed (shell 5173, home 5174, worker 5175, account 5176) to match each app's `dev.url`.
- `infra/auth.ts` declares sign-in with Auth0 ([ADR 0004](docs/adr/0004-each-package-signs-in-as-its-own-auth0-client.md), [ADR 0005](docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)) on `qa` and `sst dev` only: an explicit `auth0.Provider` from the `Auth0Domain`, `Auth0ClientId` and `Auth0ClientSecret` secrets, a client per package (`poc-<stage>-<package>`), the tenant's settings, the `qa` custom domain `poc-auth.qa.testglobal.net` and the `SignOutRecord` table. Each package links `Auth0`, its own `<Package>Auth` and `SignOutRecord`. Lifetimes live in `infra/lifetimes.ts`.
- `packages/frame` (`@poc/frame`): how the Shell and the Apps talk ([ADR 0002](docs/adr/0002-the-app-owns-its-location.md)). An App's root wires it in with `frameMiddleware` and `frameLoader` (`app.server`), `<BridgeFallback>` in its `<head>`, and `useShellReport()` in its component and error boundary (`app`). The Shell receives Location reports with `useFrameLocation`, an App's `poc:sign-in-required` (`message`) with `useSignInRequired`, and its `poc:sign-out-required` with `useSignOutRequired` (`receive`), all through one origin-and-window guard; the Bridge's inline script (`bridge`) handles them too. An App passes `auth.signOutUrl` to `frameMiddleware` and `frameLoader`, so its Bridge can finish an abandoned sign-out. The middleware serves the Bridge on a top-level load (`Sec-Fetch-Dest: document`), except on `/auth/*`; `shell` detects a Bridged Shell from `?_shell=bridge`. Framing is restricted with CSP `frame-ancestors` (`csp`), using the Shell's origin from `SHELL_URL` (`shell-origin.server`). Stages without a domain don't set it, so there the Shell can't show the Apps ([ADR 0003](docs/adr/0003-framing-is-allow-listed-and-fails-closed.md)). Each App has a catch-all `*` route that throws a 404, so the middleware and root loader run for every path: don't remove it. TypeScript source like `@poc/ui`.
- `packages/auth` (`@poc/auth`): sign-in for each package as its own Auth0 client ([ADR 0004](docs/adr/0004-each-package-signs-in-as-its-own-auth0-client.md)), on `@auth0/auth0-server-js`. A package's `app/lib/auth.server.ts` calls `createAuth` (`server`) with its name, its own URL, the origins `returnTo` may also use, and `Resource.Auth0`, `Resource.<Package>Auth` and `Resource.SignOutRecord` read with `"X" in Resource` (absent links make every page say sign-in isn't configured). Its root puts `auth.middleware` before anything that renders, and an `auth/*` splat route hands its loader and action to `auth.handler`. A signed-out top-level load signs in interactively; a framed one (`Sec-Fetch-Dest: iframe`, a framed App or a Bridged Shell) redirects to `/auth/login?…&prompt=none` to sign in silently, and a data request or form reloads the document at its page, which then takes one of those two paths. A refused silent sign-in renders a page that posts `poc:sign-in-required` to the parent (`role: "shell"` on the Shell makes it the Shell's); within a minute of a top-level sign-in (the `poc_<package>_top_sign_in` cookie) it shows a `target="_top"` **Sign in** button instead. Loaders read the User with `getUser(context)`. Sign-out ([ADR 0005](docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)) is the Shell's alone (`ownsSignOut: true`): `POST /auth/logout` writes the Session's `sid` to the sign-out record (`sign-out-record`, DynamoDB through the AWS SDK), clears the Shell's cookie and goes to Auth0's `/oidc/logout`. The middleware clears any cookie whose `sid` the record holds, and answers 503 if it can't read the record. A callback whose new `sid` the record holds (an abandoned sign-out) sets no cookie and finishes the sign-out: an interactive one redirects to `auth.signOutUrl` (Auth0's `/oidc/logout` for the Shell's client, back to the Shell's `/`, so Apps pass `shellUrl: SHELL_URL`), and a silent one renders a page that posts `poc:sign-out-required` to the parent. Each root component calls `useRevalidateOnVisible()` (`revalidate`). The Session cookie is `poc_<package>_session.0` (the library chunks it), 1 hour and never sliding (`lifetimes`, repeating `infra/lifetimes.ts`). The Shell gets its own URL from `SHELL_URL`; each App gets its own from `APP_URL` and accepts the Shell's origin as a `returnTo`. In an App, `auth.middleware` goes before `frameMiddleware`, and the root renders the User's name in a `hidden` element (`data-testid="user"`) for e2e: Apps have no visible User UI. TypeScript source like `@poc/ui`.
- `packages/e2e` (`@poc/e2e`): Playwright suite for the framing and sign-in across the Shell and Apps, as `tests/*.spec.ts`. Import `test` and `expect` from `tests/test.ts`, whose `user` fixture signs each test in at the stub as `alice` (or `test.use({ user: "bob" })`, or `null` for signed out), and `test.use({ requireConsent: true })` makes silent sign-ins fail with `consent_required` until that client signs in at the top level (`signInAtStub` starts a fresh stub session mid-test and returns its `sid`; `abandonSignOut` writes a `sid` to the record and leaves the stub session alive). `stub/` holds the stub sign-in provider (`oidc-provider` behaving like Auth0, at `https://localhost:5280`, with a "Sign in as…" form, the test-only `POST /__test/session`, and an in-memory stand-in for the sign-out record's DynamoDB `GetItem` and `PutItem`), its certificate script and `config.ts`, the ports, clients and Users the servers and stub share. It has no `test` script, so `npm test` skips it.
- `packages/ui` (`@poc/ui`): shared shadcn/ui components, `cn`, and the Tailwind v4 theme in `src/styles/globals.css`. Shipped as TypeScript source: apps compile it through Vite, so it has no build step.

## Checks

Run from the root before calling work done: `npm run typecheck`, `npm run lint`, `npm test`, `npm run format:check`. Each package also has its own `typecheck`, `lint` and `test` scripts; the root ones run the root files and then every workspace. The pre-commit hook runs lint-staged and `typecheck`.

Run the e2e suite on demand with `npm run e2e` (first time: `npx playwright install chromium`). It starts its own four servers on ports 5273–5276 (shell, home, worker, account), so it runs alongside `npm run dev` without touching it, and reuses only its own servers if they're already up. It stands in for SST's links with `SST_RESOURCE_*`, `SHELL_URL` and `APP_URL` on those ports, and for Auth0 and DynamoDB with the stub (through `AWS_ENDPOINT_URL_DYNAMODB` and dummy credentials), so it needs no AWS and no Auth0. The script first makes the stub's self-signed certificate in the git-ignored `packages/e2e/.certificate/`; the servers trust it through `NODE_EXTRA_CA_CERTS`.

## Conventions

- Shared UI goes in `packages/ui`; app-specific components go in that app's `app/components`. Import shared pieces as `@poc/ui/components/<name>`, `@poc/ui/lib/utils` and `@poc/ui/globals.css`.
- Add a shadcn component from any app: `npx shadcn add <name> -c packages/shell`. The app's `components.json` routes it into `packages/ui`. The style is `radix-vega` (shadcn v4's successor to `new-york`) with the `neutral` palette.
- Icons are Heroicons (`@heroicons/react`): `16/solid` at `size-4`, `20/solid` at `size-5`. shadcn can't generate Heroicons (its `iconLibrary` stays `lucide`), so swap the `lucide-react` imports in anything `shadcn add` brings in, and don't add `lucide-react` back.
- Apps keep `vitest.config.ts` separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code as `*.test.tsx`.

## Gotchas

- TypeScript is pinned to `~6.0.3` because typescript-eslint supports only `<6.1.0`. Upgrade both together.
- The root `tsconfig.json` covers only `sst.config.ts` and `infra/`, with `verbatimModuleSyntax` off because SST's platform source fails under it. It has no project references: packages typecheck with `noEmit`, which references can't point at.
- Deploying (`npm run dev` runs `sst dev`, `npm run deploy` runs `sst deploy`) creates real AWS resources: leave it to the user.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `recipher/poc`, worked with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, each named for its role: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
