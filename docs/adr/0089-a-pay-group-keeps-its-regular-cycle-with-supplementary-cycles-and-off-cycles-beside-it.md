# A Pay group keeps its Regular cycle, with Supplementary cycles and Off-cycles beside it

Status: Proposed

A **Pay group** needs **Schedules** outside its regular pattern: patterned ones, such as a quarterly bonus, and one-offs. Both pay the Pay group's own **Workers**, so neither may become a Pay group of its own, which would break "each Worker in one Pay group" ([0061](./0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md)). **The Pay group's own Pay frequency, Period start and Pay date rule stay where they are, as its Regular cycle. Supplementary cycles and Off-cycles are records of their own under it, in `supplementary_cycles` and `off_cycles`.** A **Supplementary cycle** has a name, a Pay frequency, a Period start where it counts from one, a Pay date rule and a Milestone set choice. An **Off-cycle** has a name, a picked Pay date and a Milestone set choice, and no **Pay period**. Both take their **Parties** from the Pay group. A name is unique within its Pay group, ignoring case, across both tables, Archived ones included. Each table's own index covers its rows, and the App checks the other table under the Pay group's lock.

**A Schedule has one of three keys**: Pay group × Pay period for the Regular cycle, as in v1; Supplementary cycle × Pay period; and Off-cycle. Each key has at most one **Draft** and one **Live**, with **Schedule versions** numbered per key. `schedules` and `generations` keep `pay_group_id` on every row and gain nullable `supplementary_cycle_id` and `off_cycle_id`, at most one of them set; both null means the Regular cycle. Composite foreign keys hold a row's Cycle or Off-cycle to its own Pay group. v1's unique keys are narrowed to Regular rows, with partial unique keys of their own for the other two. An Off-cycle Schedule's period columns are null. **A Generation covers one Cycle**, over one Pay period or a run of them, **or one Off-cycle.**

**ADR 0060 applies to each Cycle on its own.** Once a Supplementary cycle has a Live or Superseded Schedule, its own Pay frequency and Period start are fixed. Schedules of other Cycles don't count. An Off-cycle has nothing to fix: its picked date stays editable and makes its Draft **Out of date**. **The Pay group's row stays the one lock**: generating, approving, discarding and saving any Cycle or Off-cycle lock it first, so approval can choose Drafts across a Pay group's Cycles and Off-cycles in one transaction.

History keys follow the Schedule keys. A Regular Schedule stays `schedule` `<payGroupId>/<periodFirstDay>`, never renamed. A Supplementary cycle's is `<payGroupId>/<cycleId>/<periodFirstDay>`, and an Off-cycle's is `<payGroupId>/<offCycleId>`. Leading with the Pay group means the Pay group's Changes tab still finds all three with one prefix. A Supplementary cycle's own Changes are recorded as `supplementary-cycle` and read on the Legal Entity's Changes tab. An Off-cycle's are recorded as `off-cycle` and read on the Pay group's.

## Considered Options

- **One table of Cycles, the Regular cycle a row in it**: generation and approval would treat every Cycle alike. But every v1 Pay group's pattern and every Schedule key would have to move, by expand and contract, and ADRs 0049 and 0060 would describe a shape that no longer exists.
- **A Supplementary cycle as a Pay group of its own**: it would need its own Workers, and a Worker is in one Pay group.
- **An Off-cycle as a Supplementary cycle with one Pay period**: an Off-cycle has no pattern, and its date is picked, not set by a rule.
- **Dropping `pay_group_id` from non-Regular Schedules**, reached through their Cycle: every query by Pay group, the lock and the History prefix would need a join or a second shape.

## Consequences

- All five migrations only expand ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). Only the new code writes non-Regular Schedules, so the server one deploy behind runs on top of them, and nothing needs contracting later.
- ADR 0057's guard is unchanged: the new columns are outside what it lets change, so a Schedule never moves between Cycles.
- Archiving a Supplementary cycle or an Off-cycle discards its Drafts and leaves its Live and Superseded Schedules read-only. Restoring brings no Drafts back. Archiving the Pay group or Legal Entity discards every Cycle's and Off-cycle's Drafts without marking them Archived. Calling off an Off-cycle is Archiving it: a Live Schedule is still never withdrawn.
- Supplementary cycles and Off-cycles name a **Milestone set**, never a version, as a Pay group does ([0052](./0052-schedules-are-built-against-a-milestone-set-version-which-never-changes.md)). Off-cycles name one from their own pool, with no Pay frequency.
- Generating every Cycle of a Pay group in one action is left to a later effort. Nothing here blocks it.
