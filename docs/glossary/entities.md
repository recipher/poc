# Entities

The companies that employ and pay **Workers**, ours and our **Accounts'**, the **Payroll providers** that run their payroll and the **Operations teams** that operate them, as the Entities **App** keeps them.

Uses **App** from [Platform](platform.md), **User**, **Administrator** and **Operations team member** from [Identity](identity.md), **Worker**, **EOR worker**, **Account**, **Unallocated** and **Archived** from [Records](records.md), **Country**, **Region**, **Holiday** and **Working week** from [Holidays](holidays.md), and **Working pattern** from [Time](time.md).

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
The **Workers** of one **Legal Entity** who are paid together, each in no other, on its **Regular cycle** and any **Supplementary cycles** and **Off-cycles**. Every **Legal Entity** has at least one, most just one, and a **Pay group** never moves to another.
_Avoid_: Payroll, pay schedule, payroll run

**Cycle**:
A **Pay group**'s **Regular cycle** or one of its **Supplementary cycles**: a **Pay frequency**, a **Period start** where that frequency counts from one, and a rule for its **Pay dates**. An **Off-cycle** isn't one.
_Avoid_: Pay cycle, payroll cycle, run

**Regular cycle**:
The **Cycle** every **Pay group** is set up with, which it keeps for as long as it exists.
_Avoid_: Main cycle, primary cycle, default cycle

**Supplementary cycle**:
One more named **Cycle** of a **Pay group**, paying its **Workers** outside its **Regular cycle**, with its **Parties** those of the **Pay group**. A **Pay group** has zero or more, and one is never a **Pay group** of its own.
_Avoid_: Supplementary pay group, secondary payroll, bonus run

**Off-cycle**:
A named one-off of a **Pay group**, paying its **Workers** outside its **Cycles** on a **Pay date** picked by hand, with no **Pay period** and its **Parties** those of the **Pay group**.
_Avoid_: Off-cycle run, ad hoc run, one-off payroll

**Pay frequency**:
How often a **Cycle** is paid: Weekly, Fortnightly, Four-weekly, Semi-monthly, Monthly, Quarterly, Half-yearly or Annually.
_Avoid_: Payroll frequency, pay cycle, semi-annual, bi-annual, six-monthly

**Pay period**:
One of the back-to-back spans of time a **Cycle**'s **Pay frequency** cuts the calendar into, each paid on one **Pay date** and known by its first day. Monthly ones are calendar months, Semi-monthly ones the 1st to the 15th and the 16th to the month's end; the others are counted from the **Cycle**'s **Period start**, Weekly, Fortnightly and Four-weekly ones in days and Quarterly, Half-yearly and Annually ones in whole months. An **Off-cycle** has none.
_Avoid_: Pay cycle, payroll period, tax period

**Period start**:
The first day of one of a Weekly, Fortnightly, Four-weekly, Quarterly, Half-yearly or Annually **Cycle**'s **Pay periods**, which the others are counted from, before it and after. For the last three, it's the 1st of a month.
_Avoid_: Anchor date, start date, first period

**Pay date**:
The day a **Pay group**'s **Workers** are paid for one **Pay period** of a **Cycle**, set by the **Cycle**'s rule relative to that period, or for one **Off-cycle**, picked by hand. A **Cycle**'s may fall inside the period or after it, in the next. It is always a working day in its **Legal Entity**'s **Country**: one a rule lands on a non-working day moves to the working day before, or after, when it falls after the period ends, and a picked one moves to the working day before.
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

**Overseas basis**:
The legal ground on which files may go to a **Payroll provider** whose **Country** isn't the UK, internal or external, as an **Administrator** records it: adequacy, a signed agreement of a named kind, or other. It is in force until its review date, at most 12 months ahead, and ends sooner if an **Administrator** removes it or the **Payroll provider**'s **Country** changes. A **Payroll provider** in the UK has none and needs none.
_Avoid_: Transfer basis (a **Transfer** is a sending of files), safeguard, clearance, export licence

**Operations team**:
One of our own teams, of one **Team kind**, in one **Country** and, where it has one, one of its **Regions**. A **Country** may have any number.
_Avoid_: Operations, ops, operator, ops team

**Team kind**:
What an **Operations team** does: **Payroll**, **HR**, **Finance**, **Onboarding** or **Account**. It is chosen when the team is added and never changes. It decides what the team works on, and whether that is chosen by hand or follows from the team's **Country**. A Finance or Onboarding team has members, but nothing it works on yet.
_Avoid_: Team type, department, function, role

**Payroll team**:
An **Operations team** that operates **Legal Entities**, each chosen by hand. Each **Legal Entity** is operated by exactly one, which every one of its **Pay groups** follows. Its **Operations team members** manage those **Legal Entities** as an **Administrator** does, though only an **Administrator** adds one or moves it to another team. Only a Payroll team exchanges files in the Files **App**, or is a **Party**.
_Avoid_: Payroll provider (who runs the payroll), Payroll manager (an **Account role**)

**HR team**:
An **Operations team** that covers the **Workers** in its **Country**, by the **Worker**'s own **Country** and not their **Account**'s, or only those in its **Region** where it has one. Nobody assigns them, a **Worker** may be covered by any number or none, and a team covers nobody while it is **Archived**.
_Avoid_: People team, Workforce manager (an **Account role**)

