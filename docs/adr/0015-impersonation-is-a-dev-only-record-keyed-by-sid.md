# Impersonation is a dev-only record keyed by `sid`, which every package's middleware reads

In local development an **Administrator** needs to see the product as another **User** sees it, without knowing their password. Every package keeps its own stateless Session cookie, built from its own ID token ([0004](./0004-each-package-signs-in-as-its-own-auth0-client.md)), so there's no one Session to rewrite: changing the Shell's cookie would leave every **App** reading data, and checking roles, as the **Impersonator**.

So **Impersonation** is a record keyed by the Session's `sid`, as sign-out is ([0005](./0005-sign-out-is-recorded-server-side-by-sid.md)). It holds the **Impersonated User** (`sub`, name, email, roles), as they were when it started (_superseded by [0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md) and [0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md): it holds no roles, and FGA answers for the Impersonated User by email, live_). Every package's auth middleware, having checked the sign-out record, reads this one too, and hands on the Impersonated User in place of its cookie's. The Impersonator's User goes with it, for the header. Nothing about it crosses `@poc/frame`, and no package vouches for a User to another.

- **Dev only, twice over.** The record is honoured only on a dev server (`sst dev` or **Isolation**), as `POC_ISOLATED` is, and only when `POC_IMPERSONATE` lists the email addresses that may be impersonated. A production build ignores both, so `qa` never has it.
- **Its own table and Auth0 client, off `qa`.** The record is its own DynamoDB table, `ImpersonationTable`, linked as `ImpersonationRecord` to the Shell and every App (the Shell may start and end Impersonations in it, and every App may only read it, as with the sign-out record), with entries expiring after Auth0's absolute session lifetime. The Shell and Isolated Apps look up the listed Users with one read-only Management API client of their own (`read:users`, `read:roles`), separate from Access's (_superseded by [0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md) and [0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md): `read:users` alone, since there are no roles to read_). Neither exists on `qa`, and a package without the link doesn't offer Impersonation.
- **Started and ended from the user menu** of the Shell, or of an Isolated App, which signs itself out too ([0006](./0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)). Starting needs an Administrator's own Session cookie, and lands on the Shell's `/` (an Isolated App's own `/`), since the current Location may be one the Impersonated User can't see. Switching back needs only an Impersonation to end, since the Impersonated User may not be an Administrator, and stays on the current Location. While impersonating, the menu offers only switching back: no sign-out, and no second Impersonation.
- **It ends with the Session.** Keyed by `sid`, it can't outlive a sign-out or expiry; the next sign-in starts as the Impersonator.

## Considered Options

- **Rewrite only the Shell's cookie**: the Shell's header would change, but each App learns its User from its own cookie, so loaders and role checks would still be the Impersonator's.
- **Rewrite every package's cookie**: each package would have to mint a Session for a User Auth0 never signed in, and the Impersonation would outlive nothing in particular.
- **Reuse `SignOutRecord`**: no new table, but it would mix live Impersonations into a record of ended Sessions.
- **Look Users up through Access's Management API client**: no new Auth0 client, but only Access may call it, and the Shell would depend on Access being up.
- **The variable carries names and roles too**: no lookup, but roles would drift from the tenant's, and Administrator gating wouldn't behave as it does for the User.

## Consequences

- Every request on a dev server costs a second DynamoDB read.
- The Impersonated User is the **Author** of whatever is done during the Impersonation.
- _Superseded by [0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md) and [0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md): FGA answers for the Impersonated User live, so a change to their permissions applies during the Impersonation. Kept as written:_ The Impersonated User's roles are fixed when it starts, as a real Session's are at sign-in. Only Users in the dev tenant can be impersonated; the dialog shows a listed email that isn't there, is blocked, or is the Impersonator's own, disabled with the reason.
- The offline e2e suite doesn't cover it: its stub doesn't answer the Management API.
- An **External App** reads the record, and reuses the lookup client, through names and credentials the platform publishes to SSM off `qa`, with the same read-only grant ([0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)).
