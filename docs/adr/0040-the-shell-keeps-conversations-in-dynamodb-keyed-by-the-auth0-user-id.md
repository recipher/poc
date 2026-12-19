# The Shell keeps Conversations in DynamoDB, keyed by the Auth0 user id

The **Assistant** lives in the **Shell**: the panel is the Shell's, and the Shell's server streams each reply from Bedrock. Its **Conversations** need a home, and the Shell has no database and sits outside the VPC on purpose ([0037](./0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). So **the Shell owns a DynamoDB table of Conversations, which only the Shell's server reads or writes.** It's the Shell's own store, as each App owns its database ([0010](./0010-each-app-owns-its-database.md)), but it isn't Postgres. DynamoDB's endpoint is public and authenticated by IAM, so the Shell stays out of the VPC. Reads and writes are synchronous, and nothing pauses, so the panel never waits out a resuming Aurora cluster.

**A Conversation is keyed by the User's Auth0 `user_id` (the Session's `sub`), never their email.** It's the first store to do so. Every other store keys by email, and an **Email change** has to move those keys ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). Conversations have nothing to move, and need no subscriber for `Email changed`.

**A Conversation is kept for 90 days after its last message.** A daily job, `AssistantExpiry`, deletes each one past them with everything in it, and the store treats one as gone from the moment they're over, so a late run never shows one. It isn't DynamoDB's TTL, which is per item and would need every message's expiry rewritten on each send. The job may only read and delete: it finds the Conversations across every User by scanning the `byUpdated` index, which holds nothing else. The 90 days is a setting, and can change.

Locally, `npm test` and e2e use DynamoDB Local, a service in `@poc/db`'s Docker Compose file.

## Considered Options

- **The Shell joins the VPC and gets its own Aurora database**: it keeps to Postgres, but all of the Shell's traffic to Auth0, Novu, FGA, the Bus and Bedrock would then go through the stage's one NAT instance. The first panel open after an idle spell would also wait about 15 s for the cluster to resume.
- **A separate Assistant backend owning Aurora in the VPC**: closest to 0010's letter. But the Shell would read it through a synchronous IAM-authenticated invoke and write to it over the Bus, which adds more moving parts and eventually-consistent writes, and reads would still wait for the cluster to resume.
- **The Aurora Data API from the Shell, outside the VPC**: Postgres over HTTPS, but there's no Data API locally, so there would be two database drivers.
