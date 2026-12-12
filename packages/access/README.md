# @poc/access

Access, where an Administrator manages Users: a Next.js App (App Router) with a server, whose pages are client components ([ADR 0008](../../docs/adr/0008-access-is-a-nextjs-app-with-a-server-and-pages-rendered-in-the-browser.md)), running the same contract as every App through `@poc/frame`'s and `@poc/auth`'s Next adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Access keeps no state and no database: Users live in Auth0, Administrators in FGA, and nothing about Workers or Accounts is copied in ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)).

**On a personal stage, Access manages the shared dev tenant's Users**: blocking one blocks them for every developer ([docs/development.md](../../docs/development.md)).

## Wiring

- **`proxy.ts`** runs for every path but Next's own assets, so Access needs no catch-all route.
- **Pages get data only from the route handlers under `app/api/`**, each wrapped in `forAdministrators` (`app/api/administrators.server.ts`), which also refuses (403) any non-GET whose `Origin` isn't Access's own, so a cross-site form can't act for a signed-in Administrator. Browser code fetches through `app/lib/api.ts`, which on a 401 reloads the document and never settles, so nothing shows an error.
- **The Management API** is a separate machine-to-machine client, linked as `AccessManagement` (`infra/auth.ts`). Its `domain` is the tenant's canonical one, not `qa`'s custom domain, since a token is for the domain it was got through. Sign-ins need its `read:logs` scope: a stage deployed without it shows the Sign-ins tab's error.
- **Who may use Access** is decided once, in `app/lib/gate.server.ts`'s `mayUseAccess`: `can_view` on `app:access` ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), asked as the request's User (the Impersonated User during an Impersonation). The root layout and `forAdministrators` both ask it. A "no" is `@poc/chrome`'s "Not permitted" panel on pages (for when Access's Session and the Shell's disagree) and a 403 from the API. FGA's silence, `FgaUnavailable`, is never a "no": pages throw it to Next's error boundary, the API answers 503. A stage without FGA can't use Access, and the Users list needs FGA too, for its Administrator badges.

## Auth0's limits

- **User search is eventually consistent**: a change reaches it a moment later. So Block writes the User into the cached list rather than refetching it, and a User's own page fetches them by id, which is always current. Auth0 gives someone created without a name their email as one, which Access shows as no name.
- **Search pages only through its first 1000 results** (`searchLimit`), for users and logs alike. Only Auth0's answer says how many pages there are, so a page asked for past the end is asked for again as the last (`app/api/search-page.server.ts`). At a page size that doesn't divide 1000, the last few Users before the limit are out of reach.
- **Access's `pageOf` and `sizeOf` (`app/lib/users.ts`) aren't `@poc/db/paging`'s**, so Access stays independent of `@poc/db`. They're laxer: any integer `Number` reads (`1e1`) counts.
- **A Blocked User's sign-in attempt is logged with no user id**: only the username they typed, in `details.body.username`, which log search can't query. So `searchSignIns` (`app/lib/management-client.server.ts`) asks for the User's id _or_ any `"user is blocked"` attempt, reads them all, keeps those whose typed username matches the User's current email in any case, and pages them itself. Every Blocked User's attempts count towards the 1000 it reads, and an attempt typed with an email the User has since changed isn't theirs. Log search answers an unknown User with nothing, not a 404, so the route looks the User up first. Auth0 keeps Sign-ins 30 days on our plan, and the tab says so. Log search is eventually consistent too.
- **Blocking takes effect at the User's next sign-in**, within an hour; their current Session continues. An Administrator can't block themselves: the dialog says so, and the API refuses it anyway.
- **Inviting an existing email creates nothing.** The invitation's password link lives only in the page's state, so leaving before copying it loses it; it stays selectable, since a frame may not be allowed the clipboard. `/users/new` is safe beside `/users/[id]` because an Auth0 User id is never `new`.

## Owners' Users

Access makes each Worker's and Account's **Owner** a User, from Worker's and Account's Events ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)), and each **Account member** too ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)), under the same rules. Saving a Worker or Account never waits on Auth0: the User appears about a second later.

