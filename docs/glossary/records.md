# Records

The business records the **Apps** keep, **Workers** and **Accounts**, the **Notes** written about them, and how their changes are kept and shared between **Apps**. The **History** of a **Holiday**, of a **Legal Entity** and of Time's **Time off**, **Types**, **Policies** and **Working patterns** is kept the same way, and **Legal Entities**, **Time off** and **Types** are shared the same way.

Uses **App**, **Page view** and **Trail** from [Platform](platform.md), **User**, **Session**, **Administrator**, **Account role**, **Operations team member**, **Settings** and **Email change** from [Identity](identity.md), **Holiday**, **Sync** and **Country** from [Holidays](holidays.md), **Legal Entity**, **Internal Legal Entity**, **Employer of record**, **Pay group**, **Closure** and **Worked Holiday** from [Entities](entities.md), **Time off**, **Type**, **Policy**, **Leave**, **Approval workflow**, **Approval step**, **Adjustment**, **Working pattern** and **Length of service** from [Time](time.md), and **Transfer**, **File request** and **Download** from [Files](files.md).

## Language

**Worker**:
A person who does the work, kept by the Worker **App**. Each has at most one **Account**, and is paid in at most one **Pay group**, which an **Administrator** assigns. That **Pay group**'s **Legal Entity** is registered in the Worker's **Country**, and is either an **Internal Legal Entity** or belongs to the Worker's **Account**.
_Avoid_: Employee, staff, technician

**Start date**:
A **Worker**'s first day employed. Every **Worker** has one. Their **Account**'s **Owner** or an **Administrator** may change it, never the **Worker** themself.
_Avoid_: Hire date, joining date, first day

**Leaving date**:
A **Worker**'s last day employed, if one is known, never before their **Start date**. Set and cleared as the **Start date** is changed. It does nothing to the **Worker**'s status and doesn't make them **Archived**.
_Avoid_: End date, termination date, last day, leaver date

**Service date**:
The day a **Worker**'s **Length of service** counts from, where that is before their **Start date**, as for one transferred from another employer or credited with earlier employment or education. Most **Workers** have none. Set and cleared as the **Start date** is changed. It says nothing about when they were employed: their **Start date** still does.
_Avoid_: Seniority date, continuous service date, original hire date, adjusted start date

**Unallocated**:
A **Worker** with no **Account**, who can be paid only by an **Internal Legal Entity**.
_Avoid_: Unassigned, freelance, bench, no account

**EOR worker**:
A **Worker** with an **Account** who is paid in a **Pay group** of an **Internal Legal Entity**, which employs them on that **Account**'s behalf as their **Employer of record**. A **Worker** is one by where they are paid, not by being marked as one.
_Avoid_: Contractor, hosted worker, EOR employee, internal worker

**Misassigned**:
A **Worker** in a **Pay group** they could no longer be assigned to, because it or its **Legal Entity** is **Archived**, or that **Legal Entity**'s **Country** or **Account** no longer matches the **Worker**'s. They stay in it until an **Administrator** moves them.
_Avoid_: Invalid, broken, orphaned, stale

**Account**:
A business the **Workers** work for, kept by the Account **App**. Not a **User**'s sign-in.
_Avoid_: Customer, client, tenant

**Owner**:
The **User** a **Worker** or **Account** belongs to, known by their email. A **Worker**'s Owner is that **Worker** themself. Every **Worker** and **Account** has exactly one Owner, which can be changed but never removed. A **User** can own many **Accounts** but only one **Worker**. Apart from an **Administrator**, a **User** sees only what they own, the **Workers** of the **Accounts** they own, and what their **Account roles**, or being an **Operations team member**, let them see.
_Avoid_: Contact, assignee, holder

**Author**:
The **User** or **System** recorded as having made a **Change**, or the **User** who wrote a **Note**, as they were at the time.
_Avoid_: Owner (the **User** a record belongs to, not who changed it), creator, editor

**Note**:
A piece of plain text a **User** writes about one **Worker** or **Account**, kept with its **Author** and when they wrote it. Anyone who can see the record can read its Notes, so a **Worker** reads the Notes about themself, and anyone who can edit it can add one, unless it is **Archived**. A Note can never be changed or removed, and adding one is not a **Change**.
_Avoid_: Comment, memo, annotation, remark

