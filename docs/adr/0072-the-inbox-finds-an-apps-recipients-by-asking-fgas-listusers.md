# The Inbox finds an App's recipients by asking FGA's ListUsers

Time tells **Approvers** of a request for **Leave**, and a **Worker** of what others do to their **Time off**. Until now every **Notification** went to someone an **Event** named: a record's **Owner** by the email on it, or the **Administrator** who started a **Sync** by its `by` ([0019](./0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)). Time off names nobody: who approves a **Worker**'s Leave is derived in FGA from the **Worker**'s **Account** ([0071](./0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)), and Time keeps no **Copy** of who holds those relations. So **`InboxSubscriber` hears `Time off added` and `Time off changed` and asks FGA's ListUsers, live, whom to tell**, through a read-only Auth0 FGA client of its own, `inbox`, linked to it alone as `InboxFga`. Time triggers no Novu ([0020](./0020-notifications-go-through-novu-cloud-in-the-eu.md)) and puts no recipient in its Events.

- **A request needs you**: only when Time off arrives as Requested, to every User ListUsers gives for `account_approver` on `worker:<id>`, less the **Worker** (ListUsers for `owner` there) and the **Author**. If that's nobody, to every `administrator` of `platform:poc`, less the same, instead and never as well, so an **Administrator** hears of a request only when the **Worker** has no other Approver.
- **The Worker** (`owner` on `worker:<id>`) is told of every **Change** another User makes to their Time off: recorded for them, approved, declined, cancelled, corrected, ended. Never their own, nor **System**'s, for which FGA isn't asked at all. A typed `reason` goes in the body, cut to 256 characters. An `owner` is an email, so a Worker with no User yet has theirs wait under it ([0021](./0021-novu-knows-a-user-by-their-lowercased-email.md)).
- **Asked with `HIGHER_CONSISTENCY`**, within 2 s and one retry (`@poc/fga`'s `fgaUserLister`). FGA's silence throws `FgaUnavailable`: the Event fails and is retried from `InboxEvents`, then kept in `InboxFailedEvents` ([0048](./0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), never sent to nobody.
- **Its own client**, made by hand in the dashboard as every Auth0 FGA client is ([0039](./0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md)), with Read and query only, so it can be rotated or revoked apart from the platform's `reader`. Under `sst dev` it's the local OpenFGA's store, as `Fga` is.
- **The Event carries the Type's name**, `typeName` on its detail, added to `@poc/events` additively, since the Inbox has no database and keeps no Copy of **Types**. Missing, it's worded "time off".
- **One workflow, `time-off`**, In-app on and Email off until a User chooses ([0032](./0032-notification-preferences-live-in-novu-one-workflow-per-app.md)): Time `notifies`, so it's a folder in the Inbox and a row on Settings' Notifications tab. Its rule takes `Time off added` and `Time off changed` from `poc.time` only, so `Time off announced` and a **Type**'s Events never reach it.

## Considered Options

- **Time putting recipients' emails in its Events**: Time would ask ListUsers itself at the write, inside or after its transaction, and every Event would carry personal data that its other listeners (the Nudge forwarder, a later Copy) don't need. The list would be fixed at the write, and Time would need to know the fallback to Administrators, which is about telling, not about Time off.
- **Time triggering Novu itself**: Time would hold Novu's keys and workflows, the Inbox would no longer be the one place Notifications are made ([0019](./0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md), [0020](./0020-notifications-go-through-novu-cloud-in-the-eu.md)), and an External App could tell anyone anything.
- **A Copy of Approvers in the Inbox**: it has no database, and Worker and Account would have to announce every Account role change for a list FGA already answers.
- **Sharing the platform's `reader` client**: one fewer secret, but rotating it would touch every server at once, and the Inbox is the first server to ask ListUsers.

## Consequences

- Who is told follows FGA at the moment the Event is handled, not at the write: a Worker who moved Account in between has their request told to the new Account's Approvers.
- Each Time off Event costs up to three ListUsers calls; System's cost none. Auth0 FGA's rate limits count them with every other query on the store.
- An Approver's Notification stays after someone else decides the request: Time's page shows who did.
- Setting up `qa` or production gains a seventh client, `inbox`, and its two secrets, `FgaInboxClientId` and `FgaInboxClientSecret` (`docs/development.md`, "A stage's FGA").
- Time must send `typeName` on its Time off Events for the wording to name the Type.
