# Page views travel from the Shell's server over the Bus to Service, best-effort and without an outbox

The **Shell** is the only place a **Page view** is seen, but **Service** is the only **App** that reads **Trails**, and only the owner reads an App's database ([0010](./0010-each-app-owns-its-database.md)). So **Service owns the Page view table, and the Shell's server puts each Page view on the stage's Bus as a `Page viewed` Event for Service's subscriber to write.** The Shell's browser side posts batches only to its own server, which takes the Session (`sid`), **User** and **Impersonator** from its own Session rather than from the browser. That works for every User, because the Shell is the one server they're all signed in to: a non-Administrator never signs in to Service ([0004](./0004-each-package-signs-in-as-its-own-auth0-client.md)). A **Bridged Shell** is the Shell's own code on the Shell's origin, so it posts to the same endpoint.

**Losing a Page view is acceptable, so nothing guarantees delivery.** The browser sends with `sendBeacon` and never retries. The Shell's server waits for `PutEvents`, then answers 204 whatever happened, logging failures. There's no outbox, unlike the Events Worker and Account announce ([0014](./0014-apps-share-data-by-events-into-copies.md)), because the Shell has no database to keep one in. Service's subscriber has only EventBridge's own retries, which also cover a paused Aurora cluster resuming in about 15 s, and no dead-letter queue.

**A Session's end travels the same way.** When the Shell's server records a sign-out, and when Settings ends a Session after an **Email change** ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), it puts a `Session ended` Event on the Bus for Service, best-effort too. The sign-out record can't serve, because it keeps an ended `sid` for only 7 days and Trails are kept for 90. A Session with no `Session ended` is shown as live while its last Page view is under Auth0's idle timeout and its first under Auth0's absolute lifetime, and as expired after that. A lost `Session ended` shows as expired.

**A title-only change resends the whole Page view**, with the same browser-made `id` and a higher `revision`, and Service upserts on `id`, keeping the highest `revision`. So the last title wins even when updates arrive out of order.

## Considered Options

- **The Shell owning the table**: no Event and no subscriber, but the Shell's server joins the private subnets and Service could read Trails only through an API on the Shell.
- **The browser posting straight to Service**: no hop through the Shell, but only Administrators have a Service Session.
- **An SQS queue owned by Service**: delivery much like the Bus, but it needs its own local and e2e fake, where the e2e stub already fakes EventBridge and forks each receiving App's subscriber.
- **The Shell's server calling a Service HTTP endpoint**: synchronous, so a Shell request would wait out Aurora resuming.
- **A title-only change as its own record**, joined to its Page view when the Trail is read.

## Consequences

- Service gains a database (`declareAppDatabase("service")`), a Bus subscriber, and a daily job deleting Page views 90 days past `received`, all in the private subnets. The job and the hand-run erasure script use a role that may only `DELETE` from the Page view table, because `service_app` never deletes.
- The Shell's server redacts credential-like parameters (`token`, `code`, `state`, `access_token`, `id_token`) before publishing, so no Event or row ever holds them.
- `Page viewed` and `Session ended` have their shapes in `@poc/events`.
- `Page viewed` is the busiest Event on the Bus, roughly one per Page view per title change, at EventBridge's per-event price.