**System**:
The **Author** of a **Change** no **User** made, such as one by **Sync**, or one that starts a **History**.

**Archived**:
A **Worker**, **Account** or **Legal Entity** taken out of everyday use without being deleted: left out of lists, still found by its address, and able to be restored. Separate from its status.
_Avoid_: Deleted, removed, inactive

**Change**:
One write to a **Worker**, **Account**, **Holiday**, **Legal Entity**, **Time off**, **Type**, **Policy**, **Approval workflow**, **Carry-over**, **Working pattern**, day of a **Timesheet**, **Pay run**, **Milestone** of a **Pay run**, **Transfer** or **File request** that altered it, as kept by the **App** that owns it: by an **Author**, at a moment, from what it was before to what it was after. Writes to a **Copy** are not **Changes**, and nor is making an **Adjustment** or a **Download**.
_Avoid_: Audit entry, audit log, revision, version, Event

**History**:
Every **Change** to one **Worker**, **Account**, **Holiday**, **Legal Entity**, **Time off**, **Type**, **Policy**, **Approval workflow**, **Carry-over**, **Working pattern**, day of a **Timesheet**, **Pay run**, **Milestone** of a **Pay run**, **Transfer** or **File request**, which can never be altered or removed. A record that existed before **History** was kept starts with a **Change** by **System** that holds its state at that moment. The one exception is Files: the History of a **Transfer** or **File request** is deleted with it after six years, and loses its title and file names if an **Administrator** erases it.
_Avoid_: Audit log, audit trail, changelog

**Copy**:
An **App**'s read-only record of another **App**'s **Worker**, **Account**, **Legal Entity**, **Pay group**, **Operations team**, **Payroll provider** or **Pay run**, holding only what that **App** needs and kept up to date by the owning **App**'s **Events**.
_Avoid_: Replica, cache, mirror, projection

**Event**:
What an **App** announces so that other **Apps**, or its own open pages, can act on it: one of its **Workers**, **Accounts**, **Legal Entities**, **Types** or **Time off** added, changed, **Archived** or restored, so that they can keep their **Copies** up to date; one of its **Workers**, **Accounts**, **Legal Entities**, **Pay groups** or **Pay runs** announced again, so that a **Copy** can be filled; a **Country**'s **Working week** set, changed or removed, so that the Entities and Time **Apps** can count in it; a **Carry-over** about to expire, so that its **Worker** is told; a request for **Leave** still waiting at an **Approval step**, so that those who may pass it are reminded; an **Account**'s **Approval workflow** changed, so that its **Account Owner** is told; a **Worker**'s **Working pattern** added, changed or removed, so that they are told; a day of a **Timesheet** recorded or changed, so that its **Worker** is told when someone else saved it; a **Note** added to one of its **Workers** or **Accounts**, so that its own open pages are nudged; a **Pay run** added, moved to a new **Schedule version**, Cancelled or resumed, or a **Milestone**'s state changed, so that Track's own open pages are nudged and Home can keep its **Copy** of the **Pay run** up to date; a **Note** added to a **Pay run**, so that Track's own open pages are nudged; something that happened to a **Transfer** or **File request**, or a reminder of one, so that its two sides or **Administrators** are told and Files' own open pages are nudged, but never what was sent; the memberships of a **Payroll provider** about to end, so that **Administrators** are told; a **Sync** finished, so that the **Administrator** who started it is told; an **Email change** asked for from a **Worker** or **Account**, so that **Settings** starts it, or refused, so that whoever asked is told; or a **Page view** or the end of a **Session**, so that **Trails** can be kept.
_Avoid_: Message, notification

**Nudge**:
An **App** telling its open pages that a **Worker**, **Account** or **Legal Entity** they may show has changed, or, in Time, that a **Worker**'s **Time off** or **Timesheet** has, or, in Track and Home, that a **Pay run** has, or, in Files, that a **Transfer** or **File request** has, or, in Home, that a **Pay group** has, so that they fetch it again. It carries no data. Unlike an **Event**, it goes from an **App** to its own pages, not between **Apps**, and one can be lost.
_Avoid_: Notification, push, live update, message
