# Notification preferences live in Novu, one workflow per App

A **User** chooses, for each **App** they get **Notifications** from and each **Channel** (In-app, Email), whether they are told. **These Notification preferences are Novu's own per-subscriber, per-workflow, per-channel preferences**, so Novu applies them when a Notification is triggered and `InboxSubscriber` doesn't change. Novu sets preferences per workflow, so **each App has its own workflow**: `record-changed` splits into `worker-changed` and `account-changed`, beside `holidays-sync-finished`. The split happens by expand and contract: the new workflows first, then the triggers, then removing the old workflow. Settings reads and saves the preferences in the browser through Novu's subscriber-session API, with the same server-made HMAC as the Inbox ([0021](./0021-novu-knows-a-user-by-their-lowercased-email.md)), so it never holds Novu's secret key.

**Email goes through Novu too, by Amazon SES in `eu-west-2`.** Novu ignores any preference for a Channel the workflow has no step for. So every workflow gets an email step now, for an Email column that is live rather than a placeholder. Locally and in e2e the Docker Novu ([0022](./0022-local-dev-and-e2e-run-novu-in-docker.md)) sends to Mailpit. Until a User chooses, In-app is on and Email off. Nothing is mandatory except the critical workflows for an Email change ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), which Novu never shows as a preference.

## Considered Options

- **Preferences in a Settings database**: they would be ours, apart from Novu. But `InboxSubscriber` would need a **Copy** of them, kept by **Events**, and would have to check it before every trigger, doing work Novu already does.
- **One preference per kind of Notification** ("changes to my Worker record", "I became an Owner"): finer than the Inbox's folders, which group Notifications by App, and it would mean a workflow per kind.
- **An Email column shown disabled until email ships**: no email work now, but nothing to choose yet.
