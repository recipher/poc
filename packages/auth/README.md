# @poc/auth

Sign-in for each package as its own Auth0 client ([ADR 0004](../../docs/adr/0004-each-package-signs-in-as-its-own-auth0-client.md)), and sign-out recorded by `sid` ([ADR 0005](../../docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)), on `@auth0/auth0-server-js`. The framework-neutral core is under `src/core/` ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)); packages import the adapters: `react-router.server` and `react-router`, or `next.server` for Access.

## Wiring a package

Each package's `app/lib/auth.server.ts` (Worker's is the model) calls `appAuth`, or `shellAuth` in the Shell, with its links and Impersonation's options.

- **Without every link, every page says sign-in isn't configured.** Links are read as `"X" in Resource`.
- **`@poc/auth` doesn't read the Isolation switch**: the package passes `isolated`.
- **`auth.maintenanceMiddleware` goes first, then `@poc/frame`'s `isolationMiddleware`, then `auth.middleware`, then `frameMiddleware`** (see [its README](../frame/README.md)); in a Next App's proxy, `auth.maintenanceStep`, `isolationStep()`, `auth.step`, `frameStep(frame)`. `/auth/*` has no User, so `withUser` skips it.
- **The `auth/*` splat route exports `loader` and `action` as `export const loader = auth.route.loader;`**: React Router can't strip a destructured export.
- **Each root calls `useRevalidateOnVisible()`**, and an App's root renders the User's name in a `hidden` `data-testid="user"` element for e2e, since in Shell mode Apps have no visible User UI.

## Roles decide capabilities

`createAuth`'s `role` is `shell`, `app` or `isolated-app`. `core/role`'s `capabilities(role)` is the one place that says what each does: whether it signs in silently and for whom, whether and how it signs out, and whether it starts Impersonations or only honours them. The rest of the package asks the client's `can`, never `role.kind`.

## Maintenance

An App, or the Shell and every App, shut to every User ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)).

- **The switch reader** (`@poc/auth/maintenance`) answers `app(slug)` (the suite's entry, else the App's), `shell()` (the suite's only) and `apps()` (each App's own entry, for the Shell's navigation). It caches for 30 s and fails open: a failed read keeps the last value, or puts nothing under Maintenance. It takes its `fetch` and clock injected. Its source (`maintenanceSource`) is `POC_MAINTENANCE` (the switch's JSON) when set, else the platform's SSM parameter named by `POC_MAINTENANCE_PARAMETER` (`maintenanceParameter(stage)` in `@poc/auth/infra`, which the platform sets on every package's server with `ssm:GetParameter` on it, and an External App with `platformMaintenance()`), else nothing; a parameter that doesn't exist puts nothing under Maintenance. Its `local` says the source is `POC_MAINTENANCE`, and then the maintenance page says so, since `npm run maintenance` can't reopen it. It also answers what's planned ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)), from the switch's `planned` key, with the same source, cache and fail-open: `planned()` (the suite's announcement and each App's) and `plannedFor(slug)` (the suite's and the App's own, side by side, neither winning). An announcement puts nothing under Maintenance and pauses no writer. `parseMaintenanceSwitch` is the reader's parsing, for `npm run maintenance` and the Shell's browser, which imports it from `@poc/auth/maintenance-switch`, the reader's module without the AWS SDK. An older vendored copy drops `planned`, which `maintenance.vendored.test.ts` checks against a pinned copy of the reader from before Planned Maintenance.
- **`auth.maintenanceMiddleware` checks it** (`auth.maintenanceStep` in Next), first in the chain, before Isolation, sign-in and framing, needing no Auth0, FGA, Session or database; the sign-in middleware doesn't check it again: every request, `/auth/*` and actions included, gets 503, the maintenance page from `@poc/chrome` and, given `until`, `Retry-After`. A React Router data request instead reloads its page's document, since the client can't show anything but React Router's own answer. Which entries shut a package is `capabilities(role).maintenance`. `appAuth` and `shellAuth` read `POC_MAINTENANCE` and `POC_MAINTENANCE_PARAMETER` from the `env` they're given; each adapter's `auth.maintenance` is the same reader, for the Shell's root loader and, in Isolation, an App's root loader or layout, which hands `plannedFor(slug)` to `@poc/chrome`'s `isolationData` for its banners.
- **It runs before `isolationMiddleware`**, so an Isolated App under Maintenance answers at whatever hostname it's asked, rather than redirecting first.
- **A background writer's Lambda checks it with `writerPaused(owner)`**, typed by `WriterOwner` (an App's slug, or `"shell"`): the predicate `@poc/events/server`'s `bufferedHandler`, `subscriberHandler`, `sweepHandler` and `unlessPaused` take as `paused`. Made once per container, at the module's top.

