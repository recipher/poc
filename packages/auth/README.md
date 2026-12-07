# @poc/auth

Sign-in for each package as its own Auth0 client ([ADR 0004](../../docs/adr/0004-each-package-signs-in-as-its-own-auth0-client.md)), and sign-out recorded by `sid` ([ADR 0005](../../docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)), on `@auth0/auth0-server-js`.

The framework-neutral core is under `core/` ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Packages import the adapters: `react-router.server` and `react-router`, or `next.server` for Access.

## Wiring a package

- `app/lib/auth.server.ts` calls `appAuth(name, { isolated: isolated(), ...links })`, or `shellAuth({ appUrls, ...links })` in the Shell. It reads each link as `"X" in Resource`: without every link, every page says sign-in isn't configured. `@poc/auth` doesn't read the Isolation switch itself; the package passes it.
- Every package, the Shell and each App, spreads Impersonation's three options in too, as `...impersonationOptions(currentRuntime(), Resource)` (see [Impersonation](#impersonation)). Access takes `impersonationOptions` from `next.server` and passes it `nextRuntime()` from `@poc/frame/next.server`.
- The middleware goes after `@poc/frame`'s `isolationMiddleware` and before `frameMiddleware` (see [its README](../frame/README.md)).
- An App that reads data per User follows it with `withUser((user, context) => …)`, which hands the middleware's User on for every request but `/auth/*`, which has none.
- The `auth/*` splat route is `export const loader = auth.route.loader;`, and the same for `action`. React Router can't strip a destructured export.
- Each root component calls `useRevalidateOnVisible()`.
- In an App, the root renders the User's name in a `hidden` `data-testid="user"` element for e2e: in Shell mode Apps have no visible User UI.

## Roles decide capabilities

`createAuth`'s `role` is `shell`, `app` or `isolated-app`. `core/role`'s `capabilities(role)` is the one place that says what each does: whether it signs in silently and for whom, whether it signs out, and as which client and back to where, and whether it starts Impersonations or only honours them. The rest of the package asks the client's `can`, never `role.kind`.

## Impersonation

An Administrator acting as another User in local development ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). It's on for a package only when all three are passed in. `impersonationOptions(runtime, Resource)` reads them, each link as `"X" in Resource` (`currentRuntime` from `@poc/frame/isolation.server`):

