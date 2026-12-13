# No overlap is kept by an exclusion constraint, and open Absence by a per-Worker lock

No two **Standing** pieces of one **Worker**'s time off may share a **Half day**. For time off with an end date the database keeps that itself: `time_off` has a generated range of half-day slots (two a day, the morning and the afternoon) and an exclusion constraint on the Worker and that range, over **Requested**, **Approved** and **Recorded** rows, which needs the `btree_gist` extension. So a write path that forgets to check can't put two pieces of time off on one half day.

**Absence** with no end date is left out of the constraint, because it may run into **Leave** booked before it began: the Leave keeps those days and the Absence doesn't count them, so the two rows do overlap, and a range with no end would also refuse any Leave asked for after it. Code checks it instead: every write to a Worker's time off takes an advisory lock on that Worker for its transaction, and under it checks that an open Absence's first Half day is free and that giving it an end date leaves it clear of everything else. A partial unique index allows a Worker one open Absence at a time.

## Considered Options

- **Code alone, under the lock**: enough when every path takes the lock and checks, but nothing stops one that doesn't.
- **The constraint over open Absence too**, its range running on for ever: refuses Leave booked for after the Worker is back, and the Leave an open Absence is allowed to run into.
- **A row per Half day with a unique key**: the same guarantee without the extension, but open Absence has no rows to write, and every change of dates rewrites many rows.

## Consequences

- The migration creates `btree_gist`. It is a trusted extension, so the database's owner may, locally and on Aurora.
- Once an open Absence has an end date the constraint covers it, which is what refuses an end date inside or past booked Leave.
- The order of a change matters within a transaction: time off that takes over another's days is written after the other is cut or Cancelled.
