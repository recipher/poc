# Glossary Map

One product made of separately built and deployed web apps, shown to the user inside a common **Shell**. Each term is defined in exactly one context; the others use it as defined there.

## Contexts

- [Platform](docs/glossary/platform.md): the **Shell**, the **Apps** it shows, and the addresses and navigation between them
- [Identity](docs/glossary/identity.md): **Users**, their **Sessions**, **Administrators**, **Impersonation** and **Settings**
- [Records](docs/glossary/records.md): **Workers** and **Accounts**, their **Notes**, the **History** of them, of **Holidays**, of **Legal Entities** and of Time's records, and the **Events**, **Copies** and **Nudges** that share them
- [Notifications](docs/glossary/notifications.md): the **Notifications** a **User** is sent, and reads
- [Holidays](docs/glossary/holidays.md): the **Holidays** of every **Country** and **Region**, the **Sync** that brings them in, and each **Country**'s **Working week**
- [Entities](docs/glossary/entities.md): the **Legal Entities** that employ and pay **Workers**, ours and our **Accounts'**, the **Pay groups** each pays them in, the **Payroll providers** that run their payroll, the **Operations teams** that operate them, and the **Milestone sets** of their **Pay periods**' work
- [Assistant](docs/glossary/assistant.md): the **Assistant** a **User** talks to from the **Shell**, their **Conversations** with it, and the **External agents** they connect
- [Time](docs/glossary/time.md): the **Leave** and **Absence** of **Workers**, their **Types**, and the **Policies** that decide them
- [Track](docs/glossary/track.md): the **Pay runs** that track progress against **Live** **Schedules**, their **Milestones**, and whether they are **Overdue**
- [Files](docs/glossary/files.md): the **Transfers** and **File requests** by which our **Operations teams** exchange files with **Counterparties**
- [Payroll](docs/glossary/payroll.md): the **Pay** of **Workers** in each **Pay run**
- [Expenses](docs/glossary/expenses.md): the **Expenses** **Workers** claim back, and their approval
- [Design](docs/glossary/design.md): how the **Shell** and every **App** look and are put together: **Tones**, **Category colours**, **Foundations** and **Patterns**

## Relationships

