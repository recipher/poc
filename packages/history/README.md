# @poc/history

History: every **Change** to an App’s records, kept insert-only in one `history` table in the App’s own database and written in the write’s own transaction ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)). It exports the table’s migrations, `addChange`, and `readHistory` (`src/index.ts`), depending only on `@poc/db` so any App — External Apps included — keeps History without `@poc/events` ([ADR 0027](../../docs/adr/0027-history-is-a-package-of-its-own-with-an-open-record-kind.md)). The UI tab is `ChangesTab` in `@poc/ui`.

It isn’t on `@poc/frame`’s contract list ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)): a vendored snapshot may drift from the platform’s, and each App’s History is its own.

## The kind of record

`record` is a `RecordKind`, a plain string the App chooses for each kind of record it keeps History for (`worker`, `account`, `holiday`, …). A new kind of record needs no new table and no change here. **Keep a name once it’s used**: a record’s History is read back by it.

## The table

An App adds `historyMigration`, then `historyReasonMigration`, to its own migrations list under names of its own (`src/migration.ts`), and `historyRemovedKindMigration` after them if it writes `removed` Changes. A change to History’s shape is a new, expand-only migration beside them ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

- **It starts no record’s History**: an App whose records predate History gives each a `started` Change by System in a migration of its own.
- **`reason`** explains why a Change was made when its Author alone doesn’t, such as `Email change` by System ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). `readHistory` reads the column through the row as JSON, so a table without it (such as an External App that hasn’t added `historyReasonMigration`) reads as having no reasons; only `addChange` given a `reason` needs the column.
- **`removed`** is for a record taken out of use but kept rather than deleted (e.g. a Milestone dropped by a later Schedule version); the table’s `kind` check refuses it until `historyRemovedKindMigration` has run.
- `@poc/db`’s role step lets `<app>_app` insert into and select from `history`, never update or delete.

## Adding a Change

Every write that changes a record adds exactly one Change inside the write’s transaction so a rollback loses both. Apps with Events pass theirs to `writeAndAnnounce` or `recordAndAnnounce` (`@poc/events/server`); an App without Events calls `addChange` directly with `after` from `RETURNING`.

- `addChange` keeps only changed fields (never bookkeeping columns `id`, `version`, `created_*`, `updated_*`) and resolves to the Change’s `before` for an Event to carry ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)).
- With `whole: true` it keeps every field of `after` in both `before` and `after`, for records whose whole state is the evidence, such as Time’s Timesheet day ([ADR 0080](../../docs/adr/0080-a-timesheet-correction-is-a-change-after-the-days-missing-line-with-a-reason-kept-in-history.md)).
- A no-op write adds nothing. A second Change at the same `version` of a record is refused.

## Reading a History

`readHistory` pages one record’s History newest first (by `version`), clamping a page past the end to the last. Each App reads it through its data factory, never in a loader. Given `records`, it merges several records’ Histories into one page (newest first by time, then Change id, so Changes from one transaction stay ordered).

## Tests

They run against Postgres on a stand-in App whose only table is `history` (`test/fixture.ts`), so `npm test` needs Docker.
