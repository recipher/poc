# An Owner's Email change can be asked for from their record, and Settings starts it from an Event

Editing a **Worker**'s or **Account**'s Owner email used to mean one thing: a new **Owner**, whose **User** Access upserts ([0017](./0017-access-makes-owners-users-from-events.md)). It is just as often the same person at a new address. Fixing that by changing the Owner would cut them off from their other records and their **Notifications**. So **whoever may change the email on a record (`can_change_owner` on an Account, `can_change_email` on a Worker) is asked, on saving a different email, whether it's a New Owner or the Same person, and Same person starts an Email change for the User, confirmed only by them, as in Settings ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)).** It's offered only where Email change is, on `qa` and production. Elsewhere, saving makes a New Owner.

**The record's App asks, and Settings starts it.** The pending change belongs in Settings' database, keyed by the User's Auth0 `user_id`, and checking an email against Auth0 needs Settings' Auth0 access. Worker and Account have neither. So saving Same person keeps the record's email as it was, saves its other fields, and writes `Email change requested` (the record, the old and new emails, and the **Author** who asked) to the App's outbox ([0014](./0014-apps-share-data-by-events-into-copies.md)). The request isn't a **Change** and leaves no **History**. Settings receives it and trusts its source, since only Worker's and Account's outboxes announce it, after asking FGA. It finds the User by the old email and starts a pending change, as its own form does, replacing any pending one. It emails the link to the new address and tells the old one, and both emails, and the User's Settings, say who asked. Confirming is unchanged: `Email changed` moves every record the User owns.

**The asker needs no recent sign-in.** Settings asks the User for one to protect their own sign-in. Here, the change can't take effect unless the User, signed in as themselves, follows a link sent to the new address. An asker who puts in an address they control gets the link but can't confirm it.

**Settings refuses what it can't start, and the asker is told through the Inbox.** It refuses if the new email is malformed or another User has it, if no User or more than one has the old email, or if the User has never signed in, because they couldn't confirm it. For an address that was never right, New Owner is the fix. Settings announces `Email change refused`, with the reason, and the Inbox makes it a **Notification** to the asker ([0019](./0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)).

## Considered Options

- **Worker and Account calling Settings' server directly**: the dialog could show a refusal at once, but it's a new, synchronous dependency between Apps, and saves would fail while Settings is down.
- **Changing Auth0 straight away, on the asker's word**: no confirmation, but a mistyped address would move a User's records and Notifications to an address they don't control, which is what 0031 rejected.
- **Skipping confirmation for a User who has never signed in**: it would fix a mistyped address in one step, but it adds a second rule for who confirms, and New Owner already fixes that.
- **Showing the pending change on the record**: it would need Settings to announce every start, cancellation, expiry and replacement, and Worker and Account to keep a **Copy** of them. A toast on saving, and the pending change in the User's Settings, are enough.

## Consequences

- Asking about one record moves every Worker and Account the User owns, including ones the asker can't see. The dialog says so.
- The asker isn't told when the User confirms. The record shows the new email once `Email changed` has moved it.
