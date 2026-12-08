# @poc/settings

Settings, where any User changes what is theirs alone (see Settings in the [Identity glossary](../../docs/glossary/identity.md), and ADRs [0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md) and [0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)): a React Router App (framework mode) rendered on the server, set up like Service. It runs the same contract as every App, through `@poc/frame`'s and `@poc/auth`'s React Router adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). For now **My Information** shows the User's name and email, read-only, and the **Password** and **Notifications** tabs are empty.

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

- `createSettingsData(deps)` is built per request from `SettingsDeps`. Today that's `user`, the effective User from the Session: the Impersonated User during an Impersonation. Later slices add what the writes need to `SettingsDeps` (the Management API client, the database and outbox, a clock, the tenant flag) and build them in the root's `withUser`.
- `me()` gives the User's name and email. Settings has no database yet.

## Tests

- `app/data/settings.test.ts` drives the factory.
- `app/routes/settings.test.tsx` drives the pages through `app/test/render-page.ts`'s `renderPage(url, deps)`: Settings' routes as `routes.ts` lays them out, under `app/test/test-root.tsx`'s `TestRoot`, which shows the page's path in `data-testid="at"`, with the factory built from `deps` (a User, `ada`, by default) in the router context. Add a route there as `routes.ts` gains one.
- `app/root.test.tsx` covers the root: the middleware building the factory for the effective User, the loader, and the error boundary.
- e2e's `settings.spec.ts` reaches it from the user menu and sheet, framed and at its Own URL, and in Isolation.

## Things the code won't tell you

- **`typecheck` runs `react-router typegen` first.**
- **Rendering the root in Isolation under `createRoutesStub` runs out of memory** in jsdom, for Service's root too, so `root.test.tsx` checks the loader's Isolation data and leaves drawing it to `@poc/chrome`'s tests and e2e.
