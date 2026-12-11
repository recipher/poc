# A lapsed HolidayAPI licence is purged by a script that deletes History

HolidayAPI's terms let Holidays keep what **Sync** takes only while we subscribe, and require deleting it all if we don't renew. That data also sits in History: Changes by System record HolidayAPI's values, and an **Administrator**'s edits to a Synced **Holiday** record them as the "before". So Holidays has a purge script, `npm run purge`, which a person runs as the database's owner (`holidays`), through Session Manager on a deployed stage, with a runbook in Holidays' README. It deletes every **Holiday** that came from Sync, whatever its state (Corrected, Removed, Dropped or none), **together with all of its History**. It also deletes the **Regions** no **Added** Holiday uses and every Sync run except the latest one stopped by HolidayAPI, which keeps the licence error showing. Added Holidays and their History stay (_amended by [0056](./0056-holidays-purge-reaches-entities-copy-by-announcing-each-country-year-again.md): the purge then announces each Country-year again, which empties Entities' Copy of what it deleted_). This is the one exception to History being insert-only ([0018](./0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)), and `holidays_app` still never deletes History.

## Considered Options

- **An Administrator's action in Holidays**: `holidays_app` would need delete rights on `history`, for good, to serve a rare contractual event.
- **Redacting History in place** (blanking HolidayAPI's values but keeping the rows): it keeps a trail, but the rows would say little ("changed from — to —"), and it's harder to show we've deleted everything that came from HolidayAPI.
- **Turning a Corrected Holiday into an Added one**: its shown values may still be HolidayAPI's (renamed, but on their date), so it would keep their data.
- **A runbook of SQL alone**: untested, for a legal obligation.

## Consequences

- After a purge, a Corrected Holiday's edits and their History are gone along with it.
- Aurora's automated backups keep the data until their retention period runs out. The runbook gives that period and has any manual snapshots deleted.
