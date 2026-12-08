# @poc/settings

Settings, where any User changes what is theirs alone (see Settings in the [Identity glossary](../../docs/glossary/identity.md), and ADRs [0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md) and [0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)): a React Router App (framework mode) rendered on the server, set up like Service. It runs the same contract as every App, through `@poc/frame`'s and `@poc/auth`'s React Router adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). For now **My Information** shows the User's name, which they can change, and their email, **Password** sends Auth0's link to set a new password, and **Notifications** has their Notification preferences, In-app and Email.

## Reaching it

- `@poc/chrome`'s registry has it as `settings`, label "Settings", `UserCircleIcon`, `placement: "header"` and no `role`: every User sees it, and it has no sidebar entry.
- The **user menu** and the small-screen sheet have a Settings item above Sign out (above Switch back while impersonating). It goes where the layout's `links` send Settings' entry: in the Shell, a router link to `/settings`; in a Bridged Shell, Settings' Shell URL in the whole window; in Settings' own Isolation, its `/`; in another App's Isolation, nowhere (inert).
- The Shell frames it at `/settings/*`, titled "Settings" by every tab.

## Wiring

- `app/root.tsx`'s middleware is `isolationMiddleware()`, `auth.middleware`, then `withUser`, which puts the request's data factory in the router context, then `frameMiddleware(frame)`: Isolation, sign-in and framing, as in Worker.
- `app/routes.ts`: a layout, `routes/settings.tsx`, holds the `TabBar` (labelled "Settings") over the tabs, each at its own address: My Information (`/info`), Password (`/password`) and Notifications (`/notifications`). The index, `routes/settings-index.tsx`, redirects `/` (the Shell's `/settings`) to `/info`. Beside them are sign-in's `/auth/*` and a catch-all not-found route, so unknown paths still get the root middleware. A new tab is a child route of the layout and an entry in its `tabs`.
- It signs in as its own Auth0 client, linked as `SettingsAuth` (`infra/auth.ts`), and is declared in `infra/settings.ts`. Its hostname label is `settings` and its dev port 5181 (`infra/domain.ts`). `npm run dev:isolated -w @poc/settings` runs it in Isolation ([docs/development.md](../../docs/development.md)).

## Data

Loaders and actions read and write only through the data factory, `app/data/settings.server.ts`, from the router context (`context.get(settingsDataContext)`), as `@poc/db`'s README describes for every App.

- `createSettingsData(deps)` is built per request from `SettingsDeps`, in the root's `withUser`:
  - `user`, the effective User from the Session: the Impersonated User during an Impersonation;
  - `impersonating`, whether an Impersonation is running (from `getImpersonation(context).impersonator`), which the factory also gives the pages as `impersonating`;
  - `management`, the Management API client (below), undefined on stages without its link;
  - `db`, Settings' database ([below](#the-database));
  - `authentication`, Auth0's Authentication API (`app/lib/authentication.server.ts`);
  - `now`, the clock;
  - `sharesDevTenant`, whether the stage signs in with the shared dev tenant, where the Email change is off (true unless told otherwise; `app/lib/email-change.server.ts`' `sharesDevTenant(email)`, below);
  - `novu`, the `Novu` environment (`apiUrl`, `secretKey`), which emails the Email change's link, and `shellUrl`, `SHELL_URL`, where the link goes.
  - A later slice adds a publisher.
- `me()` gives the User's name and email, as the Session has them, and their pending Email change, if any, until it expires.
- `rename(name)` sets the User's Auth0 `name`, trimmed. It answers `{ ok: true }`, or `{ ok: false, error }` with the reason in words: during an Impersonation, for an empty or whitespace-only name, without a Management API client, or when Auth0 refuses. It changes nothing else: not the Worker record's name, which stays an Administrator's to change.
- `passwordLink()` and `sendPasswordLink()` are the Password tab's ([below](#password)).
- `emailChangeOffered`, `startEmailChange(newEmail, { authTime })` and `cancelEmailChange()` are the Email change's ([below](#the-email-change)).

### The database

Settings has its own Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md)), set up as Worker's is (`@poc/db`'s README, [docs/development.md](../../docs/development.md#databases)): `db/` holds its migrations, which run on every deploy before the new server ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), its generated `types.ts`, its seed, its migrator and its sweep. It connects as `settings_app` through `app/lib/db.server.ts`'s `settingsDb()`. Locally it's `settings` in the shared Docker container, with the usual `db:*` scripts, and `settings_e2e` for e2e. On deployed stages `infra/settings.ts` declares `SettingsCluster`, `SettingsDatabase` and `SettingsMigrator` with `declareAppDatabase`, and the server joins the stage's private network.

- `password_links`: when each User (by Auth0 `user_id`) last asked for a password link.
- `email_changes`: each Email change a User started: its id (a ULID), their `user_id`, the old and new emails, the SHA-256 of its link's token (never the token), when it was created and expires (24 hours on), and its `state`, `pending`, `confirmed`, `cancelled` or `replaced`. A partial unique index keeps at most one `pending` per User. `settings_app` can't delete, so a change is never deleted, only moved on from `pending`. An expired change stays `pending` until another replaces it: readers check `expires_at`.
- `outbox`: Events waiting to be published, as Worker's (`@poc/events`'s README). Nothing writes to it yet: the Email change's `Email changed` will. `SettingsOutboxSweep` (`db/sweep.ts`, with the publisher in `app/lib/publisher.server.ts`) drains it to the Bus.
- The seed adds nothing: every row is a User's own. So the migrator announces nothing and isn't linked to the Bus.

