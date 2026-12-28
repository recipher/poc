# @poc/settings

Settings, where any User changes what is theirs alone (see Settings in the [Identity glossary](../../docs/glossary/identity.md), and ADRs [0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md) and [0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)): a React Router App (framework mode) rendered on the server, set up like Service, running the same contract as every App through `@poc/frame`'s and `@poc/auth`'s React Router adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). It opens with its App header, "Settings", whose Sections are **My Information** (name and email), **Password**, **Notifications** and **Connections**; `app/routes.ts` lays them out, and a new Section is a child route of the layout in `routes/settings.tsx` and an entry in its `sections`.

Every User reaches it from the **user menu** (and the small-screen sheet); it has no sidebar entry and isn't `gated` (`@poc/chrome`'s registry). The Shell frames it at `/settings/*`. It is declared in `infra/settings.ts`, signs in as its own Auth0 client (`SettingsAuth`), and runs in Isolation with `npm run dev:isolated -w @poc/settings` ([docs/development/local.md](../../docs/development/local.md#isolation)).

## Data

Loaders and actions go through the data factory, `app/data/settings.server.ts`, as `@poc/db`'s README describes for every App. The root's `withUser` builds it per request for the effective User: the Impersonated User during an Impersonation, when the factory refuses every write.

### The database

Settings owns its Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md)), set up as every App's is (`@poc/db`'s README, [docs/development/databases.md](../../docs/development/databases.md)); the tables are in `db/`'s migrations. What the schema doesn't say:

- `email_changes` rows are never deleted (`settings_app` can't), only moved on from `pending`. An expired change stays `pending` until another replaces it, so readers check `expires_at`. A partial unique index keeps at most one `pending` per User. Only the link token's SHA-256 is stored, never the token.
- The seed adds nothing (every row is a User's own), so the migrator announces nothing and isn't linked to the Bus. The `outbox` holds a confirmed Email change's `Email changed` until it is drained to the Bus (`@poc/events`' README).

### The Management API

Settings has its own machine-to-machine client, `SettingsManagement` (`infra/auth.ts`), on the model of Access's: only `read:users` and `update:users`, with `read:grants` and `delete:grants` on a stage with the MCP gateway, on the tenant's canonical domain, since a Management API token works only through the domain it was got through. **On a personal stage it changes the dev tenant's Users, which every developer shares.**

## My Information

- **Name**: `rename` sets only the Auth0 `name`, not the Worker record's, which stays an Administrator's to change. The new name shows from the User's next sign-in: until then the Session, and so every App, has the old one.
- **Inline checks**: `app/lib/info-checks.ts`' `checkNewEmail` is the browser's copy of `app/data/email-change.server.ts`' `newEmailRefusal`, which stays the authority; `info-checks.test.ts` checks they agree, so change both together. `checkName` is shared by both sides.
- The action answers with each form's `intent`, so each form's fetcher reads only its own answer. The page words each `failure`; the factory doesn't.
- The form controls have their own ids and `autoComplete` (`rename-name`, `off-email-change-email`) so browsers don't fill in the User's saved details.

## The Email change

A User's email changes only once they confirm it by a link sent to the new address ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). Settings starts, cancels and confirms it; Worker, Account and the Inbox move what the old email keyed when `Email changed` reaches them. The refusals, in order, are in `app/data/email-change.server.ts`' `startEmailChangeFor` and the factory's `startEmailChange` and `confirmEmailChange`.

- **Any start** goes through `startEmailChangeFor`, for any User, whoever asks, so that what every start does is done once. Who may start one is the caller's to check: the factory's `startEmailChange` checks it for the signed-in User, and `SettingsSubscriber` trusts its Event's source.
- **Asked for from a Worker or Account** ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)): `SettingsSubscriber` (`db/subscriber.ts`, `app/data/receive.server.ts`) hears only Worker's and Account's `Email change requested`. It finds the one User with the old email through `SettingsManagement` and starts the change for them, with no recent sign-in and no FGA check, keeping the asker in `email_changes.asked_by`. The link's email names the asker, and the old address is told who asked, by the critical `email-change-started`; My Information shows who asked, when it wasn't the User. The change is kept under the Event's id, so a duplicate starts nothing. A request it can't start (the new email malformed or another User's, no User or more than one with the old email, or a User who has never signed in) is refused: `Email change refused`, under the request's id and with the reason, goes to Settings' outbox and on to the Bus, which `SettingsSubscriber` is linked to, for the Inbox to tell whoever asked. The refusal is kept in `email_change_refusals`, in the transaction that adds it to the outbox, so a request delivered again starts nothing and is refused no more, whatever has changed since. A request whose Owner the stage doesn't offer the Email change to is logged and dropped instead: the subscriber asks Worker's and Account's own rule, `@poc/auth`'s `emailChangeOffered` on the `EMAIL_CHANGE_OFFERED` `infra/email-change.ts` gives all three, so it drops none they asked for. Outside Lambda (e2e's stub) it counts as a dev server, honouring `POC_EMAIL_CHANGE_FOR`.

