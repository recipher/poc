# An External App whose records others copy announces them through an outbox

Holidays publishes `Sync finished` once, after its commit, and only logs a failure ([0028](./0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)): a lost Event costs a **Notification**. Entities' **Legal Entity** Events fill Account's **Copy**, and a lost one would leave that Copy stale for good, breaking [0014](./0014-apps-share-data-by-events-into-copies.md)'s guarantee. So an **External App** that other Apps keep Copies of announces exactly as a Platform App does: each write adds its Event to the App's `outbox` in the same transaction as the write and its **History**, the request drains it after the commit, and an `<App>OutboxSweep` in the External App's own SST app publishes what a drain left behind, on a schedule that follows whether the External App's own cluster can pause ([0026](./0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)). The outbox, drain and sweep come from the vendored `@poc/events/server`, as the shapes already do.

## Considered Options

- **Publishing once after the commit, as Holidays does**: no outbox table or sweep, but a failed publish loses the Event for good and nothing resyncs it except the next write to the same record.
