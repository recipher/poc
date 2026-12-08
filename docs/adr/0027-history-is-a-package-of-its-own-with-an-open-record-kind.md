# History is a package of its own, with an open record kind

[0018](./0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md) shares History's table, helper and Changes tab rather than copying them into each **App**. The helper lived in `@poc/events/server`, with the kind of record a closed `"worker" | "account"`. An **External App** that keeps History (Holidays) would then vendor all of `@poc/events` (EventBridge, the outbox, Copies) for one helper, and need a platform change to name its own kind of record. So History's migration, `addChange` and `readHistory` move into a package of their own, `@poc/history`, depending only on `@poc/db`, and the kind of record is a string the App chooses. `@poc/events` keeps using it beside `writeAndAnnounce`. Like `@poc/db`, it isn't contract ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)) and may drift in a vendored snapshot.

## Considered Options

- **Vendoring `@poc/events` and widening `RecordKind`**: no split, but every External App's record kind becomes a platform change, and each carries Event machinery it may not use.
- **Copying History into the External App**: what 0018 ruled out; the shapes would drift, and the Changes tab reads one shape.