**Account team**:
An **Operations team** that covers the **Accounts** in its **Country**, by the **Account**'s own **Country**, wherever its **Workers** are, or only those in its **Region** where it has one. Nobody assigns them, an **Account** may be covered by any number or none, and a team covers none while it is **Archived**.
_Avoid_: Account members (an **Account**'s own people), account managers, customer success

**Milestone set**:
The ordered **Milestones** of one **Pay period**, for one **Pay frequency**, or of one **Off-cycle**, as an **Off-cycle milestone set**. It is either an **Internal milestone set** or an **External milestone set**, and never moves between them. Each **Pay frequency**, and **Off-cycles**, has one default of each, which a **Cycle** or **Off-cycle** follows unless it names its own of its kind.
_Avoid_: Milestone template, payroll calendar, schedule

**Internal milestone set**:
A **Milestone set** for the **Pay groups** of **Internal Legal Entities**, so none of its **Milestones** has an **Account** among its **Parties**.
_Avoid_: Own set, house set

**External milestone set**:
A **Milestone set** for the **Pay groups** of **Legal Entities** that belong to an **Account**, whose **Milestones** may have that **Account** among their **Parties**.
_Avoid_: Account set, client set

**Off-cycle milestone set**:
A **Milestone set** with no **Pay frequency**, for **Off-cycles** only, each of whose **Milestones** is no more than 31 days from its neighbour. No **Cycle** names one, and an **Off-cycle** names no other.
_Avoid_: One-off set, ad hoc set

**Milestone**:
One named step of the work for a **Pay period** or an **Off-cycle**, a number of calendar days before or after its neighbour on the way out from the **Pay date**, which is itself a **Milestone** of every **Milestone set**. It may play one **Milestone role**, and lands only on a day that's a working day in every one of its **Parties**' **Countries**: one that doesn't moves away from the **Pay date**, and its neighbours further out count from where it lands.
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
One **Cycle**'s dates for one **Pay period**, or one **Off-cycle**'s dates: its **Pay date** and where each **Milestone** of one **Milestone set version** lands. It keeps what it was built from, so later changes never move it. Each is a **Draft**, **Live** or **Superseded**.
_Avoid_: Payroll calendar, timetable, plan

**Off-cycle Schedule**:
A **Schedule** of an **Off-cycle**, its **Milestones** counted out from the **Pay date** it was built with. A later **Schedule version** may have another.
_Avoid_: Off-cycle run, ad hoc schedule

**Draft**:
A **Schedule** generated but not yet approved. There is at most one for each **Pay period** of a **Cycle**, and for each **Off-cycle**, and generating again replaces it. Whoever may approve it, an **Administrator** or an **Operations team member** of the **Payroll team** operating its **Legal Entity**, may discard it instead, whoever made it, and Archiving its **Supplementary cycle**, **Off-cycle**, **Pay group** or **Legal Entity**, or changing its **Cycle**'s **Pay frequency** or **Period start**, discards it.
_Avoid_: Proposal, pending schedule

**Out of date**:
A **Draft** that no longer matches what generating would make now, because something it was built from has changed. It can't be approved until it's generated again.
_Avoid_: Stale, invalid, expired

**Live**:
A **Schedule** that an **Administrator** or an **Operations team member** of the **Payroll team** operating its **Legal Entity** has approved, which never changes and can't be withdrawn: calling off an **Off-cycle** Archives it, and its **Live** **Schedule** stays. There is at most one in force for each **Pay period** of a **Cycle**, and for each **Off-cycle**; approving a **Draft** over it makes the next **Schedule version**, and the earlier becomes **Superseded**.
_Avoid_: Approved, published, final

**Superseded**:
A **Schedule** that was **Live** until a later approval replaced it, kept unchanged and readable.
_Avoid_: Old, archived, replaced, historic

**Schedule version**:
One of the **Live** **Schedules** one **Pay period** of a **Cycle**, or one **Off-cycle**, has had, numbered from 1, the latest in force.
_Avoid_: Revision, schedule history

**Generation**:
One **User**'s run making **Drafts** for one **Cycle**, over one **Pay period** or a run of them, or for one **Off-cycle**. A **Draft** belongs to the latest **Generation** that covered its **Pay period** or **Off-cycle**. One for a **Cycle** is made alone or as part of a **Bulk generation**.
_Avoid_: Run, batch, job, build

**Bulk generation**:
One **User**'s request for a **Generation** of every **Cycle**, none of them Archived, of one **Pay group**, of one **Legal Entity**'s **Pay groups** or of every **Legal Entity**'s, of those they may generate for, over the **Pay periods** that start in a run of months. Which **Cycles** it covers is fixed when it starts, and each succeeds or is skipped alone. It never covers an **Off-cycle**. One that stops partway keeps the **Generations** it made, and whoever started it can generate the rest later, but for any **Legal Entity** they no longer manage, which is skipped. An **Administrator** sees every one, and anyone else only their own.
_Avoid_: Bulk run, batch, mass generation, generate all
