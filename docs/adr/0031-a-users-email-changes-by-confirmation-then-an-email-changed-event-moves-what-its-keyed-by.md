# A User's email changes by confirmation, then an Email changed Event moves what it keys

A **User**'s email is a key in three places. It is a Worker's own `email` and an Account's `ownerEmail` ([0017](./0017-access-makes-owners-users-from-events.md)), and it is Novu's subscriber id ([0021](./0021-novu-knows-a-user-by-their-lowercased-email.md)). Both of those ADRs accepted that changing an email in Auth0 would cut a User off from their records and **Notifications**, because nothing in the product could change one. **Settings** now can. So **an Email change takes effect only once confirmed, and then Settings announces an `Email changed` Event, with the old and new emails, which moves everything keyed by the old one.** Every key stays an email.

**Nothing changes until the User confirms.** Starting an Email change needs a sign-in within the last 5 minutes. It is refused for an email another User already has. Settings keeps it as pending in its own database ([0010](./0010-each-app-owns-its-database.md)) and emails a link to the new address, through a critical Novu workflow that no **Notification preference** can turn off. The link works for a day, and only for the same User, signed in. A newer change replaces a pending one. Following the link first updates Auth0, setting the new email and marking it verified. It then records the change as confirmed and writes `Email changed` to Settings' outbox, both in one transaction, so the Event goes out as reliably as Worker's and Account's do ([0014](./0014-apps-share-data-by-events-into-copies.md)). If that commit fails, following the link again finds Auth0 already changed and commits.

**Then the User's Session ends everywhere** (by `sid`, [0005](./0005-sign-out-is-recorded-server-side-by-sid.md)), because its claims and the Inbox's HMAC carry the old email. Their old address is told, through another critical workflow.

**Each App moves its own keys.** Worker and Account rewrite every Worker `email` and Account `ownerEmail` that matches the old email, trimmed and lowercased, as **Changes** whose **Author** is **System**. Otherwise `InboxSubscriber` would compare a User's new email with the old Owner email and tell the old address it no longer owns the record. The Inbox creates the new Novu subscriber and copies the old one's Notification preferences to it. Novu can't rename a subscriber, so the old subscriber and its Notifications are left behind, and Settings warns the User of that before they confirm.

**Email changes are offered only on stages with their own tenant** (`qa` and production). Personal stages share the dev tenant's Users, but an Event reaches only one stage's records. A change there would leave every other stage's records on the old email.

## Considered Options

- **Changing only Auth0**, the consequence 0017 and 0021 accepted: the User loses their Worker record, their Accounts and their Notifications.
- **Switching at once, unverified, with Auth0's verification email**: no database, but a typo moves the User's records and subscriber to an address they don't control.
- **Keeping the pending change in Auth0's `app_metadata`** and putting the Event on the Bus directly: no database, but a failed put leaves the records on the old email with nothing to retry it.
- **Re-keying everything on the Auth0 `user_id`**: no Event and nothing to move, but it means migrating Worker, Account and every Novu subscriber. That's still the long-term fix.

## Consequences

- The Inbox's existing Notifications for a User who changes their email stay with the old address.
- A User whose Owner email had no User yet (an Access failure) takes over those records by confirming that address.
- Past **History** keeps the old email in its Authors, since it is insert-only.
