# @poc/history

History: every **Change** to an App's records, kept insert-only in one `history` table in the App's own database and written in the write's own transaction ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)). Its migration, the helper that adds a Change and the reader that pages a record's History. It depends only on `@poc/db`, so an App, External Apps included, keeps History without `@poc/events` ([ADR 0027](../../docs/adr/0027-history-is-a-package-of-its-own-with-an-open-record-kind.md)). The tab that shows it is `ChangesTab` in `@poc/ui`.

It isn't on `@poc/frame`'s contract list ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)): a vendored snapshot may drift from the platform's, and each App's History is its own.

## Exports

From **`@poc/history`**, server-side only:

- `historyMigration`, the migration that creates `history`, and `historyReasonMigration`, which adds its `reason`, for an App's own migrations list. See [The table](#the-table).
- `addChange(trx, { record, kind, by, reason?, before, after })`, which adds a write's Change to its record's History in the write's own transaction and resolves to the Change's `before`. See [Adding a Change](#adding-a-change).
- `readHistory(db, { record, id, page, size })`, a page of one record's History, newest first, as a `ChangesPage`: `{ changes, page, pages }`.
- Types: `Change` (`{ id, kind, version, by, at, before, after, reason? }`), `ChangeKind` (`added`, `edited`, `archived`, `restored` or `started`), `ChangeFields`, `ChangesPage`, `NewChange` (what `addChange` takes), `WrittenRecord`, `RecordKind` and `HistoryTable`, the table's row type for the App's `DB`.

## The kind of record

`record` is a `RecordKind`, a plain string the App chooses for each kind of record it keeps History for: Worker's `worker`, Account's `account`, Holidays' `holiday`. A new kind of record needs no new table, and no change here. Keep a name once it's used: a record's History is read back by it.

## The table

A row is its own ULID, the kind of record (`record_kind`) and its id (`record_id`), the record's `version` after the write (unique per record), the Change's `kind`, its `author` (`{ id, name, email }`), its time `at` (the transaction's `now()`) and `before` / `after` as jsonb, keyed as the record's fields.

An App adds `historyMigration` to its migrations under a name of its own:

```ts
import { historyMigration } from "@poc/history";

export const migrations: Migrations = {
  // …
  "2027010100_create_holidays_history": historyMigration,
};
```

Like any applied migration it's frozen: never change it. A change to History's shape is a new, expand-only migration beside it ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). It starts no record's History: an App whose records exist before it gives each a `started` Change by System in a migration of its own. Worker's and Account's `history` came before this package, from their own migrations (`2026121200_create_worker_history`, `2026121300_create_account_history`), which create the same table and do just that.

### The reason

A Change may also give a `reason`: why it was made, when its Author alone doesn't say, such as `Email change` for an Owner email System moved on Settings' `Email changed` ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). The `reason` column comes from `historyReasonMigration`, the expand-only migration an App adds after `historyMigration`; Worker and Account added it with their own (`2026121300_add_worker_history_reason`, `2026121500_add_account_history_reason`). It's `null` for most Changes, and `readHistory` gives a `reason` only where there is one. `readHistory` reads it through the row as JSON, so a History without the column, such as an External App's that hasn't added it, reads as having no reasons: only `addChange` given a `reason` needs the column. `@poc/ui`'s `ChangesTab` shows it after the Author.

`@poc/db`'s role step lets `<app>_app` insert into and select from `history`, never update or delete it.

## Adding a Change

Every write that changes a record adds exactly one Change, in its own transaction, so a rollback loses both. Worker and Account hand theirs to `writeAndAnnounce` (`@poc/events/server`), which calls `addChange` beside the Event it announces. An App with no Events calls `addChange` itself, inside the write's transaction:

```ts
await db.transaction().execute(async (trx) => {
  const after = await trx
    .updateTable("holidays") /* … */
    .returningAll()
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: "holiday",
    kind: "edited",
    by,
    before,
    after,
  });
});
```

- `before` is the whole record as it was (`null` for one just added) and `after` the whole row the write returned, with its `id` and `version`, which say which record and version the Change is to.
- `addChange` keeps only the fields whose values differ (every field when there's no `before`) and never the bookkeeping ones (`id`, `version`, `created_*`, `updated_*`).
- It resolves to the Change's `before` as the table holds it, for an Event to carry ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)).
- A no-op write adds nothing. A second Change at the same `version` of a record is refused.

## Reading a History

`readHistory(db, { record, id, page, size })` pages one record's History newest first (by `version`), `pageSize` from `@poc/db` to a page by default, a page past the end showing the last, as the lists' do. An empty History is one page with no Changes. Each App reads it through its data factory, never in a loader.

## Tests

Its tests run against Postgres, on a stand-in App whose only table is `history`, made by `historyMigration` (`test/fixture.ts`) and migrated by `@poc/db`'s harness, so they need Docker, as `npm test` does.
