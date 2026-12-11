# Entities

The companies that employ and pay **Workers**, ours and our **Accounts'**, and the **Payroll providers** that run their payroll, as the Entities **App** keeps them.

Uses **App** from [Platform](platform.md), **Administrator** from [Identity](identity.md), **Worker**, **Account** and **Archived** from [Records](records.md), and **Country** and **Holiday** from [Holidays](holidays.md).

## Language

**Legal Entity**:
A company registered in one **Country**, under a legal name and, where it has one, a registration number. It is either an **Internal Legal Entity** or belongs to one **Account**, from the moment it is added: it never moves between them.
_Avoid_: Entity, company, employer, organisation

**Internal Legal Entity**:
A **Legal Entity** of ours, belonging to no **Account**.
_Avoid_: Own entity, our entity, house entity

**Pay group**:
The **Workers** of one **Legal Entity** who are paid together, on one **Pay frequency** and one rule for their **Pay dates**. Every **Legal Entity** has at least one, most just one, and a **Pay group** never moves to another.
_Avoid_: Payroll, pay schedule, payroll run

**Pay frequency**:
How often a **Pay group** is paid: Weekly, Fortnightly, Four-weekly, Semi-monthly or Monthly.
_Avoid_: Payroll frequency, pay cycle

**Pay period**:
One of the back-to-back spans of time a **Pay group**'s **Pay frequency** cuts the calendar into, each paid on one **Pay date**. Monthly and Semi-monthly ones follow the calendar; the others are counted from a day the **Pay group** chooses.
_Avoid_: Pay cycle, payroll period, tax period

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
A **Legal Entity**, its **Account** or its **Payroll provider**, as one whose **Country** decides a **Milestone**'s working days. Every **Milestone** has at least one; the **Pay date**'s is its **Legal Entity** alone.
_Avoid_: Stakeholder, participant, owner

**Milestone set version**:
One unchanging state of a **Milestone set**'s **Milestones**, numbered from 1 within it. Each change to its **Milestones** makes a new one, a revert to an older one included, and the latest is the one new schedules are built against.
_Avoid_: Revision, snapshot

**Working week**:
The days of the week a **Country** works, at least one of them. Every **Country**'s is Monday to Friday unless an **Administrator** sets another, in the Entities **App**'s own Settings section, which is not Identity's **Settings** **App**. It has no dates: a change to it holds for every day, past and future.
_Avoid_: Work week, weekend, business week

**Working day**:
A day in its **Country**'s **Working week** that isn't one of its **Holidays**. A day is a working day or it isn't: there are no half days.
_Avoid_: Business day, workday
