# A Pay group's Pay frequency and Period start are fixed once it has a Live Schedule

0049 left every field of a **Pay group** editable while nothing stored its **Pay dates** ([0049](./0049-a-pay-group-stores-the-structure-of-its-pay-dates-and-schedules-calculates-them.md)). Schedules now store them, and a **Live** **Schedule** can't be withdrawn. Changing the **Pay frequency** or **Period start** moves where every **Pay period** falls, which would leave Live Schedules on periods that overlap the new ones. **So once a Pay group has any Live or Superseded Schedule, past ones included, its Pay frequency and Period start are fixed.** The Edit form shows them read-only, saying why, and the server refuses a change. To change them, an **Administrator** adds a new Pay group and Archives the old one. (_Amended by [0089](./0089-a-pay-group-keeps-its-regular-cycle-with-supplementary-cycles-and-off-cycles-beside-it.md): this holds for each Cycle on its own, and the Pay group's row stays the one lock._)

With only **Drafts**, both stay editable, and saving a change discards every Draft in the same transaction, since their periods may no longer exist. The Pay date rule, Milestone set and Payroll provider stay editable whatever Schedules exist: Live Schedules keep their dates, and Drafts go **Out of date**.

Saving a Pay group, generating and approving each lock the Pay group's row first, so a save re-checks "has a Live Schedule" under the lock and can't race an approval.

## Considered Options

- **An effective-dated structure**, a new Pay frequency from a chosen Pay period on: much more to build, and nothing needs it while no **Worker** is on a Pay group.
- **Allowing the change**: Live Schedules would sit on periods that no longer exist, overlapping the new ones.

## Consequences

- Adding a new Pay group is cheap only while Workers aren't on Pay groups. Once they are, Archiving the old one makes its Workers **Misassigned** until each is moved ([0061](./0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md)).
