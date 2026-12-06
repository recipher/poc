# @poc/access

Access, where an Administrator manages Users: a Next.js App (App Router) with a server, whose pages are all client components, but for the `/users` redirect ([ADR 0008](../../docs/adr/0008-access-is-a-nextjs-app-with-a-server-and-pages-rendered-in-the-browser.md)). It runs the same contract as every App, through `@poc/frame`'s and `@poc/auth`'s Next adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)).

**On a personal stage, Access manages the shared dev tenant's Users**: blocking one blocks them for every developer ([docs/development.md](../../docs/development.md)).

## Wiring

- `proxy.ts` is `proxySteps(isolationStep(), auth.step, frameStep(frame))`: Isolation, then sign-in, then framing, as in the other Apps' middleware. It runs for every path but Next's own assets, so Access needs no catch-all route.
- The pages are one master-detail page, as in the other Apps: `app/(users)/layout.tsx` holds the list of Users, at `/`, beside the User selected, at `/users/<id>`, or the Invite page, at `/users/new`. Narrow, the list hides whenever the path isn't `/`, and each page beside it has a back arrow to the list. The list's search and page (`?q=&page=`) follow the selection, and `app/users/page.tsx` redirects `/users` to `/`, keeping them. It's the one page rendered on the server, since it only redirects.
- **Inviting is a page, as adding a Worker is**: the list's header links to `/users/new`, whose fixed segment Next matches before `[id]` (an Auth0 User id is never `new`). Once Access creates the User, the page shows the link for them to set their password in place of the form, and Done replaces the history entry with the new User's page, so Back doesn't return to a used form. The link lives only in the page's state: leaving before copying it loses it.
- Pages get data only from the route handlers under `app/api/`, each wrapped in `forAdministrators`. Browser code fetches through `app/lib/api.ts`'s `api`, which on a 401 reloads the document and never settles, so nothing shows an error.
- The Management API is a separate machine-to-machine client, linked as `AccessManagement` (`infra/auth.ts`). Its `domain` is the tenant's canonical one, not `qa`'s custom domain, since a token is for the domain it was got through.

## Owners' Users

Access also makes each Worker's and Account's **Owner** a User, from Worker's and Account's Events ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)). Saving a Worker or Account never waits on Auth0: the User appears about a second later.

- **`AccessSubscriber`** is a Lambda on the stage's Bus, filtered on Worker's and Account's sources, declared in `infra/access.ts` on stages with Auth0. Its module, `subscriber.ts`, is `ownersHandler` from `app/lib/owners.server.ts`, built on `@poc/events`' database-less `eventHandler`: Access keeps no state and no database. It's linked to `AccessManagement`, runs one at a time (reserved concurrency 1), since the Management API's rate limits are low, and an Event that fails for good lands in `AccessFailedEvents`, kept 14 days.
- **On a Worker or Account `added` or `changed`**, it looks the Owner's email (the Worker's `email`, or the Account's `ownerEmail`) up with the Management API's lookup by email (`users-by-email`, always current, unlike search). If any User has it, it does nothing: an existing User is never renamed, unblocked, given a password or roles. Otherwise it creates one in the default database connection, with no roles, and with the Worker's name, or no name for an Account's Owner, so Auth0 uses their email. One person owning several Accounts, and perhaps a Worker too, is one User. `archived` and `restored` do nothing, nor does an Account Event with no `ownerEmail` (missing from Account one deploy behind, null for an Account written before it had one).
- **A 409 on create** (a duplicate Event got there first) counts as success. **A 429, or any other refusal, throws**, so Lambda, then EventBridge, retries the Event. Duplicate and stale Events at worst look a User up again.
- **Which tenant** is `ownersHandler`'s `tenant` option, from `OWNER_TENANT`, which `infra/access.ts` sets with Impersonation's rule (`sharesDevTenant` in `infra/auth.ts`). On the dev tenant, every stage but `qa`, a new Owner is created verified (`email_verified: true`, `verify_email: false`) with the `OwnerDefaultPassword` secret as their password, so a developer can sign in as them at once ([docs/development.md](../../docs/development.md#owners-on-the-dev-tenant)). **On `qa` it makes no Users yet**: they'll need Auth0's Change Password email to set a password.
- **Its tests** send an EventBridge envelope to `ownersHandler` and check what `testing/auth0.ts`'s fake Auth0 tenant, behind `fetch`, then holds.

## Things the code won't tell you

- **`ThemeScript` and `BridgeFallback` must stay in the server root layout.** React warns about a script a client component creates.
- **The root layout calls `connection()`** so that `SHELL_URL` is read per request, not at build.
- **Next's `useParams` gives the User's id still encoded**, so `app/lib/search.ts`'s `userIdOf` decodes it.
- **Who is an Administrator is decided in one place**, `app/lib/administrator.ts`, which the root layout and `forAdministrators` both ask. The layout renders `@poc/chrome`'s "Not permitted" panel for a User who isn't one, for when Access's Session and the Shell's disagree.
- **The list comes from Auth0's user search, which is eventually consistent**: a change reaches it a moment later. So Block writes the User into the cached list rather than refetching it, and a search made straight after a change may still show the old state. A User's own page fetches them by id, which is always current. Auth0 also gives someone created without a name their email as one, which Access shows as no name.
- **Blocking takes effect at the User's next sign-in**, within an hour; their current Session continues. A User's page has Block and Unblock in its header, as a Worker's has Archive and Restore. Block asks to confirm in a dialog, as Archive does, which says when it takes effect, stays open reading "Blocking…" while Access blocks them, with Cancel disabled, and shows any error. Unblock is quick to undo, so it acts at once, as Restore does, with any error under the header. An Administrator can't block themselves: on their own page Block's dialog says so in place of the confirmation, with only Close, and Access's API refuses it anyway.
- **An invitation's link stays selectable**, since a frame may not be allowed the clipboard. Inviting an existing email creates nothing.
- **`openNextVersion` is pinned** (`infra/access.ts` says why).
- **`next.config.ts` reads `distDir` from `NEXT_DIST_DIR`**, since a `next dev` locks its own and the e2e suite runs others beside `sst dev`'s.
- **`typecheck` runs `next typegen` first.**
- **Unit tests cover Access's own logic, pages and components**; the adapters' are in `@poc/frame` and `@poc/auth`, and e2e covers the rest. Pages and components render in jsdom against `testing/`'s stand-ins: `next.tsx` for `next/navigation` and `next/link`, `api.ts` for Access's own `/api/*`, and `render.tsx` for the providers the root layout gives them. Server code's tests run on Node (`// @vitest-environment node`).
