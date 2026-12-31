# Identity

Who the people using the product are, how they sign in, and what they may do.

Uses **Shell**, **App** and **Unmigrated Application** from [Platform](platform.md), **Author**, **Owner**, **Worker**, **Account**, **Change**, **Note**, **Archived** and **System** from [Records](records.md), **Notification** and **Notification preference** from [Notifications](notifications.md), **Legal Entity**, **Pay group**, **Schedule**, **Live**, **Operations team**, **Team kind**, **Payroll team**, **HR team**, **Account team**, **Payroll provider**, **Internal payroll provider** and **External payroll provider** from [Entities](entities.md), **Connection** from [Assistant](assistant.md), **Pay run** from [Track](track.md), **Approver**, **Approval workflow** and **Approval step** from [Time](time.md), and **Transfer** and **File request** from [Files](files.md).

## Language

**User**:
A person who signs in once and is then known to the **Shell** and every **App**.
_Avoid_: Account (an **App**'s business record, not a person's sign-in), login

**Administrator**:
A **User** who may see and do anything: every **App**, and every **Worker** and **Account**. The one exception is the files an **Operations team** exchanges: they see that each **Transfer** and **File request** exists, but open its files and message only as an **Operations team member**. Only they see the **Apps** for Administrators: Access, where they manage other **Users**, Service, where they keep the platform and its **Apps** running, and Holidays. Other **Users** don't see those **Apps** at all.
_Avoid_: admin, Access (that's the **App**), superuser, staff, role

**Account Owner**:
A **User** who is the **Owner** of at least one **Account**. They see and change those **Accounts** and their **Workers**, manage their **Account members**, and may do whatever any **Account role** allows on them, but nothing of any other **Account**, nor the files exchanged with their **Workers** in the Files **App**. In the Time **App** they are an **Approver** of those **Accounts**' **Workers**.
_Avoid_: Customer, client admin, Owner (of one record)

**Account member**:
A **User**, other than its **Owner**, given one or more **Account roles** on one **Account** by its **Owner** or an **Administrator**. Their email must have the same domain as the **Owner**'s when they are added, but an **Email change** of theirs, or a later change of **Owner**, leaves them in place. They see the **Account**, its **Notes** and its other Account members, but can't change it, add a **Note** or manage Account members. To give another email the same roles, the **Owner** removes them and adds it. A **User** may be an Account member of any number of **Accounts**, and the **Owner** of others.
_Avoid_: Member (alone), user (of an Account), collaborator, seat, delegate

**Account role**:
What an **Account member** may do on their **Account**, beyond seeing it: **Payroll manager**, **Workforce manager** or **HR manager**.
_Avoid_: Role (alone: Administrators are not a role), permission, access level

**Payroll manager**:
An **Account role** that sees the **Account**'s **Legal Entities**, their **Pay groups** and their **Schedules** in the Entities **App**, and their **Pay runs** in the Track **App**, without changing them, and the Payroll **Unmigrated Application**. They exchange the **Account**'s files in the Files **App**, as its **Owner** does. They see nothing of the **Account**'s **Workers**, except where a file names them.
_Avoid_: Payroll admin, payroll contact

**Workforce manager**:
An **Account role** that sees and changes every **Worker** of the **Account** as its **Owner** can, adds **Workers** to it, and **Archives** and restores them, but can't move a **Worker** to another **Account** or into a **Pay group**. They see a **Worker**'s **Pay group** by name, but nothing of it in the Entities **App**. In the Time **App** they are an **Approver** of the **Account**'s **Workers**.
_Avoid_: Team manager (an **Operations team** is ours, not an **Account**'s), people manager, HR, HR manager (another **Account role**)

**HR manager**:
An **Account role** for the **Account**'s own HR people. They see and do all that a **Workforce manager** does, in every **App**, and may also change the **Account**'s **Approval workflow**, which a **Workforce manager** only sees. It is a role of its own so that an **Approval step** can name one and not the other. A **User** may hold both.
_Avoid_: HR (alone), HR team member (ours, not an **Account**'s), people manager

**Operations team member**:
A **User** an **Administrator** has added to one of our **Operations teams**. What they may do follows from its **Team kind**: a **Payroll team**'s sees and exchanges its files in the Files **App**, and manages the **Legal Entities** it operates in the Entities **App** and their **Pay runs** in Track; an **HR team**'s is an **HR team member**; an **Account team**'s is an **Account team member**; and a Finance or Onboarding team's gains nothing yet. Every member of a team may do the same, and a **User** may be a member of any number. Their email must be at one of our own domains, so an **Email change** to any other ends it. An **Administrator** may add themselves.
_Avoid_: Member (alone), Account member (an **Account**'s, not ours), staff, operator, team lead

**HR team member**:
An **Operations team member** of an **HR team**. They see and change every **Worker** it covers, add **Notes**, change their email, and **Archive** and restore them, but can't add a **Worker**, or move one to another **Account** or into a **Pay group**. In the Time **App** they are an **Approver** of those **Workers**. They see nothing of the files exchanged with them.
_Avoid_: HR (alone), HR manager and Workforce manager (**Account roles**, held by an **Account**'s own people)

**Account team member**:
An **Operations team member** of an **Account team**. They see and change every **Account** it covers, add **Notes** and manage its **Account members**, and see, without changing them, its **Legal Entities**, **Pay groups**, **Schedules** and **Pay runs**. They can't add or **Archive** an **Account** or change its **Owner**, and see nothing of its **Workers** or files.
_Avoid_: Account member (an **Account**'s own, not ours), account manager

**Payroll provider member**:
A **User** an **Administrator** has added to one **Payroll provider**, who exchanges its files in the Files **App** and, in the Entities **App**, sees without changing them the **Pay groups** it runs now, their **Live** **Schedules**, and the **Legal Entities** they belong to or that name it. They see nothing there of **Workers**, or of a **Pay group** another **Payroll provider** runs. Their email must be at one of the domains listed for an **External payroll provider**, or at one of our own for an **Internal payroll provider**, so an **Email change** to any other ends it. It also ends after 6 months unless an **Administrator** renews it, and gives nothing while the **Payroll provider** is **Archived**. A **User** may be a member of any number.
_Avoid_: Member (alone), provider user, provider contact, external user, Payroll manager (an **Account role**)

**Session**:
A **User**'s time signed in, begun by a successful **Sign-in**: one, shared by the **Shell** and every **App**. Signing out anywhere ends it everywhere.
_Avoid_: Login, auth

**Sign-in**:
One attempt by a **User** to start a **Session**, kept by Auth0, whether it succeeded or failed.
_Avoid_: login, History (that's a record's **Changes**, in [Records](records.md))

**Impersonation**:
A **User** (the **Impersonator**) acting as another **User** (the **Impersonated User**) within their own **Session**, without signing in as them, so that the **Shell** and every **App** treat them as that **User**. Only in local development. It ends when the **Impersonator** switches back or the **Session** ends, and can't be nested.
_Avoid_: Sign in as, switch user, sudo, masquerade, Impersonated Session (say a **Session** with an **Impersonation**)

**Impersonator**:
The **Administrator** whose **Session** an **Impersonation** runs in.

**Impersonated User**:
The **User** an **Impersonator** acts as. They are the **Author** of whatever is done during the **Impersonation**.

**Settings**:
The **App** where a **User** changes what is theirs alone: their name, their email, their password, their **Notification preferences** and their **Connections**, which it lists and ends. Every **User** may use it. During an **Impersonation** it shows the **Impersonated User**'s, but for their **Connections**, and changes only their **Notification preferences**.
_Avoid_: Profile, preferences, account settings, Account (an **App**'s business record)

**Email change**:
A **User** moving to a new email, which happens only once they follow the confirmation link sent to it, while signed in as themselves, within a day of starting it. The **User** starts one in **Settings**; whoever may change the email on a **Worker** or **Account** they own may start one for them instead, rather than making someone else its **Owner**. It is refused for an email another **User** has. Once confirmed, their **Session** ends everywhere, so do their **Connections**, their old address is told, and the **Workers** and **Accounts** they own move to the new email, as **Changes** by **System**. **Notifications** they already had stay with the old email.
_Avoid_: Email update, re-verification