## Sessions

- **A request with a Session that isn't a GET, HEAD or OPTIONS gets a 403 unless its `Origin` is the package's own public origin** (`APP_URL` for an App, framed or not; `SHELL_URL` for the Shell), before any loader, action or route handler runs, so no other site's page can act for the User. The Shell's origin is refused in an App, as are a sibling subdomain's, `null` and none. It's checked in the sign-in requirement, so each adapter has it, and again for every POST `/auth/*` handles, which that step lets through. A signed-out request is sent to sign in as ever. The endpoints that take a [credential](#the-credential) in place of a Session aren't checked, and one outside that step that reads a Session cookie calls `fromOrigin(request, publicUrl)` itself.
- **`getSid(context)`** gives the request's `sid`, which every package's Session for one sign-in shares and a sign-out records as ended (ADR 0005). The Shell keys each Page view by it ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). It's undefined only on a route an App lets through signed out.
- **`onSessionEnded(sid)`** is told each `sid` the package records as ended, after the record is written. The Shell passes `announceSessionEnded` from `@poc/events/server`, putting `Session ended` on the Bus for Service (ADR 0037). It's best-effort: a rejection is logged and the sign-out goes on to Auth0.
- `getSid` and `onSessionEnded` were added beside the rest, so a vendored copy without them still works: keep later additions that way.

## The credential

How the Shell's server proves the signed-in User to an App, for a call no browser makes ([ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)): an assertion the Shell signs, good for a minute and addressed to one App on one stage, carrying the Shell's own Auth0 ID token. `credentialOptions(Resource)` gives a package's options: the stage (SST's own `App` link), whichever half of the signing key it links, `CredentialSigner` in the Shell and `Credential` in an App, and an App's `GatewayCredential` ([below](#the-gateways-credential)).

- **`credentialFor(context, app)`**, in the Shell's loader or action, signs one for the App with that slug: sign one per call. It answers `unavailable` with `no-id-token` for a Session from before the Shell kept ID tokens, which gets one by signing in again, and with `not-configured` without the signing key or the stage.
- **`auth.checkCredential(credential)`**, in an App, gives the User and `sid` a page's request would, with the Impersonator during an Impersonation, or `refused` with a reason. It never throws. `not-configured` (no public key, stage or sign-in) and `unavailable` (a record or Auth0's keys couldn't be read) are the App's or the platform's trouble, and the rest are the credential's.
- **The audience is the stage's name**, so the Shell and the App must run on the same stage, as an External App's `platformLinks()` already needs.
- **The ID token's own expiry is ignored.** Its age is held to the Session's hour plus how long a reply may last (`replySeconds`, which follows `@poc/assistant`'s `timeoutMs`).
- **Never log a credential**, store it or show it to a model. The check logs nothing: log the refusal's reason.
- **Only a package with a signing key keeps its ID token** in its Session, the Shell or [Home](#homes-credential). The token makes up most of the cookie: 3,841 bytes for the Shell, as measured with a real Auth0 token on a personal stage, in two of the library's chunks (3,091 + 750, names included). A test holds the whole cookie, every chunk with its name, to a budget of 6 KB of the 10 KB of request headers the CDN lets through, with an ID token the size of the real one: anything else kept in the Session has to fit inside that.

### Home's credential

Home's server proves the signed-in User to an App it reads from ([ADR 0107](../../docs/adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)) as the Shell does, with an issuer and key pair of its own, carrying Home's own ID token. Both sides spread `credentialOptions(Resource)`, which reads Home's `HomeCredentialSigner` link and an App's `HomeCredential`.

- **Home signs with the same `credentialFor(context, app)`** as the Shell, one per call, in a loader or action, framed or in Isolation. It answers `no-id-token` for a Session from before Home kept ID tokens.
- **An App checks it with `auth.checkHomeCredential(credential)`**, which gives and refuses what `auth.checkCredential` does for the Shell's: the User, `sid` and any Impersonator, or a reason. Neither takes the other's.
- **Hand it to `@poc/tools`' [`homeEndpoint`](../tools/README.md#what-home-reads)**, and never to `toolEndpoints`: Home's credential has a `sid`, by which a Tool that acts would run.
- **An External App types `HomeCredential`** (`publicKeys`, `clientId`) in its `sst-resource.d.ts`. `platformLinks()` returns the link.

### The gateway's credential

The MCP gateway proves a User to an App for an **External agent** ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)), beside the Shell's and through the same `auth.checkCredential`: an App that spreads `credentialOptions(Resource)` needs no more code for it. Its assertion is addressed as the Shell's is, with an issuer and key pair of its own, so neither can sign as the other, and it carries the Auth0 access token the gateway swapped for the Apps' tool endpoints.