### The Management API

Settings has its own machine-to-machine client for Auth0's Management API, `SettingsManagement`, on the model of Access's `AccessManagement`: granted only `read:users` and `update:users`, on the tenant's canonical domain (a Management API token works only through the domain it was got through), and linked to Settings alone (`infra/auth.ts`'s `declareSettingsManagement`, linked in `infra/settings.ts`). `app/lib/management-client.server.ts` is the client over plain `fetch`, each refusal a `ManagementError`; `app/lib/management.server.ts` builds it from the link. On a personal stage it changes the dev tenant's Users, which every developer shares.

## My Information

- **Name**: Change opens a form, with a note that the new name shows in the header, and on the Changes the User makes, from their next sign-in (until then the Session, and so every App, has the old one). A save closes the form and shows the name saved, with a toast; a refusal keeps the form and what was typed, with an error toast saying why. During an Impersonation, Change is disabled, with a note.
- **Email**: the User's email, and Change, which opens a form to start an [Email change](#the-email-change). A link sent closes the form, with a toast; a refusal keeps it and what was typed, with an error toast saying why ("That email is already in use", say). A pending change shows below, with its new address, when it expires (in the reader's time zone) and Cancel change. On a stage that shares the dev tenant, and during an Impersonation, Change is disabled, with a note.
- The action takes each form's `intent`: `rename`, `startEmailChange` or `cancelEmailChange`, and answers with it, so each form's fetcher reads only its own answer.
- The root mounts the App's `Toasts` (`app/components/toasts.tsx`), in its own frame, as Worker does.

## The Email change

A User's email changes only once they confirm it, by a link sent to the new address ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). This App starts, shows and cancels it; following the link is the confirmation page's.

