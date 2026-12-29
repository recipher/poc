# @poc/auth

Sign-in for each package as its own Auth0 client ([ADR 0004](../../docs/adr/0004-each-package-signs-in-as-its-own-auth0-client.md)), and sign-out recorded by `sid` ([ADR 0005](../../docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)), on `@auth0/auth0-server-js`. The framework-neutral core is under `src/core/` ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)); packages import the adapters (`react-router.server`, `react-router`, or `next.server` for Access).

## Wiring a package

Each package’s `app/lib/auth.server.ts` (Worker’s is the model) calls `appAuth` or `shellAuth` with its links and Impersonation’s options.

- **Without every link, every page says sign-in isn’t configured.** Links are read as `"X" in Resource`.
- **`@poc/auth` doesn’t read the Isolation switch**: the package passes `isolated`.
- **Middleware order**: `auth.maintenanceMiddleware`, `@poc/frame`’s `isolationMiddleware`, `auth.middleware`, `frameMiddleware` (see [its README](../frame/README.md)); in Next, the matching steps in `proxySteps`. `/auth/*` has no User, so `withUser` skips it.
- **The `auth/*` splat route exports `loader` and `action` as `export const loader = auth.route.loader;`**: React Router can’t strip a destructured export.
- **Each root calls `useRevalidateOnVisible()`**, and an App’s root renders the User’s name in a `hidden` `data-testid="user"` element for e2e, since in Shell mode Apps have no visible User UI.

## Roles decide capabilities

`core/role`’s `capabilities(role)` is the one place that says what each role (`shell`, `app`, `isolated-app`) does: silent sign-in, sign-out, Impersonation and Maintenance. The rest of the package asks the client’s `can`, never `role.kind`.

## Maintenance

An App, or the Shell and every App, shut to every User ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), plus Planned Maintenance announcements under the switch’s `planned` key ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)).

- **The switch reader** (`src/maintenance.ts`) caches for 30 s and fails open: a failed read keeps the last value, or puts nothing under Maintenance. Source priority is `POC_MAINTENANCE` (raw JSON; marks the page as local since `npm run maintenance` can’t reopen it), else the SSM parameter named by `POC_MAINTENANCE_PARAMETER` (a missing parameter means nothing is under Maintenance), else nothing. Planned Maintenance shares the same source, cache and fail-open, and never shuts anything or pauses a writer. Browser code and `npm run maintenance` import the parser from `@poc/auth/maintenance-switch` to stay free of the AWS SDK. An older vendored copy drops `planned` (guarded by `maintenance.vendored.test.ts`).
- **The maintenance middleware runs first**, before Isolation, sign-in and framing, needing no Auth0, FGA, Session or database. Every request, `/auth/*` and actions included, gets 503 with the maintenance page and, given `until`, `Retry-After`; a React Router data request instead reloads its page’s document, since the client can’t show anything but React Router’s own answer. Running before `isolationMiddleware` lets an Isolated App under Maintenance answer at whatever hostname it’s asked rather than redirecting first.
- **Background writers** check it with `writerPaused(owner)`, made once per container at the module’s top, passed as `paused` to `@poc/events/server`’s handlers.

## Sessions

