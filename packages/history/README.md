# @poc/history

History: every **Change** to an App's records, kept insert-only in one `history` table in the App's own database and written in the write's own transaction ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)). It holds the table's migrations, `addChange`, which adds a Change, and `readHistory`, which pages a record's History (`src/index.ts`). It depends only on `@poc/db`, so an App, External Apps included, keeps History without `@poc/events` ([ADR 0027](../../docs/adr/0027-history-is-a-package-of-its-own-with-an-open-record-kind.md)). The tab that shows it is `ChangesTab` in `@poc/ui`.

It isn't on `@poc/frame`'s contract list ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)): a vendored snapshot may drift from the platform's, and each App's History is its own.

## The kind of record

`record` is a `RecordKind`, a plain string the App chooses for each kind of record it keeps History for: Worker's `worker`, Account's `account`, Holidays' `holiday`. A new kind of record needs no new table and no change here. **Keep a name once it's used**: a record's History is read back by it.

## The table

An App adds `historyMigration`, then `historyReasonMigration`, to its own migrations list under names of its own (see the doc comments in `src/migration.ts`), and `historyRemovedKindMigration` after them if it adds `removed` Changes. A change to History's shape is a new, expand-only migration beside them.

- **It starts no record's History**: an App whose records exist before it gives each a `started` Change by System in a migration of its own, as Worker's and Account's did.
- **`reason`** says why a Change was made when its Author alone doesn't, such as `Email change` for an Owner email System moved on `Email changed` ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). `readHistory` reads the column through the row as JSON, so a History without it, such as an External App's that hasn't added it, reads as having no reasons: only `addChange` given a `reason` needs the column.
- **`removed`** is a Change to a record a write took out but kept, marked so and never deleted, such as a Milestone a later Schedule version drops from Track's Pay run. The table's check on `kind` refuses it until `historyRemovedKindMigration` has run.
- `@poc/db`'s role step lets `<app>_app` insert into and select from `history`, never update or delete it.

## Adding a Change

Every write that changes a record adds exactly one Change, in its own transaction, so a rollback loses both. Worker and Account hand theirs to `writeAndAnnounce` (`@poc/events/server`), which calls `addChange` beside the Event it announces; a write with several Changes calls `recordAndAnnounce` for each. An App with no Events calls `addChange(trx, { record, kind, by, before, after })` itself, inside the write's transaction, with `after` the row the write returned (`RETURNING`):

- `before` is the whole record as it was (`null` for one just added) and `after` the whole row, whose `id` and `version` say which record and version the Change is to.
- `addChange` keeps only the fields whose values differ, never the bookkeeping ones (`id`, `version`, `created_*`, `updated_*`), and resolves to the Change's `before` for an Event to carry ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)).
- With `whole: true` it keeps every field of `after` in both `before` and `after`, changed or not, for a record whose whole state is the evidence, such as Time's Timesheet day ([ADR 0080](../../docs/adr/0080-a-timesheet-correction-is-a-change-after-the-days-missing-line-with-a-reason-kept-in-history.md)).
- A no-op write adds nothing. A second Change at the same `version` of a record is refused.

## Reading a History

`readHistory` pages one record's History newest first (by `version`), a page past the end showing the last, as the lists' do. Each App reads it through its data factory, never in a loader.

Given `records`, a list of `{ record, id }`, it reads several records' Histories as one page instead, such as a record's and those of the records that hang from it: newest first by time, then by Change id, so the Changes one transaction made come newest first too. Each Change it returns says which record it's to, in `record` and `recordId`.

## Tests

They run against Postgres, on a stand-in App whose only table is `history` (`test/fixture.ts`), so they need Docker, as `npm test` does.