- `impersonatable`: the emails that may be impersonated, from `impersonatable(runtime)`: `POC_IMPERSONATE`, honoured only on a dev server;
- `impersonationRecord`: `Resource.ImpersonationRecord`, the record of running Impersonations by `sid` (`core/impersonation`'s `ImpersonationRecord`, in DynamoDB);
- `impersonationLookup`: `Resource.ImpersonationLookup`, the read-only Management API client that looks the listed Users up (`UserLookup`).

Tests pass `impersonations` and `userLookup` in their place, as they pass `record` for the sign-out record.

- **The middleware**, after the sign-out check, reads the Impersonation for the cookie's `sid`, and hands on the Impersonated User as the User (`getUser`, `withUser`, the Next adapter's `x-poc-user`). `getImpersonation` gives the header the rest: whether "Sign in as…" is `offered`, and the `impersonator` while one is running. In React Router it reads the context (`getImpersonation(context)`); in Next, the `x-poc-impersonation` request header the proxy step sets (`getImpersonation(await headers())`), which, like `x-poc-user`, `proxySteps` drops if the browser sent it. The Shell's root loader passes both to `ShellLayout`; an App's root passes the Impersonation to `@poc/chrome`'s `isolationData` in Isolation.
- **An App under the Shell (in Shell mode) only honours** an Impersonation the Shell started: it hands on the Impersonated User, so its loaders, role checks and `data-testid="user"` see them and its writes record them as the Author, but it answers none of the routes below.
- **The routes**, only where `capabilities` says the package `starts` them (the Shell, and an Isolated App, which has no Shell to start them for it): `GET /auth/impersonation` lists the Users as JSON for the "Sign in as…" dialog; `POST /auth/impersonation` with `email` starts one, landing on the package's `/`; `POST /auth/impersonation/end` with `returnTo` switches back. Listing and starting need the Session's own User (from its cookie, never an Impersonation) to be an Administrator; switching back needs only a running Impersonation. They're in `core/impersonation-routes`, which works through the client's `startsImpersonation` (Impersonation's setup, where the package starts them) and `offersImpersonation(session)`. Whether a listed User can be chosen is `core/impersonation`'s `candidates` to say.
- **What the header shares with `@poc/chrome`** (the routes' paths, `ImpersonationCandidate` and `ImpersonationState`) lives in `@poc/frame/impersonation`, as `userHeader` does in `@poc/frame/next.server`, so neither package depends on the other.

## Infra helpers

`@poc/auth/infra` is for SST configs: the platform's `infra/`, and an External App's own. It imports none of SST's globals, so the caller passes in what it needs from them, and its tests import it directly.

- **The record grants**: `readActions` (only `dynamodb:GetItem`) is what every package may do with `SignOutRecord` and `ImpersonationRecord`. `recordActions(slug)` gives a package's actions on each, and `writeActions(slug, record)` the ones beyond reading. Only `"shell"` gets writes; every other slug, a Platform App's or an External App's, gets reads only.
- **The parameter names** (ADR 0025): `platformParameters(stage)` names what the platform publishes to SSM under `platformParameterPath(stage)`, `/poc/<stage>/platform`, shaped as the links they rebuild (`Auth0.domain`, `Auth0.shellClientId`, `SignOutRecord.name`, `ImpersonationRecord.name`, `ImpersonationLookup.domain`, `.clientId` and `.clientSecret`), plus `contract`, the Contract floor. That shape is written once, in `platformLinkShapes`: add a property there and to the platform's link, and the names, what the platform publishes and what an External App rebuilds all follow. `platformParameterValues(stage, links)` pairs the platform's shared links' properties with their parameters, for its deploy to write, each property ending in `Secret` as a `SecureString`. `appContractParameter(stage, slug)` names an External App's published Contract level, `/poc/<stage>/apps/<slug>/contract`, under `appsParameterPath(stage)`. They're part of the Shell–App contract: rename one by expand and contract.
- **The floor guard** (ADR 0024): `checkContractFloor({ floor, current, levels })` throws, naming each External App behind, when `floor` is above `current` (the floor published last) and above any published level. `publishedContractLevels(stage, parameters)` reads the levels, by slug, from the parameters under `appsParameterPath(stage)`.
- **The Contract check** (ADR 0024): `checkContract({ level, floor })` throws "re-vendor `@poc/*`" when the vendored Contract level is below the platform's Contract floor.
- **The rebuilt links** (ADR 0025): `platformLinkProperties({ stage, level, parameters })` turns the parameters read under `platformParameterPath(stage)` into the properties of `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and `ImpersonationLookup`, shaped as the platform's own links. It runs the Contract check, and fails with "no platform stage `<stage>`: run the platform's `sst dev` on `<stage>` first" when a value is missing. `platformLinkGrants(stage)` names the links a stage gets, each with what it grants: only `readActions` on the records, nothing on the others.
- **`platformLinks({ stage, slug })`**, in `@poc/auth/platform-links`, is the thin wrapper an External App's `sst.config.ts` calls, as `platformLinks({ stage: $app.stage, slug: "holidays" })`. It reads the parameters, runs the checks above, publishes the vendored level (`contract`, from `@poc/frame/contract`) at `/poc/<stage>/apps/<slug>/contract` as a resource of the External App's stage, and returns the rebuilt `sst.Linkable`s, to link to the App's site. It's apart from `@poc/auth/infra` because it uses SST's globals (`aws`, `sst`): the root typecheck covers it, beside `sst.config.ts`, rather than this package's, and it has no tests. It logs a failed check's message with `$util.log.error` before throwing, so the message shows on its own line, not only inside Pulumi's wrapped error. Reviewing an External App's infra comes down to checking it calls this and grants nothing else on the platform's tables.
- **`impersonationEnvironment({ dev, root })`**: `{ POC_IMPERSONATE }` for a package's `environment` (see [Impersonation](#impersonation)), or `{}`. It's set only when `dev` is true (pass `$dev`), from the developer's own environment, else the `.env` in `root` (pass `$cli.paths.root`), since `sst dev` doesn't load `.env` into the config.

## Things the code won't tell you

- **A framed callback needs `SameSite=None` copies of its cookies.** In dev, Auth0's redirect into the frame is cross-site, and Firefox withholds `SameSite=Lax` cookies for the rest of that redirect chain. So the transaction and loop-guard cookies each have a `<cookie>_framed` copy, read when the original is missing. WebKit drops a `Secure` cookie over http, so neither copy works alone.
- **A successful framed silent sign-in continues from a page, not a redirect** (`continuePage`). A redirect would reach the page without the new Session's `SameSite=Lax` cookie, and sign in silently again for ever.
- **Only the Shell may write the records.** Every package's `SignOutRecord` and `ImpersonationRecord` links grant only `GetItem`; the Shell also links `SignOutRecordWriter` and `ImpersonationRecordWriter`, which grant its writes (`recordActions`, in [`@poc/auth/infra`](#infra-helpers), ADR 0005). A dev server runs with your own AWS credentials, so an Isolated App still signs out and impersonates, and a missing grant shows up only on a deployed stage.
- **The middleware answers 503 if it can't read the sign-out record**, rather than trust a cookie it can't check. The same goes for the Impersonation record, when Impersonation is on.
- **An Impersonation ends with its Session** without anything ending it: the record is keyed by `sid`, read only once the Session is known not to have ended, and the next sign-in has a new `sid`. Its entry expires after Auth0's absolute session lifetime.
- **The Impersonated User's roles are as they were when it started**, as a Session's are at sign-in.
- **A Session without a `sid` is refused.** The callback won't set one, and `/auth/logout` answers 500 rather than leave for Auth0 having recorded nothing.
- **A callback whose new `sid` is already recorded** is an abandoned sign-out: it sets no cookie and finishes the sign-out instead.
- **Roles reach a package at its next sign-in.** The Session cookie keeps the roles claim, so granting or removing a role doesn't change a live Session.
- **The Next adapter hands the User on in the `x-poc-user` request header**, as percent-encoded JSON, since headers take only Latin-1.
- **Lifetimes are repeated** in `core/lifetimes` and `infra/lifetimes.ts` (the Impersonation record's TTL too); change both together. So is the roles claim's name, in `core/user`, `infra/auth.ts` and the e2e stub's `config.ts`.
