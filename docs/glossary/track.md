# Track

Live progress tracking for every **Live** **Schedule** — **Regular cycles**, **Supplementary cycles**, and **Off-cycles** — as the Track **App** keeps it.

Uses **App** from [Platform](platform.md), **Administrator**, **Account Owner** and **Payroll manager** from [Identity](identity.md), **Author**, **Note** and **History** from [Records](records.md), and **Schedule**, **Live**, **Cycle**, **Regular cycle**, **Supplementary cycle**, **Off-cycle**, **Pay period**, **Pay date** and **Milestone** from [Entities](entities.md).

## Language

**Pay run**:
The tracked execution of one **Live** **Schedule** — for a **Regular cycle**'s **Pay period**, a **Supplementary cycle**'s **Pay period**, or an **Off-cycle**. It is created automatically when a **Schedule** becomes **Live**, moves to historical as soon as its **Pay run status** reaches **Completed**, and returns to active if a **Milestone** is reopened.
_Avoid_: Run (alone), schedule (that's Entities' planned dates), tracker, payroll run

**Pay run status**:
The overall state of a **Pay run**, derived purely from its **Milestones**: **Completed** when every **Milestone** is **Completed** or **Skipped**, **Blocked** when any is **Blocked**, **In progress** when at least one has moved off **Pending** and none is **Blocked**, and **Not started** when every **Milestone** is **Pending**.
_Avoid_: Run state, progress state

**Milestone state**:
Where one **Milestone** of a **Pay run** stands: **Pending**, **In progress**, **Blocked**, **Completed**, or **Skipped**. **Administrators** may move **Milestones** in any order and reopen **Completed** or **Skipped** ones; **Blocked** and **Skipped** require a short plain-text reason, and **Completed** records its completion time and **Author**.
_Avoid_: Step status, task state

**Overdue**:
A derived condition on an open **Milestone** (**Pending**, **In progress**, or **Blocked**) whose planned date is earlier than today in UTC, and on a **Pay run** when any of its **Milestones** is **Overdue**. Orthogonal to **Pay run status** and **Milestone state**.
_Avoid_: Late, past due, missed
