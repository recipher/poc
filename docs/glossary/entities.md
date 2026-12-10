# Entities

The companies that employ and pay **Workers**, ours and our **Accounts'**, and the **Payroll providers** that run their payroll, as the Entities **App** keeps them.

Uses **App** from [Platform](platform.md), **Administrator** from [Identity](identity.md), **Worker**, **Account** and **Archived** from [Records](records.md), and **Country** from [Holidays](holidays.md).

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
