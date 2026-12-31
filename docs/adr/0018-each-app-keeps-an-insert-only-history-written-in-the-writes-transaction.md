# Each App keeps an insert-only History, written in the write's transaction

Users need to see every **Change** to a **Worker** or **Account**: who made it, when, and what it did. So each publishing **App** keeps one generic `history` table in its own database ([0010](./0010-each-app-owns-its-database.md)), whatever kind of record a Change is to, and every write that alters a record adds its Change there **in the same transaction** that bumps its `version` and adds its **Event** to the outbox ([0014](./0014-apps-share-data-by-events-into-copies.md)). A write that rolls back leaves no Change, and a write that commits always has exactly one.

- **One table per App, the same shape in each.** A Change names its kind of record (`worker`, `account`) and its id, the record's `version` after the write (unique per record), its kind (`added`, `edited`, `archived`, `restored`, or `started` for the start of a History: `edited`, not an Event's `changed`, so "a Change of kind `changed`" never comes up), its **Author** and the time. A new kind of record needs no new table. The table's shape, the helper that writes it and the Changes tab are written once and shared, not copied into each App. No App reads another's `history`.
- **Only what changed, as JSON.** `before` and `after` hold just the fields that changed. An added record, and a History's start, have no `before` and the whole record as `after`. Bookkeeping fields (`version`, `created_*`, `updated_*`) are never among them: they're the Change's own. Like an Event's shape, a Change's only expands ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), and the tab shows a field it doesn't know by its raw value.
- **Insert-only.** `<app>_app` may insert into `history` but never update or delete it, so History is kept for good, Archived records included.
- **Written by App code through one shared helper**, beside `writeAndAnnounce`, which already knows the write's kind and Author. The reseed off production writes Changes too, by **System**, as it announces Events.
- **Records that existed first** get a starting Change by **System**, written by the migration that creates `history`, holding their state then.

## Considered Options

- **Building History from Events**, in a subscriber or a separate audit App: Events arrive late, out of turn, twice, or never (they land in the failure queue), so the History would be neither complete nor ordered.
- **A Postgres trigger on each table**: no code path could skip it, but it would have to infer the kind and Author from the row, and its logic would live in frozen migrations, so every fix would be another migration and none of it tested like the rest.
- **A History table per kind of record**: typed columns, but a new table, migration and grant for each new kind of record.
- **The whole record on both sides**, diffed when read: more to store, and the diffing moves into every reader.

## Consequences

- `history` only grows. Nothing prunes it.
- A Change shows a Worker's Account by its name as Worker's **Copy** knows it now, not as it was then.
- Any new write path must use the shared helper, or its writes go unrecorded: each write path's tests check it leaves exactly one Change.
- During the deploy that adds `history`, the server one deploy behind, which doesn't know it, still serves, and its writes go unrecorded: migrations run before the new server ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). So "exactly one Change per committed write" holds from that deploy on.
- Track's Milestones hold one thing no Change records: their **Parties**. They're part of the plan the **Schedule** gives, not of the **Milestone**'s progress, so storing new ones for a **Milestone** nothing else changes, or filling in those of one stored without them, adds no Change to it and leaves its `version` alone, and nothing looks edited when nobody edited it.
