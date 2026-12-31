# @poc/settings

Settings, where any User changes what is theirs alone (see Settings in the [Identity glossary](../../docs/glossary/identity.md), and ADRs [0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md) and [0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)): a React Router App (framework mode) running the standard App contract through `@poc/frame` and `@poc/auth` ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Sections are laid out in `app/routes.ts` and `app/routes/settings.tsx`.

Every User reaches it from the user menu; it has no sidebar entry and isn’t `gated` (`@poc/chrome`’s registry). The Shell frames it at `/settings/*`. It is declared in `infra/settings.ts`, signs in as `SettingsAuth`, and runs in Isolation with `npm run dev:isolated -w @poc/settings` ([docs/development/local.md](../../docs/development/local.md#isolation)).

## Data

Loaders and actions go through `app/data/settings.server.ts` (see `@poc/db`’s README). Root middleware builds it per request for the effective User: during an Impersonation, the factory refuses every write.

### The database

Settings owns its Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md), [docs/development/databases.md](../../docs/development/databases.md)); tables are in `db/migrations/`. What the schema doesn’t say:

- `email_changes` rows are never deleted (`settings_app` can’t), only transitioned out of `pending`. An expired change stays `pending` until another replaces it, so readers must check `expires_at`. A partial unique index keeps at most one `pending` per User. Only the link token’s SHA-256 is stored, never the token.
- The seed adds nothing (every row is a User’s own), so the migrator announces nothing and isn’t linked to the Bus. The `outbox` holds a confirmed Email change’s `Email changed` until drained to the Bus (see `@poc/events`’ README).

### The Management API

Settings has its own M2M client, `SettingsManagement` (`infra/auth.ts`), granted only `read:users` and `update:users` (plus `read:grants` and `delete:grants` on a stage with the MCP gateway) on the tenant’s canonical domain, since a Management API token works only through the domain it was issued for. **On a personal stage it changes the dev tenant’s Users, which every developer shares.**

## My Information

- **Name**: `rename` updates only the Auth0 `name`, not the Worker record’s, which remains an Administrator’s to change. The new name takes effect from the User’s next sign-in; until then the Session keeps the old one.
- **Inline checks**: `app/lib/info-checks.ts`’ `checkNewEmail` mirrors `app/data/email-change.server.ts`’ `newEmailRefusal`, which stays the authority; `info-checks.test.ts` checks they agree, so change both together.
- **Autofill**: form controls use non-standard `autoComplete` values so browsers don’t autofill the User’s saved details.

## The Email change

A User’s email changes only once they confirm it via a link sent to the new address ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). Settings starts, cancels and confirms it; Worker, Account and Inbox move what the old email keyed when `Email changed` reaches them.

- **Caller authorisation**: every start goes through `startEmailChangeFor` (`app/data/email-change.server.ts`). Callers enforce who may start one: the factory checks the signed-in User, and `SettingsSubscriber` trusts its Event’s source.
- **Requested from a Worker or Account** ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)): `SettingsSubscriber` (`db/subscriber.ts`, `app/data/receive.server.ts`) hears Worker’s and Account’s `Email change requested`, starts the change without a recent sign-in or FGA check, and records the asker in `email_changes.asked_by`. The change is keyed by the Event’s id so duplicates do nothing. Refused requests record a row in `email_change_refusals` and write `Email change refused` to the outbox in the same transaction, so redeliveries are no-ops regardless of later state changes. Requests for an Owner not offered Email change on the stage are logged and dropped using the same `@poc/auth` `emailChangeOffered` rule (`infra/email-change.ts`; outside Lambda, `POC_EMAIL_CHANGE_FOR` applies).
- **Recent sign-in**: starting requires a sign-in within the last 5 minutes (`@poc/auth`’s `getSignedInAt`). Auth0 reports `auth_time` only after a fresh sign-in, so the first Email change of a Session usually sends the top-level window to `signInAgainUrl` (Auth0’s page can’t be framed).
- **The confirmation link** is sent via Novu’s critical `email-change-confirmation` workflow inside the transaction that stores the change: if Novu or Auth0 fails, the transaction rolls back and any earlier pending change stands. Its `transactionId` is `<change id>:<new email>`, not the bare id, because `Email changed` carries the bare id and Inbox emails the old address under it, and Novu ignores a `transactionId` it has already seen.
- **Opening the confirmation page changes nothing** (`routes/confirm-email.tsx`): the User must click Confirm, so mail scanners pre-fetching the link confirm nothing.
- **Confirming** locks the change row (`for update`) across the pending check, Auth0 update, mark, and `Email changed` outbox insert. Thus Auth0 never changes without `Email changed` (which would lock the User out), and concurrent confirmations announce once. If the commit fails after Auth0 updated, following the link again sees Auth0 already holds the new email, skips the update and commits. Auth0 is updated with `email_verified: true` and `verify_email: false` so it sends no verification email; Inbox emails the old address on `Email changed`.
- **Signing out**: a confirmed change ends the Session everywhere (`@poc/auth`’s `endSession`, [ADR 0005](../../docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)); Settings is the one App granted writes on the sign-out record (`recordActions`), for this alone. It sends `Session ended` best-effort ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)), and passes no `onSessionEnded` to `@poc/auth` (so signing out in Isolation sends none). Nothing revalidates afterwards (`app/lib/session-ended.ts`), since every loader would find the Session signed out. If writing the sign-out record fails, the email change still stands and the page offers a retry; otherwise it leaves through Auth0 sign-out via `poc:sign-out-required` when framed or `window.open(url, "_top")` in Isolation.
- **Connections**: on a stage with the MCP gateway, `confirmEmailChange` also revokes the User’s Connections ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)), whoever started the change. If Auth0 fails or stalls, the change stands, the failure is logged, and the page stays (rather than redirecting to sign-out) to tell the User to disconnect them once signed in again.
- **Stage and email gating**: Email change is disabled on stages sharing the dev tenant (`SHARES_DEV_TENANT`; unset counts as sharing), overridable on a dev server only via `POC_EMAIL_CHANGE_FOR` (comma-separated emails, used by e2e). It is also disabled on stages that don’t send email (`infra/novu.ts`’ `emailStages`, [docs/development/notifications.md](../../docs/development/notifications.md#a-stages-novu)); confirming needs no email, so links sent before email was disabled still confirm. On `qa`, Novu’s demo integration emails only the Novu account’s own address ([ADR 0046](../../docs/adr/0046-qa-sends-email-by-novu-clouds-demo-email-integration.md)), so only changes to that address can be confirmed there.

## Password

Send link calls Auth0’s Authentication API `/dbconnections/change_password` as Settings’ own sign-in client (enabled on the database connection in `infra/auth.ts`). No password passes through Settings.

- **Once a minute**: `password_links` records the request in a transaction that locks the User’s row until Auth0 answers, preventing concurrent requests from sending two emails; if Auth0 fails, it rolls back so the User can retry immediately.
- **Auth0 returns 200 whether or not the email has a User**, so success means only that Auth0 accepted the request.
- **The email’s wording** is the tenant’s Change Password template, shared with “Forgot password” and, on `qa`, Access’s welcome to a new Owner ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)), so it must suit all three.