- **`startEmailChange(newEmail, { authTime })`** refuses, in this order, each as a `failure`: `devTenant` on a stage that shares the dev tenant; `impersonating`; `signInAgain` when `authTime` (when the User last signed in, `@poc/auth`'s `getSignedInAt`) is over 5 minutes ago or unknown; `malformed` for an address that isn't an email (`zod`'s, as `Email changed` will carry it); `own` for the User's own email; `notSetUp` without the Management API client, Novu or the Shell's URL; and `inUse` when Auth0's lookup by email (`GET users-by-email`) finds another User with it. The new email is taken trimmed and lowercased.
- **Otherwise**, in one transaction, it marks any pending change `replaced`, stores the new one, pending for 24 hours, and triggers Novu's critical `email-change-confirmation` workflow (`@poc/inbox/novu/setup`, which `setUpNovu` creates) to the new address (`to: { subscriberId, email }`, the address both, ADR 0021), `transactionId` the change's id, with `payload.link`, the confirmation page's Shell URL (`<Shell>/settings/info/confirm-email?token=<token>`, `confirmEmailPath`), and `payload.expiresAt`, in UTC, in words. The token is 32 random bytes, base64url; the database keeps only its SHA-256 (`tokenHash`). If Novu or Auth0 fails, it throws, the transaction rolls back, and the earlier pending change stands; the action answers `failed` with a 502. Two started at once leave one pending: the second fails on the index.
- **`cancelEmailChange()`** marks the pending change `cancelled`; refused during an Impersonation.
- **Signing in again.** The action passes `getSignedInAt(context)`. Auth0 says when the User signed in only when asked to sign in again, so the first Email change of a Session usually needs it: the page sends the whole window to `@poc/auth`'s `signInAgainUrl(returnTo)` (`window.open(url, "_top")`, since Auth0's page can't be framed, with a "Sign in again" link in case the browser stops it), coming back to `/info?email=<typed>` at its Shell URL (its own in Isolation), which opens the form with the address typed.
- **Which tenant.** `infra/settings.ts` sets `SHARES_DEV_TENANT` from `sharesDevTenant()`: `false` only on `qa`. Unset (a bare dev server, e2e), the stage counts as sharing the dev tenant. On a dev server only, `POC_EMAIL_CHANGE_FOR`, a comma-separated list of emails, turns the Email change on for those Users anyway: e2e's flag, for its throwaway Users.

## Password

The Password tab says "We'll email a link to set a new password to <email>" and has a Send link button. Send link asks Auth0 for its Change Password email, the one "Forgot password" sends, through the Authentication API's `/dbconnections/change_password` for the User's email, on `@poc/auth`'s `databaseConnection`, as Settings' own sign-in client (`SettingsAuth`'s `clientId`, at `Auth0`'s domain), which `infra/auth.ts` enables on that connection. No password passes through Settings.

- **Once a minute.** `sendPasswordLink()` records the request in `password_links` only if the last was 60 seconds ago or more, in a transaction that holds the User's row until Auth0 answers, so two servers asked at once send one email. If Auth0 fails, the transaction rolls back and the User can ask again at once. The loader gives how many seconds are left, and the button stays disabled, with "Sent: check your email", until they've passed, across reloads.
- **Toasts.** Auth0 failing shows "Couldn't send the link: …" as an error toast (`app/components/toasts.tsx`, in the root), and a link refused as too soon (sent from another window, say) says so the same way.
- **Impersonation.** The button is disabled, with a note, and the factory refuses it too.
- **The email's wording** is the tenant's Change Password template, which also serves "Forgot password" and, on `qa`, Access's welcome to a new Owner ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)), so it must suit all three.

## Notifications tab

The User's Notification preferences live in Novu ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), so the tab reads and saves them in the browser, not through the data factory.

- **The root loader** gives `notifications`: `@poc/notifications/server`'s `notificationsSettingsFor(user.email)` for the effective User (the Impersonated User during an Impersonation, whose preferences it then shows and saves), as the Inbox's layout does. None without the `Novu` link (`infra/settings.ts` links it where there is one), and the tab then says Notifications aren't set up here.
- **The page**, `routes/notifications.tsx`, reads the root's data with `useRouteLoaderData("root")`, opens the client with `useNotifications`, and reads and saves with `usePreferences(client, notificationWorkflows)`.
- **Rows** are `@poc/chrome/apps`' `notifyingApps` the User `canSee` (Worker and Account, and Holidays for Administrators), each App's workflow from `notificationWorkflows` beside it. Critical workflows are never rows. **Columns** are the Channels, In-app and Email (`channels` in the page), each a `Switch` named "`<App>`: `<Channel>`". Until a User chooses, In-app is on and Email off: the workflows' defaults, which `setUpNovu` sets.
- **Saving**: the switches are disabled until the preferences load. A flip shows at once and saves; a "Saved" toast follows, or "Couldn't save: …" and the switch put back.

## Tests

They need Docker, for the local Postgres: the Vitest project's `globalSetup` builds a migrated template, and each file's `testDb()` gets its own copy.

- `app/data/settings.test.ts` drives the factory on `testDb()`, with a fixed clock and `app/test/auth0.ts`'s fake Auth0 tenant behind `fetch` (on the model of Access's `testing/auth0.ts`), which answers the Management API (an update, and the lookup by email) and records the Change Password emails asked for, and `@poc/inbox`'s `fakeNovu` for the Email change's link.
- `app/routes/info.test.tsx` drives My Information's name form, with the same fake tenant, and its Email change, with `@poc/inbox`'s `fakeNovu` too (stubbed before the tenant, which passes other origins on to it), and `password.test.tsx` the Password tab. `renderPage`'s third argument also takes `signedInAt` (when the User signed in, unknown by default) and `shellOrigin`.
- `app/routes/settings.test.tsx` drives the tabs. The page tests go through `app/test/render-page.ts`'s `renderPage(url, deps, root)`: Settings' routes as `routes.ts` lays them out, under `app/test/test-root.tsx`'s `TestRoot`, which shows the page's path in `data-testid="at"` and mounts the toasts, with the factory built from `testDeps(deps)` (`ada`, on the file's copy of the database from `app/test/db.ts`, asking `tenantDomain`, now) in the router context, and `root`'s `roles` and `notifications` as the root loader's data. Add a route there as `routes.ts` gains one.
- `app/routes/notifications.test.tsx` drives the Notifications tab with Novu faked by `@poc/notifications/testing`'s `fakeNotifications`, as the Inbox's page tests do.
- `app/root.test.tsx` covers the root: the middleware building the factory for the effective User from the links, the loader (with and without the `Novu` link), and the error boundary. It fakes the links through a mocked `sst`'s `Resource`, filled in `vi.hoisted` since the root reads some as it's imported, then points `SettingsDatabase` at its copy of the database.
- `db/*.test.ts` cover the migrations' index, `settings_app`'s grants and the migrator.
- e2e's `settings.spec.ts` reaches it from the user menu and sheet, framed and at its Own URL, and in Isolation; sends a password link, which the stub records (`packages/e2e/stub/authentication.ts`); turns In-app off for Worker, so that a Worker's Change makes no Notification, then on again; and turns Email on for Worker, so that a Worker's Change is emailed, to Mailpit, then off again, so that the next is not; and starts an Email change as frank, signing in again at the stub first, and finds the confirmation email in Mailpit. Its servers get Settings' database, the `Novu` link to the local Novu's e2e organisation, `SettingsManagement` at the stub's fake Management API, and the stub's flag, `POC_EMAIL_CHANGE_FOR`, for frank.

## Things the code won't tell you

- **`typecheck` runs `react-router typegen` first**, and checks `db/types.ts` matches the migrations.
- **Auth0 answers `/dbconnections/change_password` the same whether or not the email has a User**, so a 200 says only that Auth0 took the request.
- **Rendering the root in Isolation under `createRoutesStub` runs out of memory** in jsdom, for Service's root too, so `root.test.tsx` checks the loader's Isolation data and leaves drawing it to `@poc/chrome`'s tests and e2e.
