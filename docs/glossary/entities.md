# Entities

The companies that employ and pay **Workers**, ours and our **Accounts'**, the **Payroll providers** that run their payroll and the **Operations teams** that operate them, as the Entities **App** keeps them.

Uses **App** from [Platform](platform.md), **Administrator** from [Identity](identity.md), **Worker**, **EOR worker**, **Account**, **Unallocated** and **Archived** from [Records](records.md), **Country**, **Region** and **Holiday** from [Holidays](holidays.md), and **Working pattern** from [Time](time.md).

## Language

**Legal Entity**:
A company registered in one **Country**, under a legal name and, where it has one, a registration number. It is either an **Internal Legal Entity** or belongs to one **Account**, from the moment it is added: it never moves between them.
_Avoid_: Entity, company, employer, organisation

**Internal Legal Entity**:
A **Legal Entity** of ours, belonging to no **Account**.
_Avoid_: Own entity, our entity, house entity

**Employer of record**:
What an **Internal Legal Entity** is to the **EOR workers** it pays: their employer, in place of their **Account**. Any **Internal Legal Entity** can be one; it isn't a kind of **Legal Entity**.
_Avoid_: EOR entity, EOR provider, host employer

**Pay group**:
The **Workers** of one **Legal Entity** who are paid together, each in no other, on one **Pay frequency** and one rule for their **Pay dates**. Every **Legal Entity** has at least one, most just one, and a **Pay group** never moves to another.
_Avoid_: Payroll, pay schedule, payroll run

**Pay frequency**:
How often a **Pay group** is paid: Weekly, Fortnightly, Four-weekly, Semi-monthly or Monthly.
_Avoid_: Payroll frequency, pay cycle

**Pay period**:
One of the back-to-back spans of time a **Pay group**'s **Pay frequency** cuts the calendar into, each paid on one **Pay date** and known by its first day. Monthly ones are calendar months, Semi-monthly ones the 1st to the 15th and the 16th to the month's end; the others are counted from the **Pay group**'s **Period start**.
_Avoid_: Pay cycle, payroll period, tax period

**Period start**:
The first day of one of a Weekly, Fortnightly or Four-weekly **Pay group**'s **Pay periods**, which the others are counted from, before it and after.
_Avoid_: Anchor date, start date, first period

**Pay date**:
The day a **Pay group**'s **Workers** are paid for one **Pay period**, set by a rule relative to that period. It may fall inside the period or after it, in the next, and is always a working day in its **Legal Entity**'s **Country**: one the rule lands on a non-working day moves to the working day before, or after, when it falls after the period ends.
_Avoid_: Payday, payment date

**Payroll provider**:
Whoever runs payroll for **Legal Entities**, in one **Country**: either an **Internal payroll provider** or an **External payroll provider**. Each **Legal Entity** has one, which its **Pay groups** follow unless one has its own. Its **Country** need not be the **Legal Entity**'s.
_Avoid_: Provider, payroll bureau, payroll vendor, processor

**Internal payroll provider**:
A **Payroll provider** that is us: we run the payroll ourselves.
_Avoid_: In-house provider, own provider

**External payroll provider**:
A **Payroll provider** that is a third party running the payroll for us.
_Avoid_: Outsourced provider, bureau

**Operations team**:
One of our own teams that operates **Legal Entities**, in one **Country** and, where it has one, one of its **Regions**. A **Country** may have any number. Each **Legal Entity** is operated by exactly one, which every one of its **Pay groups** follows.
_Avoid_: Operations, ops, operator, ops team

**Milestone set**:
The ordered **Milestones** of one **Pay period**, for one **Pay frequency**, either an **Internal milestone set** or an **External milestone set**, and never moves between them. Each **Pay frequency** has one default of each, which a **Pay group** follows unless it names its own of its kind.
_Avoid_: Milestone template, payroll calendar, schedule, cycle

**Internal milestone set**:
A **Milestone set** for the **Pay groups** of **Internal Legal Entities**, so none of its **Milestones** has an **Account** among its **Parties**.
_Avoid_: Own set, house set

**External milestone set**:
A **Milestone set** for the **Pay groups** of **Legal Entities** that belong to an **Account**, whose **Milestones** may have that **Account** among their **Parties**.
_Avoid_: Account set, client set

**Milestone**:
One named step of a **Pay period**'s work, a number of calendar days before or after its neighbour on the way out from the **Pay date**, which is itself a **Milestone** of every **Milestone set**. It may play one **Milestone role**, and lands only on a day that's a working day in every one of its **Parties**' **Countries**: one that doesn't moves away from the **Pay date**, and its neighbours further out count from where it lands.
_Avoid_: Step, task, deadline, checkpoint