- **Starting** needs a sign-in in the last 5 minutes (`@poc/auth`'s `getSignedInAt`). Auth0 reports when the User signed in only after a fresh sign-in, so the first Email change of a Session usually sends the whole window to `signInAgainUrl` (at the top level, since Auth0's page can't be framed), coming back to `/info?email=<typed>` with the form reopened.
- **The link** goes by Novu's critical `email-change-confirmation` workflow through `@poc/inbox/novu/trigger`, inside the transaction that stores the change: if Novu or Auth0 fails, it rolls back and the earlier pending change stands. Its `transactionId` is `<change id>:<new email>`, not the bare id, because `Email changed` carries the bare id and the Inbox emails the old address under it, and Novu ignores a `transactionId` it has seen.
- **Opening the confirmation page changes nothing** (`routes/confirm-email.tsx`): the User must click Confirm, so a mail scanner opening the link confirms nothing.
- **Confirming** locks the change's row (`for update`) from the check that it's pending, through Auth0's update, to the mark, and writes `Email changed` to the outbox in the same transaction. So Auth0 never changes without `Email changed` (which would lock the User out of what their old email keys), and two confirmations at once announce once. If the commit fails after Auth0 changed, following the link again finds Auth0 already holding the new email, skips the update and commits. Auth0 is set with `email_verified: true` and `verify_email: false`, so it sends no verification email. Settings emails the old address nothing itself: the Inbox does, on `Email changed`.
- **Signing out.** A confirmed change ends the Session everywhere (`@poc/auth`'s `endSession`, [ADR 0005](../../docs/adr/0005-sign-out-is-recorded-server-side-by-sid.md)); Settings is the one App granted writes on the sign-out record (`recordActions`), for this alone. It then sends `Session ended` best-effort ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). Settings passes `@poc/auth` no `onSessionEnded`, so signing out in Isolation sends none. Nothing revalidates after (`app/lib/session-ended.ts`), since every loader would find the Session signed out. If the record can't be written, the email has changed all the same, and the page offers Sign out everywhere to try again. The page leaves through Auth0's sign-out by posting `poc:sign-out-required` to the Shell when framed, or with `window.open(url, "_top")` in Isolation.
- **Connections.** On a stage with the MCP gateway, a confirmed change then ends the User's Connections ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)), whoever asked for it, since `confirmEmailChange` is the one place any change is confirmed. If Auth0 refuses, or stalls, the change stands and the failure is logged. The Session ends too, so the page can't try again: it stays, rather than leaving through sign-out, to tell the User to disconnect them in Settings once signed in again.
- **Which tenant.** `infra/settings.ts` sets `SHARES_DEV_TENANT` from `sharesDevTenant()`. The Email change is off on a stage that shares the dev tenant, and unset (a bare dev server, e2e) counts as sharing. On a dev server only, `POC_EMAIL_CHANGE_FOR` (comma-separated emails) turns it on for those Users anyway: e2e's flag, for its throwaway Users.
- **Which stages send email.** The link needs email, which is opt-in per stage (`infra/novu.ts`' `emailStages`, ADR 0032), so the Email change is off on a stage that doesn't send email ([docs/development/notifications.md](../../docs/development/notifications.md#a-stages-novu)). On `qa`, Novu's demo integration emails only the Novu account's own address (ADR 0046), so only an Email change to that address can be confirmed there. Confirming needs no email, so a link sent before a stage stopped sending email still confirms.

## Password

Send link asks Auth0 for its Change Password email (the one "Forgot password" sends) through the Authentication API's `/dbconnections/change_password`, as Settings' own sign-in client, which `infra/auth.ts` enables on the database connection. No password passes through Settings.

- **Once a minute**: `password_links` records the request in a transaction that holds the User's row until Auth0 answers, so two servers asked at once send one email; if Auth0 fails, it rolls back and the User can ask again at once.
- **Auth0 answers the same whether or not the email has a User**, so a 200 says only that Auth0 took the request.
- **The email's wording** is the tenant's Change Password template, which also serves "Forgot password" and, on `qa`, Access's welcome to a new Owner ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)), so it must suit all three.

## Notifications tab

Notification preferences live in Novu ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), so `routes/notifications.tsx` reads and saves them in the browser through `@poc/notifications`, not through the data factory, for the effective User, as the Inbox does. Rows are the `notifyingApps` the User sees, by `isVisible` on the root loader's `visibleApps` (`@poc/fga`'s `visibleAppsOf`, [ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)); while FGA is unavailable there are none, with a line saying so and Try again. Files' Email is on until its User turns it off ([ADR 0116](../../docs/adr/0116-files-tells-each-person-by-email-unless-they-turn-it-off-never-a-title-and-a-possible-breach-always.md)). Critical workflows are never rows. On a stage that doesn't send email, the Email column shows off and disabled, whatever Novu holds.

## Connections

A Connection is Auth0's grant to an External agent, for the gateway, and Settings keeps no record beside it ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). Which grants count is [`@poc/gateway`'s rule](../gateway/README.md#connections).

- **Disconnect takes the External agent's client id, never a grant's**, and finds the grants among the User's own, so no request can reach another User's or one for another API.
- **An External agent's name** comes from the approved list, through the `Connections` link, which only a stage with the gateway has. One that isn't on it shows as unknown, and can be disconnected.
- **Auth0 failing is never shown as having no Connections**, or as one having ended.
- **It works until its access token expires**, up to 10 minutes after.
- **Disconnecting inside the External agent leaves Auth0's grant**, so it's still listed, and the page says so.

## Tests

They need Docker, for the local Postgres. The page tests go through `app/test/render-page.ts`'s `renderPage`, which mounts Settings' routes as `routes.ts` lays them out: add a route there as `routes.ts` gains one. `app/test/auth0.ts` fakes the Auth0 tenant behind `fetch`, with `refuseNext` and `holdNext` (to land a cancellation while Auth0 is changing the email); `@poc/inbox`'s `fakeNovu` fakes Novu, stubbed before the tenant, which passes other origins on to it. `renderPage` takes the root's `visibleApps` (Worker and Account by default), and `requestContext` puts a `fakeAsker` (granting nothing by default) on the context as `fgaContext`. e2e's `settings.spec.ts` makes a whole Email change against the stub's fake Management API and Mailpit.

## Things the code won't tell you

- **`typecheck` runs `react-router typegen` first**, and checks `db/types.ts` matches the migrations.
- **Rendering the root in Isolation under `createRoutesStub` runs out of memory** in jsdom, for Service's root too, so `root.test.tsx` checks the loader's Isolation data and leaves drawing it to `@poc/chrome`'s tests and e2e.
- **The FGA middleware comes after `withUser`** in `app/root.tsx`, unlike Worker's, because `root.test.tsx` reaches `withUser` by its index.
- **`root.test.tsx` fills its mocked `sst` `Resource` in `vi.hoisted`**, since the root reads some links as it's imported.
