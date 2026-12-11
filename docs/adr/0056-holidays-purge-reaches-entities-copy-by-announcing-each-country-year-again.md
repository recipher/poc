# Holidays' purge reaches Entities' Copy by announcing each Country-year again

Status: Proposed

A lapsed HolidayAPI licence means deleting everything Holidays took from it ([0030](./0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)), and once Entities keeps a **Copy** of **Holidays** ([0055](./0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)), that includes what the Copy holds. **So the purge, after deleting, announces each Country-year again**, as what's left of it: its **Added** Holidays, or none. Entities applies the snapshot as any other, replacing its row for that Country-year. Entities' Copy is one row per Country-year with its Holidays as jsonb, so the shortened list is an **update**, and `entities_app` keeps no delete grant on the Copy. Each Country-year's version is bumped in the purge's transaction, so a snapshot sent before the purge can't put the deleted Holidays back.

**Schedules are untouched**: they hold no Holiday data ([0059](./0059-a-schedule-copies-what-it-was-built-from-except-holidays.md)).

## Considered Options

- **A row per Holiday in the Copy, deleted by the replace.** `entities_app` would need a delete grant on the Copy, a second exception to 0014's "never deletes", for a rare contractual event.
- **A purge script in Entities too**, run by hand beside Holidays': two runbooks to keep in step, and the Copy would wait on a person.

## Consequences

- Holidays' "Licence lapsed" runbook gains a step: check the announcing drained (or the sweep ran) and Entities' failure queue is empty, since a snapshot lost there leaves HolidayAPI's data in the Copy until the Country-year changes again or `npm run announce` runs.
- The Country-years stay held after a purge, though nearly empty, so Schedules generated afterwards move only around Added Holidays. Nothing marks them as purged.