- **`AccessSubscriber`** (`subscriber.ts`, declared in `infra/access.ts` on stages with Auth0) hears Worker, Account and Settings, one Event at a time (reserved concurrency 1), since the Management API's rate limits are low. Its handler, `accessSubscriberHandler` (`app/lib/subscriber.server.ts`), hands `Email changed` to `moveAdministrator` and the rest to the Owners' receiver (`app/lib/owners.server.ts`).
- **An existing User is never touched**: on `added` or `changed`, the Owner's email is looked up by email (`users-by-email`, always current, unlike search); if any User has it, nothing happens. Otherwise a User is created, named for a Worker, unnamed for an Account's Owner. One person owning several Accounts, and perhaps a Worker, is one User. `archived`, `restored` and an Account Event with no `ownerEmail` (from Account a deploy behind) do nothing for the Owner.
- **An Account's members** are upserted the same way, one at a time after its Owner, unnamed: every member in the Event's `account.members`, as the write left them. Someone only in its `before` (a removed member) is left alone, and an Event from before Accounts had members upserts nobody but the Owner.
- **A 409 on create** (a duplicate Event got there first) is success; **a 429 or any other refusal throws**, so the Event is retried.
- **On the dev tenant** (every stage but `qa`), a new Owner is created verified with the `OwnerDefaultPassword` secret, so a developer can sign in as them at once ([docs/development.md](../../docs/development.md#owners-on-the-dev-tenant)).
- **On `qa`**, a new Owner is created unverified with a random password and marked `owner_password_email_pending` in `app_metadata`, sent Auth0's Change Password email (requested as Access's sign-in client, `OWNER_EMAIL_CLIENT_ID`), then unmarked. Only a marked User is emailed, so a failed email request throws and the retry sends it; a failure between sending and unmarking sends it twice. The email's wording is `qa`'s `reset_email` template, set in the Auth0 dashboard.

## Administrators

FGA knows a User by email ([ADR 0033](../../docs/adr/0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)), and Access is the one App that writes `platform:poc#administrator`. The design and prototypes are in #333.

- **Granting and removing** (`app/api/users/[id]/permissions/route.ts`) is idempotent, and refuses yourself (409, checked by id and by email) and anyone FGA doesn't say `can_manage_administrators` (403). Only an existing Auth0 User can be granted here: the first-Administrator script is the only way to grant an email alone. Reads go through the `Fga` link and writes through `FgaWriter`, since Auth0 FGA's writer client may only write (`app/lib/fga.server.ts`'s `tuples()`).
- **The Administrators filter** (`?administrators=1`) lists from FGA, not Auth0's search: each email is looked up by email, and Access searches and pages the result itself (`app/api/users/administrators.server.ts`). So it has no 1000 limit, but each load looks every Administrator up, which is fine while they're few. An email with no User (granted by the script, or left by a deletion) shows as itself, with only Remove.
- **An Administrator who changes their email stays one** ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md), [ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)): on `Email changed`, `moveAdministrator` (`app/lib/email-change.server.ts`) moves the tuple in one Write, leaving a non-Administrator's or an already moved email alone, so replays are harmless. A stage without FGA has no `FgaWriter`, so an `Email changed` there throws and lands in `AccessFailedEvents`; only stages with their own tenant, which have FGA, offer Email changes.
- **Owns** shows each record as an unnamed `ShellLink` ("Worker 1"): Access has no Copies to name them from.

## Things the code won't tell you

- **The subscriber's import chain uses `.ts` extensions and no parameter properties**, so the e2e stub can run `subscriber.ts` under Node's type stripping.
- **`ThemeScript` and `BridgeFallback` must stay in the server root layout.** React warns about a script a client component creates.
- **The root layout calls `connection()`** so that `SHELL_URL` is read per request, not at build.
- **Next's `useParams` gives the User's id still encoded**, so `app/lib/search.ts`'s `userIdOf` decodes it.
- **Toasts are drawn in Access's own frame**, never the Shell's, so they work in Isolation too. A failure shows only as a toast, except Invite's 409 for an email a User already has, shown by the Email field.
- **`openNextVersion` is pinned** (`infra/access.ts` says why).
- **`next.config.ts` reads `distDir` from `NEXT_DIST_DIR`**, since a `next dev` locks its own and the e2e suite runs others beside `sst dev`'s.
- **`typecheck` runs `next typegen` first.**
- **Tests**: pages and components render in jsdom against `testing/`'s stand-ins for `next/navigation`, Access's `/api/*` and the root layout's providers; server code's run on Node (`// @vitest-environment node`). The subscriber's run against `testing/auth0.ts`'s fake tenant and `testing/fga.ts`'s fake store. The adapters' tests are in `@poc/frame` and `@poc/auth`.
