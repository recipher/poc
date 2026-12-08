# Novu knows a User by their lowercased email

A **Notification** goes to an **Owner**, and records know an Owner only by email ([0017](./0017-access-makes-owners-users-from-events.md)). **Novu's subscriber id is that email, trimmed and lowercased.** `InboxSubscriber` triggers straight from the **Event** with `to: { subscriberId }` and nothing else, without asking Auth0 whether the Owner has a **User** yet. In the browser, the HMAC that opens a User's Inbox session ([0020](./0020-notifications-go-through-novu-cloud-in-the-eu.md)) is made on a server from the email of the Session's User, or of the **Impersonated User** during an **Impersonation**. Everywhere the email is a key (triggering, hashing, and comparing the Owner with the **Author**), it's normalised the same way, because records keep emails as typed and Auth0 keeps them lowercased.

**Whoever is told is matched to the Author by email.** The Owner has no Auth0 `user_id` to compare, so "unless they are the Author" compares the Author's `email` with the Owner's. **System** is still recognised by its `id`, not by its empty email.

## Considered Options

- **The Auth0 `user_id`**: stable across email changes, but `InboxSubscriber` would have to resolve every email to one. That needs either a second Management API client or Access sending the id back, and it would race Access's upsert, which makes the User at the same moment from the same Event.
- **Subscriber profiles in Novu** (name, email, kept in sync): nothing in-app reads them. Novu's per-subscriber preferences, if a Preferences App later uses them, hang on the id, not on the profile.

## Consequences

- A Notification to someone with no User yet waits in Novu under their email. They see it on first sign-in if that's within the 30 days Novu keeps it. It still waits if Access never makes the User.
- A User who changes their email through **Settings**' **Email change** ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)) keeps being told: `Email changed` moves their records to the new email, and the Inbox creates the new subscriber with the old one's **Notification preferences**. Novu can't rename a subscriber, so the Notifications they already had stay with the old email, out of sight, as Settings warns them before they confirm. An email changed in Auth0 itself, outside Settings, still moves nothing.
- A Session with no email gets no Notifications.
- Switching to another id later means moving every Novu subscriber and their Notifications.