## Notifications tab

Notification preferences live in Novu ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), so `routes/notifications.tsx` reads and saves them in the browser via `@poc/notifications` for the effective User. Rows are filtered to the User’s `visibleApps` ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)); when FGA is unavailable, no rows render and a retry is offered. Files’ Email defaults on ([ADR 0116](../../docs/adr/0116-files-tells-each-person-by-email-unless-they-turn-it-off-never-a-title-and-a-possible-breach-always.md)). Time has a second row, for requests a User may decide ([ADR 0126](../../docs/adr/0126-fga-says-what-kind-of-approver-a-user-is-and-time-says-which-step-a-request-is-at.md)), shown after its first to Administrators, Account Owners, Workforce managers, HR managers and HR team members: the root loader asks FGA for those roles in one BatchCheck (`lib/decides-requests.server.ts`), and hides the row when FGA is unavailable. Critical workflows are never shown. On stages that don’t send email, the Email column shows off and disabled regardless of what Novu holds.

## Connections

A Connection is Auth0’s grant to an External agent for the gateway; Settings keeps no record beside it ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). Which grants count is [`@poc/gateway`’s rule](../gateway/README.md#connections).

- **Disconnect takes the External agent’s client id, never a grant id**, and looks up grants among the User’s own, so no request can reach another User’s grant or another API’s.
- **External agent names** come from the approved list via the `Connections` link (present only on stages with the gateway); unlisted clients show as unknown and can still be disconnected.
- **Auth0 failures are never shown as having no Connections** or as a disconnection succeeding.
- **Access tokens remain valid until expiry**, up to 10 minutes after disconnecting.
- **Disconnecting inside the External agent leaves Auth0’s grant**, so it stays listed here until disconnected in Settings.

## Tests

Page tests use `app/test/render-page.ts`’s `renderPage`, which mirrors `app/routes.ts`—update it when adding a route. `app/test/auth0.ts` fakes Auth0 behind `fetch` (with `refuseNext` and `holdNext` for racing a cancellation against Auth0); `@poc/inbox`’s `fakeNovu` must be stubbed before the Auth0 fake, which forwards other origins to it. e2e’s `settings.spec.ts` exercises a full Email change against the stub’s fake Management API and Mailpit.

## Things the code won’t tell you

- **Rendering the root in Isolation under `createRoutesStub` runs out of memory** in jsdom (as in Service), so `root.test.tsx` tests the loader’s Isolation data and leaves rendering it to `@poc/chrome`’s tests and e2e.
- **The FGA middleware comes after `withUser`** in `app/root.tsx`, unlike Worker’s, because `root.test.tsx` indexes `withUser` directly.
- **`root.test.tsx` fills its mocked `sst` `Resource` in `vi.hoisted`**, since the root reads links on import.
