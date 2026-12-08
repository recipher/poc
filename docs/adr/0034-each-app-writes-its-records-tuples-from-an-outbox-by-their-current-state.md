# Each App writes its records' tuples from an outbox, by their current state

FGA is the only source of what a **User** may see ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)), but ownership lives in each **App**'s database: a **Worker**'s `email` and **Account**, an Account's `owner_email`. The tuples must follow every way those change: a write, an **Email change** ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), a seed, a backfill. An Account Owner who adds a Worker is sent straight to its page, so the tuples must be there by then. So **the App that owns a record writes its tuples, from a tuple outbox that a trigger fills and the request drains after the commit, and each drain writes what the record's row says now rather than what changed.**

**The owning App writes.** Worker writes each Worker's `platform`, `owner` and `account` tuples and `app:worker#member`. Account writes each Account's `platform` and `owner` tuples and `app:account#member`. Access writes only `platform:poc#administrator`. Nobody writes another App's tuples.

**A trigger fills the outbox.** A Postgres trigger on the record's table adds an outbox row on insert, and on any update to its Owner's email or its Account. The row carries the record's id and the emails it touches: its Owner before and after. Every path that changes ownership enqueues, with nothing to remember: the App's writes, the moves an Email change makes, seed inserts (which announce no **Event**), and migrations.

**The request drains it after the commit**, as it drains the Event outbox ([0014](./0014-apps-share-data-by-events-into-copies.md)), and the App's sweep is the backstop on the same schedule. A failed drain is logged and the save still succeeds. The record stays out of sight until a later drain or the sweep, but a failed drain usually means FGA is down, and then every Check fails closed anyway.

**A drain writes the record's current state.** It reads the row as it is now and writes its tuples, deleting the old Owner's `owner` tuple and an `account` tuple the Worker no longer has. Writes use `on_duplicate: ignore` and deletes `on_missing: ignore`. A duplicate, stale or reordered outbox row only reapplies today's state.

**App membership comes from the App's own database, under a lock per email.** For each email it touches, a drain takes a Postgres advisory lock, asks whether that User still Owns any record of the type (Archived included), and writes or deletes their `app:<type>#member` tuple. The lock is held until FGA has answered, so whichever drain runs last sees the latest state. Otherwise one drain could read "owns none" just before another gave the User a record, and then delete the member tuple the other had just written. This reads the database for the facts the tuples are made from. It never answers who may see what, which only FGA does.

**Access moves an Administrator on `Email changed`.** It subscribes to Settings' Event and moves `platform:poc#administrator` from the old email to the new one, idempotently. Owners' tuples follow the Worker and Account rows the Event rewrites, through the trigger. Archiving and restoring touch no tuples.

**The backfill is a migration** that enqueues every existing record. The migrator drains the tuple outbox after the migrations, as it publishes the seed's Events, and the sweep takes what's left. It runs once on every stage, new local, Isolation and e2e databases included, through the same code as every write.

**Drift is repaired by hand.** A reconcile script enqueues every record again, then Reads the `app` member tuples by type and deletes those of Users who Own nothing of that type. It runs per stage, like the script that makes the first Administrator. Nothing schedules it.

## Considered Options

- **Access writing every tuple from Events**, as it makes Owners' Users ([0017](./0017-access-makes-owners-users-from-events.md)): one writer, but it runs one Event at a time for Auth0's rate limits, hears of a record about a second after the save, so a new Worker's page would show Not found, and seed inserts announce nothing.
- **Writing to FGA inside the transaction, before the commit**: the save fails when FGA does, but a commit that fails after the write leaves tuples for a record that doesn't exist, and every save waits on a remote call in its transaction.
- **Writing what changed, from the Event or the diff**: duplicates and reordering would need ordering by `version` against FGA, which holds none.
- **Reading the old Owner's remaining `owner` tuples from FGA**, as 0033 first said: without a lock shared by all the drains, two drains for one User can leave their membership deleted while they still Own a record.
- **Filling the outbox from the write helper**: seeds and raw SQL could bypass it.
- **A scheduled reconcile**: with drains that write current state under a lock, drift needs a bug or a hand edit, so a schedule would spend FGA's Read budget for little gain.

## Consequences

- A record's tuples usually exist when its save returns. Reading them straight away on Auth0 FGA, whose reads can be about 20 s stale, is up to the Check.
- Each publishing App gains a tuple outbox, a trigger, an FGA client with write rights to the store, and a second thing its drain and sweep do.
- A record whose drain fails stays out of sight until a later drain, or until the sweep on a stage whose cluster can pause, which runs only daily.
- The fixed tuples (`app:worker#account_app@app:account`, each `app`'s `platform`) belong to no record, so no App writes them. They're written with the model.
