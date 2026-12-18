# A Schedule is one record in three states, and `entities_app` may delete only Drafts

A **Pay group** has at most one **Draft** and at most one **Live** **Schedule** for each **Pay period**, and a Live one never changes ([0052](./0052-schedules-are-built-against-a-milestone-set-version-which-never-changes.md) keeps its Milestones fixed; this keeps the rest). **A Schedule is one record, in `schedules` with its dates in `schedule_dates`, whose `state` is `draft`, `live` or `superseded`.** Approving sets a Draft Live, numbers it as the next **Schedule version** and sets the earlier Live one **Superseded**, in one transaction. Partial unique indexes allow one Draft and one Live per Pay group and Pay period. (_Amended by [0089](./0089-a-pay-group-keeps-its-regular-cycle-with-supplementary-cycles-and-off-cycles-beside-it.md): per Supplementary cycle and Pay period, and per Off-cycle, too._)

**A trigger on both tables replaces `never_change` there**, refusing anyone but the owner:

- a **Superseded** row never changes;
- a **Live** row may change only its state, to Superseded;
- a **Draft** may be approved (its state, number, and approved at and by), moved to a later **Generation**, or deleted, and nothing else;
- `schedule_dates` are never updated, and deleted only with their Draft, by cascade.

**Drafts are deleted, not kept.** Generating again replaces a Draft by deleting it and making a new one, and discarding one deletes it. Each leaves a `generated` or `discarded` Change in that Pay period's History holding the Draft's dates as `before` ([0018](./0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)), so nothing is lost. So **the migration that creates the tables grants `entities_app` delete on them**: an exception to "an App's role deletes only from its outbox" ([0014](./0014-apps-share-data-by-events-into-copies.md)), limited to Drafts by the trigger. The role step never revokes it.

## Considered Options

- **Separate tables for Drafts and Live Schedules**: approving would move rows between tables, and a Schedule's identity (and its Generation) wouldn't survive approval.
- **Keeping discarded and replaced Drafts as a fourth state**: no delete grant, but the rows would pile up with every Generation, every query would filter them, and History already holds their dates.
- **`never_change` alone**: it refuses every update, so approving and superseding would need the owner.

## Consequences

- Entities' README's line that `entities_app` deletes from nothing but its outbox gains `schedules` and `schedule_dates`, Drafts only.
- Approving, generating, discarding and saving a Pay group all lock the Pay group's row first, so they run one after another ([0060](./0060-a-pay-groups-pay-frequency-and-period-start-are-fixed-once-it-has-a-live-schedule.md)).
- Schedules announce no Events: nothing outside Entities reads them yet.