- **A request with a Session that isn’t a GET, HEAD or OPTIONS gets a 403 unless its `Origin` is the package’s own public origin** (`APP_URL` for an App, framed or not; `SHELL_URL` for the Shell), before any loader, action or route handler runs, so no other site’s page can act for the User. The Shell’s origin is refused in an App, as are a sibling subdomain’s, `null` and none. It’s checked in the sign-in requirement, so each adapter has it, and again for every POST `/auth/*` handles, which that step lets through. A signed-out request is sent to sign in as ever. The endpoints that take a [credential](#the-credential) in place of a Session aren’t checked, and one outside that step that reads a Session cookie calls `fromOrigin(request, publicUrl)` itself.
- **`getSid(context)`** returns the request’s `sid`, shared across every package’s Session for one sign-in and recorded as ended at sign-out (ADR 0005). It’s undefined only on a route an App lets through signed out.
- **`onSessionEnded(sid)`** runs after a sign-out record is written (the Shell uses it to announce `Session ended` for Service, [ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). It’s best-effort: a rejection is logged and sign-out continues to Auth0.
- Keep additions to the session API additive so vendored copies without them keep working.

## The credential

How the Shell’s server proves the signed-in User to an App for a server-to-server call ([ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)): a one-minute signed assertion addressed to one App on one stage, carrying the Shell’s Auth0 ID token. Both sides spread `credentialOptions(Resource)` (`src/core/credential.ts`).

- **Sign one per call** with `credentialFor(context, app)`. A Session from before the Shell kept ID tokens answers `no-id-token` until the User signs in again.
- **`auth.checkCredential(credential)`** never throws. `not-configured` and `unavailable` indicate App or platform trouble; every other refusal is the credential’s.
- **The audience includes the stage’s name**, so the Shell and the App must run on the same stage.
- **The ID token’s own expiry is ignored.** Its age is held to the Session’s hour plus `replySeconds` (matching `@poc/assistant`’s timeout).
- **Never log a credential**, store it or show it to a model. The check logs nothing: log the refusal’s reason.
- **Only a package with a signing key keeps its ID token** in its Session (the Shell or [Home](#homes-credential)). The token makes up most of the cookie: 3,841 bytes measured with a real Auth0 token in two chunks (3,091 + 750, names included). `credential.session.test.ts` holds the whole cookie to a 6 KB budget out of the CDN’s 10 KB request-header limit: anything else kept in the Session must fit inside that.

### Home’s credential

Home’s server proves the signed-in User to an App it reads from ([ADR 0107](../../docs/adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)) with its own issuer and key pair (`HomeCredentialSigner` / `HomeCredential`), carrying Home’s own ID token (`src/core/home-credential.ts`).

- **Neither credential is accepted by the other’s check**: Home signs with `credentialFor(context, app)`, and an App checks it with `auth.checkHomeCredential(credential)`.
- **Hand it only to `@poc/tools`’ [`homeEndpoint`](../tools/README.md#what-home-reads)**, never `toolEndpoints`: Home’s credential has a `sid`, by which a Tool that acts would run.

### The gateway’s credential

The MCP gateway proves a User to an App for an **External agent** ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)), through the same `auth.checkCredential`: an App spreading `credentialOptions(Resource)` needs no extra code (`src/core/gateway-credential.ts`). It uses its own issuer and key pair (`GatewayCredentialSigner` / `GatewayCredential`) and carries the swapped Auth0 access token.

- **Give it the swapped token, never the External agent’s own**, swapped at the `Auth0` link’s domain (an App accepts only that issuer).
- **It gives the User alone.** There is no `sid`, so neither the sign-out nor the Impersonation record is read, and code behind a tool endpoint must do without `getSid`. The token carries no name, so the User’s name is their email.
- **It only reads.** The check marks the result `from: "gateway"`, and [`@poc/tools`](../tools/README.md#the-endpoints) refuses it any Tool that acts.
- **The email comes from the token’s `emailClaim`** (`src/core/email-claim.ts`), added by an Auth0 Action; a token without one is refused.
- **On a stage without the gateway**, `GatewayCredential` is absent (or empty in an External App) and every gateway credential is refused as `not-configured`.
- **`@poc/auth/testing`** provides fake gateway credentials and `badGatewayCredentials` for route tests (Worker’s `app/routes/tools.gateway.test.ts` is the model).

## Signing in again

Before a sensitive change to the User’s sign-in, such as an email change ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), `src/core/sign-in-again.ts` checks freshness and ends the Session:

- **`getSignedInAt(context)`** reads the ID token’s `auth_time` (the Impersonator’s during an Impersonation). Auth0 includes it only when asked to sign in again, so treat undefined as too old.
- **`signInAgainUrl(returnTo)`** forces a password prompt (`prompt=login`, `max_age=0`). Auth0’s page can’t be framed, so a framed App opens it in `_top` (with a `target="_top"` fallback link).
- **`endSession(context)`** records the `sid` as signed out once the change is made, then the page sends the top window to Auth0’s sign-out (framed, via `poc:sign-out-required`). Only packages granted writes on `SignOutRecord` may call it: the Shell and Settings.

## Asking for someone’s Email change

`emailChangeOffered` (`src/email-change.server.ts`) controls whether Worker’s and Account’s edit forms offer “New Owner” vs “Same person” ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)), driven by `EMAIL_CHANGE_OFFERED` from `infra/email-change.ts`. Like `POC_IMPERSONATE`, e2e’s `POC_EMAIL_CHANGE_FOR` is honoured only on a dev server.

## Impersonation

An Administrator acting as another User in local development ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). It is enabled only when all three options from `impersonationOptions(runtime, Resource)` are present, and `POC_IMPERSONATE` is honoured only on a dev server.

- **Starting one also needs `isAdministrator`** (passed as `@poc/fga`’s `administratorCheck`, [ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md), keeping `@poc/auth` free of FGA). It’s asked of the Session’s own User, never the Impersonated one; when FGA is unavailable, listing and starting answer 503 and the Shell header doesn’t offer it.
- **Only a package that `starts` Impersonations serves `/auth/impersonation`** (the Shell and an Isolated App). A framed App only honours an Impersonation the Shell started.
- **In Next**, Impersonation travels in `x-poc-impersonation` alongside `x-poc-user`; `proxySteps` drops either if sent by the browser.
- **Types shared with `@poc/chrome`** live in `@poc/frame/impersonation`, so neither package depends on the other.