**Milestone role**:
What a **Milestone** means to work beyond its **Pay period**, from a fixed list. A **Milestone set** has at most one **Milestone** in each role.
_Avoid_: Tag, label, milestone type, kind

**Party**:
A **Legal Entity**, its **Account**, its **Payroll provider** or its **Operations team**, as one whose **Country**, **Region** if it has one, and its own **Closures** and **Worked Holidays** decide a **Milestone**'s **Working days**. Every **Milestone** has at least one; the **Pay date**'s is its **Legal Entity** alone.
_Avoid_: Stakeholder, participant, owner

**Milestone set version**:
One unchanging state of a **Milestone set**'s **Milestones**, numbered from 1 within it. Each change to its **Milestones** makes a new one, a revert to an older one included, and the latest is the one new **Schedules** are built against.
_Avoid_: Revision, snapshot

**Working week**:
The days of the week a **Country** works, at least one of them. Every **Country**'s is Monday to Friday unless an **Administrator** sets another, in the Entities **App**'s own Settings section, which is not Identity's **Settings** **App**. It has no dates: a change to it holds for every day, past and future.
_Avoid_: Work week, weekend, business week

**Working day**:
A day in a **Party**'s **Country**'s **Working week** that isn't one of that **Country**'s **Holidays** for the whole of it or, when the **Party** has a **Region**, for that **Region**, unless the **Party** has made it a **Worked Holiday**, and isn't one of the **Party**'s **Closures**. A **Worker**'s are worked out the same way from their own **Country** and **Region**, taking the days their **Working pattern** works in place of the **Working week** where they have one, leaving out the **Closures** of the **Legal Entity** that pays them, an **EOR worker**'s **Employer of record** included, and counting its **Worked Holidays** only when its **Country** is the **Worker**'s own. A **Worker** in no **Pay group** has neither, nor has one whose **Pay group** or **Legal Entity** is **Archived**. Their **Account**'s and **Payroll provider**'s never reach them: those decide only **Schedules**. A day is a working day or it isn't: there are no half days.
_Avoid_: Business day, workday

**Closure**:
One date a **Legal Entity**, **Account** or **Payroll provider** doesn't work, though it otherwise would, with a name if one is given. Its **Party** keeps it: an **Account**'s in the Account **App**, the others' in the Entities **App**. An **Operations team** has none: its days off are its **Country**'s **Holidays**.
_Avoid_: Override, exception, day off, shutdown, custom holiday

**Worked Holiday**:
One date a **Legal Entity**, **Account** or **Payroll provider** works, though it's one of the **Holidays** its **Working days** would otherwise leave out. It's kept by date, not by **Holiday**, so it does nothing on a date with no **Holiday**, and never makes a day outside the **Working week**, or a **Worker**'s **Working pattern**, a working one. Kept as **Closures** are.
_Avoid_: Override, exception, working holiday, unholiday

**Schedule**:
One **Pay group**'s dates for one **Pay period**: its **Pay date** and where each **Milestone** of one **Milestone set version** lands. It keeps what it was built from, so later changes never move it. Each is a **Draft**, **Live** or **Superseded**.
_Avoid_: Payroll calendar, timetable, plan

**Draft**:
A **Schedule** generated but not yet approved. A **Pay group** has at most one for each **Pay period**, and generating again replaces it. An **Administrator** may discard one instead of approving it, and Archiving its **Pay group** or **Legal Entity**, or changing its **Pay group**'s **Pay frequency** or **Period start**, discards it.
_Avoid_: Proposal, pending schedule

**Out of date**:
A **Draft** that no longer matches what generating would make now, because something it was built from has changed. It can't be approved until it's generated again.
_Avoid_: Stale, invalid, expired

**Live**:
A **Schedule** an **Administrator** has approved, which never changes and can't be withdrawn. A **Pay group** has at most one in force for each **Pay period**; approving a **Draft** over it makes the next **Schedule version**, and the earlier becomes **Superseded**.
_Avoid_: Approved, published, final

**Superseded**:
A **Schedule** that was **Live** until a later approval replaced it, kept unchanged and readable.
_Avoid_: Old, archived, replaced, historic

**Schedule version**:
One of the **Live** **Schedules** a **Pay group** has had for one **Pay period**, numbered from 1, the latest in force.
_Avoid_: Revision, schedule history

**Generation**:
One **Administrator**'s run making **Drafts** for one **Pay group**, over one **Pay period** or a run of them. A **Draft** belongs to the latest **Generation** that covered its **Pay period**.
_Avoid_: Run, batch, job, build
