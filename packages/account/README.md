# @poc/account

The Account App: a React Router App, framed by the Shell at `/account/*`, that owns Accounts and their database, and keeps a Copy of Workers for each Account's Workers tab. Its data goes through `app/data` (see `@poc/db`'s README), its Events through `@poc/events`, and its pages hear Nudges through `@poc/nudge`.

## When a User's email changes

An Account's `ownerEmail` is its Owner, the User it belongs to (ADR 0017), so when a User confirms an Email change, Account moves their Accounts to the new email (ADR 0031). `AccountSubscriber`'s rule takes Settings' `poc.settings` as well as Worker's `poc.worker`, and `receive` (`app/data/receive.server.ts`) hands `Email changed` to `moveOwnerEmail` (`app/data/accounts.server.ts`):

- **Which Accounts**: every one whose `ownerEmail`, trimmed and lowercased, is the Event's `from`, Archived ones too, which stay Archived. Accounts with other Owners are left alone.
- **How**: each move is Account's normal write, by System, through `writeAndAnnounce`, one Account to a transaction. It sets `ownerEmail` to `to`, bumps `version`, adds an `edited` Change by System to the History with the reason `Email change` (`@poc/events`' `emailChangeReason`), and puts `Account changed` in the outbox. It then drains the outbox to the Bus, which the subscriber is linked to for this. The Changes tab shows "Edited · System · Email change", with the Owner email's before and after.
- **Repeats**: an Account no longer owned by `from` is left alone, so a duplicate or stale Event changes nothing, and writes and announces nothing.
- **No clash**: an Owner may own any number of Accounts, so `to` already owning some is no obstacle: the moved ones join them. (Worker's move can clash, since two Workers can't share an email: see its README.)
- **Who hears it**: the Inbox tells nobody, since the Author is System, so the Owner isn't told about their own Accounts moving. Access finds the User for the new email and does nothing. Worker's and Home's Copies update from `Account changed` as usual, and `NudgeForwarder` nudges Account's pages from it.

## Who may use it

FGA decides ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): Account is `gated` in `@poc/chrome`'s registry, so the Shell shows it, and frames it, only to a User who may view it (`can_view` on `app:account`): an Account Owner (`app:account#member`), and Administrators. Anyone else gets a 404 from the Shell.

- **The asker.** The root's middleware puts an asker for the request's User (`getUser`'s email, so the Impersonated User's during an Impersonation) on the router context as `@poc/fga/react-router.server`'s `fgaContext`, from `app/lib/fga.server.ts`'s `fga` over the `Fga` link. Loaders and actions ask FGA with `context.get(fgaContext)`; a stage without the link answers every question with `FgaUnavailable`.
- **The gate.** The root's last middleware, `@poc/fga`'s `appGate("account", loader)`, asks `can_view` on `app:account` before any loader or action runs, as a page, its data (`.data`, `?_routes=` included) or an action can be asked for by address. A "no" is a 403 the root's error boundary shows as `@poc/chrome`'s `NotPermitted`, with a line saying why, in place of any page; the refusal carries the root loader's data, read with `@poc/frame`'s `useRootData`, so the frame wiring and Isolation's chrome still work. FGA's silence is a 503, which the error boundary shows as `@poc/chrome`'s `FgaUnavailable`, with Try again, never Not permitted. Loaders and actions still check the record itself. In Isolation the root also asks `visibleAppsOf(context)` for the sidebar.
- **Tests** put `@poc/fga/testing`'s `fakeAsker(grants)` on the router context as `fgaContext` (`app/root.test.tsx`).

## FGA tuples

Account writes each Account's tuples to FGA, and its Owners' membership of the Account App ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)), as Worker does (see its README). The App's gate reads the membership.

