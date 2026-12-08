# @poc/settings

Settings, where any User changes what is theirs alone (see Settings in the [Identity glossary](../../docs/glossary/identity.md), and ADRs [0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md) and [0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)): a React Router App (framework mode) rendered on the server, set up like Service. It runs the same contract as every App, through `@poc/frame`'s and `@poc/auth`'s React Router adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). For now **My Information** shows the User's name, which they can change, and their email, **Notifications** has the In-app column of their Notification preferences, and the **Password** tab is empty.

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
  - `impersonating`, whether an Impersonation is running, which the factory also gives the pages as `impersonating`;
  - `management`, the Management API client (below), undefined on stages without its link.
  - Later slices add the database and outbox, a clock and the tenant flag.
- `me()` gives the User's name and email, as the Session has them. Settings has no database yet.
- `rename(name)` sets the User's Auth0 `name`, trimmed. It answers `{ ok: true }`, or `{ ok: false, error }` with the reason in words: during an Impersonation, for an empty or whitespace-only name, without a Management API client, or when Auth0 refuses. It changes nothing else: not the Worker record's name, which stays an Administrator's to change.

### The Management API

Settings has its own machine-to-machine client for Auth0's Management API, `SettingsManagement`, on the model of Access's `AccessManagement`: granted only `read:users` and `update:users`, on the tenant's canonical domain (a Management API token works only through the domain it was got through), and linked to Settings alone (`infra/auth.ts`'s `declareSettingsManagement`, linked in `infra/settings.ts`). `app/lib/management-client.server.ts` is the client over plain `fetch`, each refusal a `ManagementError`; `app/lib/management.server.ts` builds it from the link. On a personal stage it changes the dev tenant's Users, which every developer shares.

## My Information

- **Name**: Change opens a form, with a note that the new name shows in the header, and on the Changes the User makes, from their next sign-in (until then the Session, and so every App, has the old one). A save closes the form and shows the name saved, with a toast; a refusal keeps the form and what was typed, with an error toast saying why. During an Impersonation, Change is disabled, with a note.
- The root mounts the App's `Toasts` (`app/components/toasts.tsx`), in its own frame, as Worker does.

## Notifications tab

The User's Notification preferences live in Novu ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), so the tab reads and saves them in the browser, not through the data factory.

- **The root loader** gives `notifications`: `@poc/notifications/server`'s `notificationsSettingsFor(user.email)` for the effective User (the Impersonated User during an Impersonation, whose preferences it then shows and saves), as the Inbox's layout does. None without the `Novu` link (`infra/settings.ts` links it where there is one), and the tab then says Notifications aren't set up here.
- **The page**, `routes/notifications.tsx`, reads the root's data with `useRouteLoaderData("root")`, opens the client with `useNotifications`, and reads and saves with `usePreferences(client, notificationWorkflows)`.
- **Rows** are `@poc/chrome/apps`' `notifyingApps` the User `canSee` (Worker and Account, and Holidays for Administrators), each App's workflow from `notificationWorkflows` beside it. Critical workflows are never rows. **Columns** are the Channels: In-app for now, each a `Switch` named "`<App>`: `<Channel>`".
- **Saving**: the switches are disabled until the preferences load. A flip shows at once and saves; a "Saved" toast follows, or "Couldn't save: …" and the switch put back.

## Tests

- `app/data/settings.test.ts` drives the factory, against `app/test/auth0.ts`'s fake Auth0 tenant behind `fetch` (on the model of Access's `testing/auth0.ts`).
- `app/routes/info.test.tsx` drives My Information's name form, with the same fake tenant.
- `app/routes/settings.test.tsx` drives the pages through `app/test/render-page.ts`'s `renderPage(url, deps, root)`: Settings' routes as `routes.ts` lays them out, under `app/test/test-root.tsx`'s `TestRoot`, which shows the page's path in `data-testid="at"` and mounts the toasts, with the factory built from `deps` (a User, `ada`, by default) in the router context, and `root`'s `roles` and `notifications` as the root loader's data. Add a route there as `routes.ts` gains one.
- `app/routes/notifications.test.tsx` drives the Notifications tab with Novu faked by `@poc/notifications/testing`'s `fakeNotifications`, as the Inbox's page tests do.
- `app/root.test.tsx` covers the root: the middleware building the factory for the effective User, the loader (with the `Novu` link faked through `sst`'s `Resource`), and the error boundary.
- e2e's `settings.spec.ts` reaches it from the user menu and sheet, framed and at its Own URL, and in Isolation; and turns In-app off for Worker, so that a Worker's Change makes no Notification, then on again. Its servers get the `Novu` link to the local Novu's e2e organisation.

## Things the code won't tell you

- **`typecheck` runs `react-router typegen` first.**
- **Rendering the root in Isolation under `createRoutesStub` runs out of memory** in jsdom, for Service's root too, so `root.test.tsx` checks the loader's Isolation data and leaves drawing it to `@poc/chrome`'s tests and e2e.