- **`core/gateway-credential` signs one**: sign one per call, with the `GatewayCredentialSigner` link's key. Give it the swapped token, never the External agent's own. Swap it at the `Auth0` link's domain, since an App takes only that issuer's.
- **It gives the User alone.** There's no `sid`, so neither the sign-out nor the Impersonation record is read, and code behind a tool endpoint must do without `getSid`. The token carries no name, so the User's name is their email.
- **It only reads.** Its check marks what it found `from: "gateway"`, and [`@poc/tools`](../tools/README.md#the-endpoints) refuses it any Tool that acts.
- **The email is the token's `emailClaim`** (`@poc/auth/core/email-claim`), which an Auth0 Action adds. A token without one is refused, as `access-token`.
- **`GatewayCredential` holds what an App checks it by**: the public keys, the identifier of the Auth0 API that stands for the tool endpoints, and the gateway's client id. On a stage without the gateway the link is absent, or empty in an External App, and every credential of the gateway's is refused as `not-configured`.
- **`@poc/auth/testing`** stands in for the gateway and its Auth0 in an App's route test, with every credential the App must refuse (`badGatewayCredentials`): Worker's `app/routes/tools.gateway.test.ts` is the model.

## Signing in again

Before a change to the User's own sign-in, such as their email ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), an App can ask for a recent sign-in (`core/sign-in-again.ts`).

- **`getSignedInAt(context)`** is the ID token's `auth_time` (the Impersonator's during an Impersonation). Auth0 gives it only when asked to sign in again, so treat undefined as too old.
- **`signInAgainUrl(returnTo)`** asks Auth0 for the password however recent its Session (`prompt=login`, `max_age=0`). Auth0's page can't be framed, so a framed App sends the whole window there (`window.open(url, "_top")`, with a `target="_top"` link in case the browser stops it).
- **`endSession(context)`** records the request's `sid` as signed out once such a change is made, since its claims no longer fit; the page then sends the top window to Auth0's sign-out (framed, by posting `poc:sign-out-required` to the Shell). Only a package granted writes on the sign-out record may: the Shell and Settings.

## Asking for someone's Email change

**`emailChangeOffered`** (`email-change.server`) says whether Worker's and Account's edit forms ask New Owner or Same person for a changed Owner email ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)): where `infra/email-change.ts` sets `EMAIL_CHANGE_OFFERED`, by Settings' rule for offering the Email change. Like `POC_IMPERSONATE`, e2e's `POC_EMAIL_CHANGE_FOR` is honoured only on a dev server.

## Impersonation

An Administrator acting as another User in local development ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). `impersonationOptions(runtime, Resource)` gives its three options: `impersonatable` (`POC_IMPERSONATE`, honoured only on a dev server), the `ImpersonationRecord` link and the `ImpersonationLookup` link. It's on only when all three are there.

- **Starting one also needs `isAdministrator`**, which each package passes as `@poc/fga`'s `administratorCheck` (`administrator` on `platform:poc`, [ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), so `@poc/auth` doesn't depend on FGA. Without it a package offers and starts none but still honours a running one. It's asked of the Session's own User, never the Impersonated one; when FGA is unavailable, listing and starting answer 503 and the Shell header doesn't offer it.
- **Only a package that `starts` them answers the `/auth/impersonation` routes** (`core/impersonation-routes`): the Shell, and an Isolated App, which has no Shell to start them for it. An App in Shell mode only honours an Impersonation the Shell started: its loaders, role checks and writes see the Impersonated User.
- **In Next, the Impersonation travels in the `x-poc-impersonation` request header**, as the User does in `x-poc-user`; `proxySteps` drops either if the browser sent it.
- **What the Shell header shares with `@poc/chrome`** lives in `@poc/frame/impersonation`, so neither package depends on the other.

## Infra helpers

`@poc/auth/infra` is for SST configs, the platform's `infra/` and an External App's own. It imports none of SST's globals, so the caller passes in what it needs and its tests import it directly. `@poc/auth/platform-links` holds the thin wrappers that do use SST's globals, so the root typecheck covers them and they have no tests.