- **Identity → Platform**: a **User**'s **Session** is shared by the **Shell** and every **App**; only **Administrators** see the Access and Service **Apps**
- **Identity → Records**: every **Worker** and **Account** has a **User** as its **Owner**, an **Account** may have other **Users** as its **Account members**, and every **Change** a **User** or **System** as its **Author**; Access makes each **Owner** a **User** from **Events**
- **Platform → Records**: each **App** keeps its own records, and shares them with other **Apps** only through **Events** into **Copies**
- **Identity → Notifications**: every **Notification** is to one **User**, who sets their **Notification preferences** in **Settings**
- **Records → Notifications**: a **Change** to a **Worker** or **Account** is told to its **Owners** as **Notifications**
- **Identity → Holidays**: only **Administrators** see the Holidays **App**, and every **User** may ask the **Assistant** about **Holidays**
- **Holidays → Records**: every **Holiday** has a **History**, whose **Changes** are by an **Administrator** or, for **Sync**'s, by **System**
- **Holidays → Notifications**: the **Administrator** who started a **Sync** is told when it finishes
- **Platform → Assistant**: the **Shell**, not any **App**, offers the **Assistant**, which knows the **App** and **Location** the **User** is at
- **Identity → Assistant**: every **Conversation** and every **Connection** is one **User**'s
- **Entities → Records**: a **Worker** is paid in at most one **Pay group**, of a **Legal Entity** in the **Worker**'s **Country** that is either Internal or its **Account**'s; a **Worker** with an **Account** paid by an **Internal Legal Entity** is an **EOR worker**, and that **Legal Entity** their **Employer of record**
- **Records → Entities**: a **Legal Entity** that isn't an **Internal Legal Entity** belongs to one **Account**, and each **App** keeps a **Copy** of the other's; an **Account**'s **Closures** and **Worked Holidays** are kept with it and reach Entities in its **Copy**
- **Identity → Entities**: **Administrators** see all of the Entities **App**; an **Operations team member** of a **Payroll team** sees and manages the **Legal Entities** their team operates, with their **Pay groups**, **Schedules** and **Workers**; an **Account Owner** or **Payroll manager** sees only their **Accounts**' **Legal Entities**, **Pay groups**, **Schedules** and **Workers** there, and the **Employer of record** of their **Accounts**' **EOR workers**; an **Account team member** sees the **Legal Entities**, **Pay groups** and **Schedules** of the **Accounts** their team covers; a **Payroll provider member** sees only the **Pay groups** their **Payroll providers** run, with their **Schedules** and **Legal Entities**
- **Entities → Records**: an **HR team** covers the **Workers**, and an **Account team** the **Accounts**, in its **Country** or **Region**, and its members see and change them
- **Holidays → Entities**: every **Legal Entity** is registered in one **Country**, whose **Holidays** and **Working week** decide its **Pay dates**' **Working days**, and every **Payroll provider** and **Operations team** is in one **Country**; the **Countries** of a **Milestone**'s **Parties** decide its **Working days**
- **Entities → Records**: every **Legal Entity** has a **History**, whose **Changes** are by an **Administrator**, an **Operations team member** of the **Payroll team** operating it, or **System**
- **Records → Time**: a **Worker**'s **Effective Policy** comes from their **Account**, **Country** and **Region**, and their **Entitlements** are cut down to the part of the **Leave year** between their **Start date** and **Leaving date**
- **Identity → Time**: a **Worker**'s **Approvers** are their **Account**'s **Account Owner**, **Workforce managers** and **HR managers**, the **HR team members** who cover them, and every **Administrator**; only **Administrators** set **Policies**
- **Time → Notifications**: a request for **Leave** is told to the **Worker**'s **Account**'s **Approvers**, what others do to a **Worker**'s **Time off** is told to the **Worker**, and so, once, is a **Carry-over** about to expire with days unused
- **Time → Records**: every **Time off**, **Type**, **Policy** and **Carry-over** has a **History**, and Time announces **Events** for **Time off** and **Types**, and for a **Carry-over** about to expire; an **Adjustment** has neither
- **Holidays → Time**: a **Worker**'s **Leave** and **Absence** are counted in their own **Working days**, from their **Country**'s **Working week** and **Holidays**
- **Entities → Time**: those **Working days** also follow the **Closures** and **Worked Holidays** of the **Legal Entity** that pays the **Worker**
- **Entities → Track**: every **Live** **Schedule** becomes a **Pay run** in Track, carrying its **Milestones** and planned dates
- **Identity → Track**: **Administrators** update **Pay runs** and add **Notes**, as an **Operations team member** of a **Payroll team** does for the **Legal Entities** their team operates; **Account Owners**, **Payroll managers** and **Account team members** view them read-only; **Workers** have no access
- **Entities → Notifications**: someone added to an **Operations team** or **Payroll provider** is told they now have access, a team's members and **Administrators** that an **Administrator** added themselves to it, and **Administrators** that memberships are about to end or an **Overseas basis** is due for review
- **Entities → Files**: a **Transfer** or **File request** is about one **Legal Entity**, whose **Operations team** exchanges it, or has an **Operations team** of its own where there is none; a **Payroll provider** may be its **Counterparty**, and outside the UK gets our files only while its **Overseas basis** is in force; and a **Legal Entity**'s **Pay groups** decide which **Workers**, **Accounts** and **Payroll providers** are **Connected** to it
- **Identity → Files**: an **Operations team member** of a **Payroll team** sees and exchanges its files; an **Administrator** sees that they exist, but opens them only as a member; a **Payroll provider member** exchanges the files of their **Payroll providers**; an **Account Owner** or **Payroll manager** exchanges those of their **Accounts**, but never sees those of the **Accounts**' **Workers**
- **Records → Files**: a **Worker** or an **Account** may be the **Counterparty** of a **Transfer** or **File request**, and a **Worker** exchanges only their own
- **Files → Notifications**: each person on the receiving side of a **Transfer** or **File request** is told of it, and **Administrators** of every one **Reported** or a **Misdelivery**
- **Files → Assistant**: a **User** may ask the **Assistant**, or an **External agent**, about the **Transfers** and **File requests** they can see, but is never told a title, message or file name
- **Track → Payroll**: a **Worker**'s **Pay** is for one **Pay run**, whose progress stays in Track
- **Expenses → Payroll**: an approved **Expense** is paid in the **Worker**'s **Pay**
- **Identity → Payroll**: **Administrators**, **Account Owners** and **Payroll managers** see the Payroll **App**
- **Identity → Expenses**: only **Administrators** see the Expenses **App**
