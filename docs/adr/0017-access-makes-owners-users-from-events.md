# Access makes Owners' Users from Events

Every **Worker** and **Account** has an **Owner**, a **User** known by their email: a Worker's own `email`, or an Account's `owner_email`. Whoever adds a record, or changes its Owner, expects that person to be able to sign in. So **Access**, the one App with a Management API client, subscribes to Worker's and Account's **Events** ([0014](./0014-apps-share-data-by-events-into-copies.md)) and upserts the Owner's User. Saving a record never waits on Auth0, and never fails because of it.

**Upserting finds the User by email, or creates one, and never changes a User it didn't create.** An Administrator, an Owner of another record or a blocked User stays exactly as they were: not renamed, not unblocked, with the same password. A replaced Owner's User is left alone too, because they may own other records. A new User goes into the `Global` database connection (`@poc/auth`'s `databaseConnection`), the one every package signs in through, with no roles. A Worker's Owner is created with the Worker's name. An Account's Owner is created with none, so Auth0 uses their email.

**Every `added` and `changed` upserts; `archived` and `restored` don't.** Access can't tell whether the email changed, and doesn't need to. Upserting is idempotent, so the at-least-once, unordered delivery of ADR 0014 is safe. A stale Event at worst makes a User for an email that was once the Owner, which its own earlier Event would have done anyway. So Access keeps no **Copy** and no database.

**A new Owner on `qa` is emailed; on the dev tenant they aren't.** On `qa`, a User created this way gets a random password, an unverified email, and Auth0's Change Password email, sent through the Authentication API's `/dbconnections/change_password` only to a User Access created. The User is marked in `app_metadata` from creation until the email is requested, so a retry after a failed request still sends it, and a User Access didn't create never gets one. The template is tenant-wide and also serves "Forgot password", so its wording suits both. On every other stage, which share the dev tenant as Impersonation does ([0015](./0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)), the User is created verified, with the `OwnerDefaultPassword` secret as their password, and gets no email.

**`AccessSubscriber` runs one at a time** (reserved concurrency 1). The Management API's rate limits are low, and a reseed announces dozens of changes at once. A rate-limited call throws, so the Event is retried by Lambda, then by EventBridge.

## Considered Options

- **Calling Auth0 inside the Worker's or Account's write**: the Owner's User would exist the moment the save returned, but Auth0 being slow or down would fail saves. Worker and Account would each need a Management API client.
- **Worker and Account each making their own Owners, from their outboxes**: no new receiver, but two more Management API clients holding the same powers Access already has.
- **Writing the Auth0 `user_id` back onto the record**: an exact link, but it needs Access to call back into, or announce to, the Apps that own the records. The email is enough until authorization needs more.
- **Skipping records whose Author is System**: no seeded Owners in the dev tenant, but then nobody could sign in as a seeded Owner once authorization arrives.

## Consequences

- An Owner's User appears about a second after the save, later if Auth0 refuses. An Event that fails for good lands in `AccessFailedEvents`, and that Owner has no User until the record next changes.
- Records that existed before this change get an Owner's User only when they next change. A reseed changes every seeded row.
- A User changes their email through **Settings**' **Email change** ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)): once they confirm it, `Email changed` moves every Worker `email` and Account `owner_email` on the old email to the new one, so they keep their records. Access then upserts the new email, finds the confirmed User, and changes nothing. Only an email changed in Auth0 itself, outside Settings, still leaves the Owner's records on the old one.
- Access upserts more than Owners now, under the same rules and unnamed: each **Account member** ([0062](./0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)), and, from Entities' Events, each **Operations team member** ([0109](./0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)) and **Payroll provider member** ([0110](./0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)).
