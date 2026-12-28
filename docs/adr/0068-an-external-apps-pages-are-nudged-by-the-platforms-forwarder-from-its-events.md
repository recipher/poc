# An External App's pages are nudged by the platform's forwarder, from its Events

An **Approver** should see a request arrive, and a **Worker** see theirs decided, without reloading, so Time is the first **External App** whose pages hear **Nudges** ([0016](./0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)). The platform's `NudgeForwarder` hears `poc.time` as it hears `poc.worker` and `poc.account`, and turns each **Time off** **Event** into a Nudge on Time's topic (_and, since timesheets, each `Timesheet day changed` too: see [Does saving a Timesheet day announce an Event?](https://github.com/recipher/poc/issues/758); and Track's pages are nudged the same way, from its `poc.track` Events: see [Track Nudges](https://github.com/recipher/poc/issues/1126); and Files' are too, from its `poc.files` Events, about a Transfer or a File request by its id alone: see [ADR 0117](./0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)_). Time only subscribes: `time` joins `nudgingApps`, the platform publishes the server-side Nudge links for `platformLinks()` to rebuild, and `@poc/nudge` joins the vendored packages and `@poc/frame`'s contract list, all additively ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). So no External App ever holds the right to publish to `Realtime`.

- **A Nudge names the Worker, not the Time off**: `{ kind: "worker", id }`, the id read from the Event's `timeOff`, because Team's list and a Worker's page are keyed by Worker. **Type** Events nudge nobody.
- **Team and My time off listen**, and My timesheet and Team's Timesheet tab, for `Timesheet day changed`. Policies and Entitlements don't.
- **Changes to Time's Copies nudge nobody** (a Worker renamed, a calendar changed), unless they make a Time off Event, such as the cancellations when a Worker is **Archived** or a **Recount** that changes a count. Those pages refetch on navigation, as before.

## Considered Options

- **Time's server publishes its own Nudges**, in the write or from `TimeSubscriber`: no wait for the Bus, and Copy changes could nudge too. But an External App would hold IoT publish rights and the publisher links, and could nudge before its write commits.
- **No Nudges, refetching on navigation and when the tab shows**, as Entities and Holidays do: nothing to build, but an Approver's list of requests to decide goes stale while they look at it.

## Consequences

- A Nudge follows the Event, usually a second or two after the write, and is lost if the Event is. The page is then stale until the next change, reconnect or navigation.
- The platform's forwarder must deploy with `poc.time` in its rule before Time's pages hear anything, and changing it means redeploying the stage, since it always runs in AWS.
- The topic is open to any signed-in User of Time and carries Worker ids alone. What each User sees is still decided by the loaders.
- An Isolated Time hears Nudges for its own Time off, which its writes announce on the personal stage's Bus.