- **The trigger** (`2026121600_create_tuple_outbox`) adds a `tuple_outbox` row on every insert into `accounts`, and on every update that changes `owner_email`, with the Account's `{ email }` before (none on insert) and after. So the App's writes, an Email change's moves, the seed and hand-written SQL all enqueue. `2026121700_backfill_tuple_outbox` enqueues every Account that existed before it.
- **What a drain writes** (`app/data/account-tuples.server.ts`'s `accountTuples`, through `@poc/fga/server`'s `drainTupleOutbox`): `platform:poc` as `platform` and `user:<email>` as `owner` of `account:<id>`, as the row is now, deleting an old Owner's `owner`; and, under a lock per email, `app:account#member` for each email the rows touch while it Owns any Account (Archived included), deleting it otherwise. An Owner may Own several Accounts, so handing one on keeps their membership until their last goes.
- **The reconcile** (the root's `npm run fga:reconcile`, docs/development.md "Repairing drift") takes the same source, exported as `@poc/account/tuples`: it enqueues every Account again (`ids`) and drains, then deletes the `app:account#member` of every User who Owns no Account.
- **Who drains**: `addAccount` and `editAccount`, after their commit, and `moveOwnerEmail` once its moves are done (each a failure logged, the save still succeeding); `AccountOutboxSweep` (`db/sweep.ts`, with the Event outbox); the migrator after the migrations and seed; and locally `db:migrate`, `db:seed` and e2e's rebuild (`db/local.ts`: `account_e2e` to the `e2e` store, else `dev`). Archive and restore write no tuples.
- **The writer** is `app/lib/fga-writer.server.ts`'s `accountWriter`, from the `FgaWriter` link. Tests give `createAccountData`, `moveOwnerEmail` and `receive` `@poc/fga/testing`'s `fakeWriter()`; `app/data/account-tuples.test.ts` covers the cases.

## Form errors

The add and edit form (`app/components/account-form.tsx`) shows what's wrong inline, with `@poc/ui`'s `FormField` and `useInlineChecks` (see its README's Forms): each field as the User leaves it, and every field on Save, which sends nothing while one is wrong. `app/lib/account-checks.ts` is the browser's copy of the server's schema, which stays the authority: the two share their messages, and `app/lib/account-checks.test.ts` checks they agree. Change both together.

## Toasts

Every save a User makes ends with a toast in the bottom-right corner of Account's own frame, naming the Account: "Saved Acme Construction" after an add or edit, "Archived Acme Construction", "Restored Acme Construction". The toasts are `@poc/ui`'s (`components/sonner`), shown as the Worker App shows them: Account has its own copy of the same React Router glue.

- **The root mounts one `Toaster`**, through `app/components/toasts.tsx`'s `Toasts`, after the page. It follows the theme `<html>` shows, which framed is the one the Shell sends (ADR 0007). It's drawn in the App's frame, never the Shell's, so it works in Isolation too.
- **Each submitting route calls `useSubmissionToast()`** (`app/lib/submission-toast.ts`). It names what was done (the form's `intent`, `archive` or `restore`, or else a save) and the record the form's `name` field names, so every form posts a `name`, hidden on Archive and restore. It knows the route's own submission by the route's form action (`useFormAction`), and shows the success toast once it saves:
  - a save that redirects to another page (add and edit, to the detail page; Archive and restore from the Notes or Changes tab, to the Workers tab) shows it while this page is still there, loading the next;
  - a save that redirects back to the same page (Archive and restore from the Workers tab) shows it once the page has loaded again with no action data.
  - It goes by the form action, not the page's address, because the Account's page posts to `/accounts/:id` from either tab.
- **No toast** for invalid input: the action returns it as data, and the form shows it inline. Nor for a Nudge's revalidation or a reload, which submit nothing. Forms show invalid fields with `invalid={invalidIn(actionData)}`, as their action data may be `{ unsaved: true }` instead.

The page that submitted shows the toast, rather than a flash cookie or a query parameter carrying it across the redirect: cookies in cross-origin frames are fragile, and a query parameter would reach the Shell's address bar through the Location report, so a reload or a shared link would show it again. See `@poc/ui`'s README.

### When a save fails

- **A network failure or a 5xx** on add, edit, Archive or restore shows an error toast, such as "Couldn't save Acme Construction: something went wrong. Try again.", and leaves the page and what the User typed as they were, to try again. Each of those routes has a `clientAction` that runs its server action through `toastUnexpectedFailure(serverAction, await failurePrefixFor(request))` (`app/lib/submission-toast.ts`), where `failurePrefixFor` reads the form for "Couldn't save Acme Construction" (or archive, or restore). It gives the page `{ unsaved: true }` as action data, with a 500, so nothing reloads from a server that may be down and the hook shows no "Saved". Redirects and other error responses, such as a 404, go on as before: a 404 still shows the error page.
- **An edit to an Account Archived since the form opened** shows the Account's read-only detail page, with the error toast "Couldn't save Acme Construction: it was archived by someone else". The server action returns `{ archived: name }` and the edit route's `clientAction` calls `leaveUnsaved(message, to)`, which gives the page `{ unsaved: true, leave: to }` as action data, with a 409 so the edit page doesn't reload first. The hook shows no "Saved" for it and leaves for `to`. What was typed is lost: an Archived Account is read-only.
- **Error toasts stay until dismissed** and are announced assertively (`role="alert"`, see `@poc/ui`'s README). The Archive dialog closes as it submits, so a failure's toast isn't hidden behind it.

## Tests

Route tests drive the real route modules with `createRoutesStub` against the test database. They stub the root with `app/test/test-root.tsx`'s `TestRoot`: the page, the root's `Toasts`, and a "Nudge" button that revalidates as a Nudge does. `app/test/toasts.ts`'s `expectNoToast()` waits a moment and checks no toast showed. `app/test/server-action.ts`'s `withServer(clientAction, server)` runs a route's `clientAction` as the stub's action, with `server` standing in for the server action (the real one, or `networkFailure` or `serverError`); `overTheNetwork(loader)` slows a loader so a page sees its navigation load, as it would in a browser. `vitest.setup.ts` dismisses toasts after each test.
