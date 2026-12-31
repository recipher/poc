# Track

Live progress tracking for every **Live** **Schedule** — **Regular cycles**, **Supplementary cycles**, and **Off-cycles** — as the Track **App** keeps it.

Uses **App** from [Platform](platform.md), **Administrator**, **Account Owner**, **Payroll manager** and **Operations team member** from [Identity](identity.md), **Author**, **Note**, **History** and **Archived** from [Records](records.md), and **Schedule**, **Schedule version**, **Live**, **Superseded**, **Cycle**, **Regular cycle**, **Supplementary cycle**, **Off-cycle**, **Pay period**, **Pay date**, **Milestone**, **Milestone role**, **Party** and **Payroll team** from [Entities](entities.md).

## Language

**Pay run**:
The tracked execution of one **Regular cycle**'s **Pay period**, one **Supplementary cycle**'s **Pay period**, or one **Off-cycle**, across its **Schedule versions**. Created automatically when its **Schedule** becomes **Live**; when a later **Schedule version** supersedes an earlier one, the same **Pay run** updates in place, carrying forward matching **Milestone** progress and keeping prior **Schedule versions** as read-only **Superseded** snapshots. It moves to historical when its **Pay run status** reaches **Completed** or **Cancelled**, and returns to active if a **Milestone** is reopened, a new **Milestone** is added by supersession, or its **Archived** **Off-cycle** is restored.
_Avoid_: Run (alone), schedule (that's Entities' planned dates), tracker, payroll run

**Pay run status**:
The overall state of a **Pay run**, derived from its **Milestones** and whether its **Off-cycle** is **Archived**: **Completed** when every **Milestone** is **Completed** or **Skipped**, **Cancelled** when its **Off-cycle** is **Archived** and it is not **Completed**, **Blocked** when any **Milestone** is **Blocked**, **In progress** when at least one has moved off **Pending** and none is **Blocked**, and **Not started** when every **Milestone** is **Pending**.
_Avoid_: Run state, progress state

**Milestone state**:
Where one **Milestone** of a **Pay run** stands: **Pending**, **In progress**, **Blocked**, **Completed**, or **Skipped**. **Administrators**, and **Operations team members** of the **Payroll team** operating the **Pay run**'s **Legal Entity**, may move **Milestones** in any order and reopen **Completed** or **Skipped** ones; **Blocked** and **Skipped** require a short plain-text reason, and **Completed** records its completion time and **Author**.
_Avoid_: Step status, task state

**Overdue**:
A derived condition on an open **Milestone** (**Pending**, **In progress**, or **Blocked**) of a non-**Cancelled** **Pay run** whose planned date is earlier than today in UTC, and on a **Pay run** when any of its **Milestones** is **Overdue**. Orthogonal to active **Pay run status** and **Milestone state**.
_Avoid_: Late, past due, missed