## Infra helpers

`@poc/auth/infra` (`src/infra.ts`) is free of SST globals so both `infra/` and External Apps can import and test it directly; `@poc/auth/platform-links` (`src/platform-links.ts`) holds the thin SST wrappers (type-checked by the root typecheck, no unit tests).

- **Signing keys** (ADRs 0091, 0101, 0107): the platform publishes only the public halves (and client/audience metadata) to SSM; private halves stay on their owning server alone. `GatewayCredential` and `HomeCredential` are returned with empty properties by `platformLinks()` if the platform hasn’t published them yet; because External Apps read SSM only at deploy time, redeploy an External App once the platform first publishes them.
- **Record grants** (`recordActions` in `src/infra.ts`): every package gets `GetItem` on `SignOutRecord` and `ImpersonationRecord`; only `"shell"` gets writes on both, and `"settings"` on `SignOutRecord` alone (ADR 0031).
- **SSM parameter names are part of the Shell–App contract** ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md), [ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md), [ADR 0026](../../docs/adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md), [ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)): rename one only by expand and contract. `platformLinkShapes` in `src/infra.ts` is the single definition of shared link shapes.
- **Contract floor guard** (ADR 0024): the platform’s deploy fails if it raises the floor above any External App’s published level (`checkContractFloor`); an External App’s deploy fails with “re-vendor `@poc/*`” if its vendored level is below the floor (`checkContract`).
- **Reviewing an External App’s `sst.config.ts`**: it should reach the platform only through `@poc/auth/platform-links` (`platformLinks()`, `platformBus()`, `platformBusArn()`, `platformMaintenance()`, and `platformNetwork()` on deployed stages), tag buffered subscriber mappings with `mappingTags` (ADR 0048), grant nothing else on platform tables, link `Bus` only to what announces (never the site), subscribe by `platformBusArn()` alone ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)), and join the network with its own security group rather than `StageSecurityGroup`. Failed checks log with `$util.log.error` before throwing so the reason isn’t buried inside Pulumi’s wrapper.
- **`impersonationEnvironment({ dev, root })`** falls back to reading `.env` in `root`, since `sst dev` doesn’t load `.env` into the config’s environment.

## Things the code won’t tell you

- **A framed callback needs `SameSite=None` copies of its cookies.** In dev, Auth0’s redirect into the frame is cross-site, and Firefox withholds `SameSite=Lax` cookies for the rest of that redirect chain. So the transaction and loop-guard cookies each have a `<cookie>_framed` copy, read when the original is missing. WebKit drops a `Secure` cookie over http, so neither copy works alone.
- **Each sign-in has its own transaction cookie**, `poc_<name>_tx_<state>`, named for the `state` it sends Auth0. A frame’s silent sign-in can start while the window’s top-level one is at Auth0, and with one shared cookie it replaced the other’s, so that callback failed with `MissingTransactionError`. A callback without `state` reads the old shared `poc_<name>_tx`.
- **A successful framed silent sign-in continues from a page, not a redirect** (`continuePage`). A redirect would reach the page without the new Session’s `SameSite=Lax` cookie, and sign in silently again for ever.
- **A missing record grant shows up only on a deployed stage.** A dev server runs with your own AWS credentials, so an Isolated App still signs out and impersonates there.
- **The middleware answers 503 if it can’t read the sign-out record**, rather than trust a cookie it can’t check. The same goes for the Impersonation record, when Impersonation is on.
- **An Impersonation ends with its Session** without anything ending it: the record is keyed by `sid`, read only once the Session is known not to have ended, and the next sign-in has a new `sid`. Its entry expires after Auth0’s absolute session lifetime. It holds the Impersonated User’s `id`, `name` and `email` as they were when it started.
- **A Session without a `sid` is refused.** The callback won’t set one, and `/auth/logout` answers 500 rather than leave for Auth0 having recorded nothing.
- **A callback whose new `sid` is already recorded** is an abandoned sign-out: it sets no cookie and finishes the sign-out instead.
- **The Next adapter’s `x-poc-user` is percent-encoded JSON**, since headers take only Latin-1.
- **Lifetimes are repeated** in `src/core/lifetimes.ts` and `infra/lifetimes.ts` (the Impersonation record’s TTL too), and `infra/lifetimes.test.ts` fails until they agree.