- **The credential's key** (ADR 0091): the platform publishes the public halves as the `Credential` link's `publicKeys`, one parameter holding a JSON list of SPKI PEMs, which `platformLinks()` rebuilds, granting nothing. The private half is the `CredentialSigner` link, the Shell's alone, and is never published.
- **The gateway's key** (ADR 0101) is made and published the same way, on a stage with the gateway: `GatewayCredential`'s three properties in parameters of their own, and the private half in `GatewayCredentialSigner`, the gateway's alone. `platformLinks()` always returns the link, with every property empty where the platform hasn't published all three, so an External App deploys before or after them. It reads them only as it deploys, so it deploys again to start accepting the gateway's credential.
- **Home's key** (ADR 0107) is made the same way: `HomeCredential`'s `publicKeys` and `clientId` in parameters of their own, and the private half in `HomeCredentialSigner`, Home's alone. Like the gateway's, `platformLinks()` returns the link empty where the platform hasn't published both, and an External App deployed before them deploys again to start accepting Home's.
- **The record grants** (`recordActions`): every package may only `GetItem` on `SignOutRecord` and `ImpersonationRecord`. Only `"shell"` gets writes, and `"settings"` on `SignOutRecord` alone, to end the Session of a User who confirms an Email change (ADR 0031).
- **The SSM parameter names are part of the Shell–App contract** ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)): rename one by expand and contract. The platform publishes its shared links ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), its Bus ([ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)) and, on deployed stages, its network ([ADR 0026](../../docs/adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)) under `/poc/<stage>/platform`; each External App publishes its Contract level under `/poc/<stage>/apps/<slug>/contract`. The links' shape is written once, in `platformLinkShapes`: add a property there and to the platform's link, and the rest follows.
- **The Contract floor** (ADR 0024): the platform's deploy fails, naming each External App behind, when it raises the floor above a published level (`checkContractFloor`); an External App's deploy fails with "re-vendor `@poc/*`" when its vendored level is below the floor (`checkContract`).
- **An External App's `sst.config.ts`** calls `platformLinks()`, `platformBus()`, `platformBusArn()`, `platformMaintenance()` (the Maintenance switch's name, as `POC_MAINTENANCE_PARAMETER`, and `ssm:GetParameter` on it alone, by its ARN, `maintenanceParameterArn()`, for its server and Lambdas to spread in) and, on deployed stages only, `platformNetwork()`. A buffered subscriber of its own tags its event source mapping with `mappingTags`, for `npm run maintenance` to find ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)). Reviewing its infra comes down to checking it reaches the platform only through these: it grants nothing else on the platform's tables, links `Bus` (which grants only `events:PutEvents`) only to what announces, never the site, subscribes to the Bus only by the ARN `platformBusArn()` returns, which grants nothing ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)), and joins the network with its own security group, never the platform's `StageSecurityGroup`. A failed check is logged with `$util.log.error` before throwing, so the message shows on its own line rather than only inside Pulumi's wrapped error.
- **`impersonationEnvironment({ dev, root })`** reads `POC_IMPERSONATE` from the developer's environment, else the `.env` in `root`, since `sst dev` doesn't load `.env` into the config.

## Things the code won't tell you

- **A framed callback needs `SameSite=None` copies of its cookies.** In dev, Auth0's redirect into the frame is cross-site, and Firefox withholds `SameSite=Lax` cookies for the rest of that redirect chain. So the transaction and loop-guard cookies each have a `<cookie>_framed` copy, read when the original is missing. WebKit drops a `Secure` cookie over http, so neither copy works alone.
- **Each sign-in has its own transaction cookie**, `poc_<name>_tx_<state>`, named for the `state` it sends Auth0. A frame's silent sign-in can start while the window's top-level one is at Auth0, and with one shared cookie it replaced the other's, so that callback failed with `MissingTransactionError`. A callback without `state` reads the old shared `poc_<name>_tx`.
- **A successful framed silent sign-in continues from a page, not a redirect** (`continuePage`). A redirect would reach the page without the new Session's `SameSite=Lax` cookie, and sign in silently again for ever.
- **A missing record grant shows up only on a deployed stage.** A dev server runs with your own AWS credentials, so an Isolated App still signs out and impersonates there.
- **The middleware answers 503 if it can't read the sign-out record**, rather than trust a cookie it can't check. The same goes for the Impersonation record, when Impersonation is on.
- **An Impersonation ends with its Session** without anything ending it: the record is keyed by `sid`, read only once the Session is known not to have ended, and the next sign-in has a new `sid`. Its entry expires after Auth0's absolute session lifetime. It holds the Impersonated User's `id`, `name` and `email` as they were when it started.
- **A Session without a `sid` is refused.** The callback won't set one, and `/auth/logout` answers 500 rather than leave for Auth0 having recorded nothing.
- **A callback whose new `sid` is already recorded** is an abandoned sign-out: it sets no cookie and finishes the sign-out instead.
- **The Next adapter's `x-poc-user` is percent-encoded JSON**, since headers take only Latin-1.
- **Lifetimes are repeated** in `src/core/lifetimes.ts` and `infra/lifetimes.ts` (the Impersonation record's TTL too), and `infra/lifetimes.test.ts` fails until they agree.
