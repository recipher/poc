# Schedules are built against a Milestone set version, which never changes

A **Milestone set**'s **Milestones** will change over time, and Schedules, a later section of Entities, will have been built from earlier versions of them. **Every change to a set's Milestones makes a new Milestone set version**, numbered from 1 within the set, and a version never changes once it's made, nor is it deleted. Schedules are built against one version and keep it, so editing a set never invalidates a Schedule already built. New Schedules use the latest version. Reverting to an older version makes a new one with the old one's Milestones, so the numbers only ever go up.

Only the Milestones make a version: their names, order, sides, gaps, **Milestone roles** and **Parties**. Renaming the set, making it the default, Archiving it and Restoring it don't. Each version a save makes is also recorded as an Edited Change in the set's History (ADR 0018), naming the version. The History says who changed what, and the versions are what Schedules read.

## Considered Options

- **Editing a set only affects Schedules built afterwards**, with no versions: a Schedule would then have to copy the Milestones it was built from, or lose track of them, and two Schedules built from the same set at different times couldn't be told apart.
- **Rebuilding a set's Schedules when it changes**: work already planned against a Schedule would move underneath the people doing it.
- **Rebuilding versions from History**: History records each Change's fields for people to read, not a shape Schedules can rely on, and old Changes would have to be replayed for every read.

## Consequences

- An Archived set keeps its versions, since Schedules may still use them. It can't be edited or reverted, but it can be Restored.
- A **Pay group** names a set, never a version (_amended by [0089](./0089-a-pay-group-keeps-its-regular-cycle-with-supplementary-cycles-and-off-cycles-beside-it.md): so do its Supplementary cycles and Off-cycles_). Its own Pay frequency and Pay date rule, and the **Countries** of its Parties, aren't versioned: Schedules will have to decide how it handles those changing.
