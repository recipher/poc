# poc

One product made of separately built and deployed web apps, shown to the user inside a common **Shell**.

## Language

**Shell**:
The frame around every **App**: it owns the navigation and the address the user sees, and shows one **App** at a time inside it.
_Avoid_: Core, platform, host, container

**App**:
A separately deployed part of the product (Home, Worker, Account, Access, Service) that the **Shell** shows. The **Shell** is not an **App**.
_Avoid_: Sub-app, framed app, micro-frontend

**Location**:
Where the user is inside an **App**: its path, query and fragment. The **App** owns it; the **Shell** only follows it.

**Isolation**:
An **App** running on its own, without the **Shell**, a **Bridge** or the other **Apps**, so that it can be worked on locally. It shows navigation and a header that look like the **Shell**'s, but only its own entry in the navigation leads anywhere.
_Avoid_: No-shell mode, standalone

**Isolated App**:
An **App** running in **Isolation**. Nothing frames it, and it signs its **User** out itself.

**Shell mode**:
How an **App** runs when it isn't in **Isolation**: shown by the **Shell**, with a **Bridge** on its **Own URL**, and signed out only through the **Shell**. Every deployed **App** runs in **Shell mode**.
_Avoid_: Framed mode, normal mode

**Shell URL**:
The address of a **Location** under the **Shell**, such as `/worker/jobs/42`. Equal to the **Own URL**: either one opens the same page.

**Own URL**:
The address of a **Location** under the **App**'s own domain, such as `/jobs/42` on the Worker's domain. Equal to the **Shell URL**: either one opens the same page.
_Avoid_: Direct URL, standalone URL

**Bridge**:
What an **App** shows when its **Own URL** is opened: the **Shell** with that **App** inside it, keeping the **Own URL** in the address bar.

**Bridged Shell**:
A **Shell** running inside a **Bridge** rather than on its own. Going to an **App** from its navigation leaves the **Bridge** for that **App**'s **Shell URL**.

**Location report**:
An **App** telling the **Shell** its current **Location** and title, so the **Shell** (and any **Bridge** around it) can show them.
_Avoid_: Sync, navigation event

**Navigation request**:
An **App** asking the **Shell** to show a **Location** in another **App**, when the **User** follows a link there.
_Avoid_: Redirect, navigate event

**User**:
A person who signs in once and is then known to the **Shell** and every **App**.
_Avoid_: Account (an **App**'s business record, not a person's sign-in), login

**Administrator**:
A **User** allowed to use the **Apps** only for Administrators: Access, where they manage other **Users**, and Service, where they keep the platform and its **Apps** running. Other **Users** don't see those **Apps** at all.
_Avoid_: admin, Access (that's the **App**), superuser, staff

**Session**:
A **User**'s single sign-in, shared by the **Shell** and every **App**. Signing out anywhere ends it everywhere.
_Avoid_: Login, auth

**Impersonation**:
A **User** (the **Impersonator**) acting as another **User** (the **Impersonated User**) within their own **Session**, without signing in as them, so that the **Shell** and every **App** treat them as that **User**. Only in local development. It ends when the **Impersonator** switches back or the **Session** ends, and can't be nested.
_Avoid_: Sign in as, switch user, sudo, masquerade

**Impersonator**:
The **Administrator** whose **Session** an **Impersonation** runs in.

**Impersonated User**:
The **User** an **Impersonator** acts as. They are the **Author** of whatever is done during the **Impersonation**.

**Author**:
The **User** recorded as having created or last changed a record, as they were at the time.
_Avoid_: Owner (the **User** a record belongs to, not who changed it), creator, editor

**System**:
The **Author** of records that no **User** made.

**Worker**:
A person who does the work, kept by the Worker **App**. Each has at most one **Account**.
_Avoid_: Employee, staff, technician

**Account**:
A business the **Workers** work for, kept by the Account **App**. Not a **User**'s sign-in.
_Avoid_: Customer, client, tenant

**Owner**:
The **User** a **Worker** or **Account** belongs to, known by their email. A **Worker**'s Owner is that **Worker** themself. Every **Worker** and **Account** has exactly one Owner, which can be changed but never removed, and a **User** can own many.
_Avoid_: Contact, assignee, holder

**Archived**:
A **Worker** or **Account** taken out of everyday use without being deleted: left out of lists, still found by its address, and able to be restored. Separate from its status.
_Avoid_: Deleted, removed, inactive

**Change**:
One write to a **Worker** or **Account** that altered it, as kept by the **App** that owns it: it was added, edited, **Archived** or restored, by an **Author**, at a moment, from what it was before to what it was after. Writes to a **Copy** are not **Changes**.
_Avoid_: Audit entry, audit log, revision, version, Event

**History**:
Every **Change** to one **Worker** or **Account**, which can never be altered or removed. A record that existed before **History** was kept starts with a **Change** by **System** that holds its state at that moment.
_Avoid_: Audit log, audit trail, changelog

**Copy**:
An **App**'s read-only record of another **App**'s **Worker** or **Account**, holding only what that **App** needs and kept up to date by the owning **App**'s **Events**.
_Avoid_: Replica, cache, mirror, projection

**Event**:
What an **App** announces when one of its **Workers** or **Accounts** is added, changed, **Archived** or restored, so that other **Apps** can keep their **Copies** up to date.
_Avoid_: Message, notification

**Nudge**:
An **App** telling its open pages that a **Worker** or **Account** they may show has changed, so that they fetch it again. It carries no data. Unlike an **Event**, it goes from an **App** to its own pages, not between **Apps**, and one can be lost.
_Avoid_: Notification, push, live update, message
