# poc

One product made of separately built and deployed web apps, shown to the user inside a common **Shell**.

## Language

**Shell**:
The frame around every **App**: it owns the navigation and the address the user sees, and shows one **App** at a time inside it.
_Avoid_: Core, platform, host, container

**App**:
A separately deployed part of the product (Home, Worker, Account) that the **Shell** shows. The **Shell** is not an **App**.
_Avoid_: Sub-app, framed app, micro-frontend

**Location**:
Where the user is inside an **App**: its path, query and fragment. The **App** owns it; the **Shell** only follows it.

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

**User**:
A person who signs in once and is then known to the **Shell** and every **App**.
_Avoid_: Account (an **App**'s business record, not a person's sign-in), login

**Session**:
A **User**'s single sign-in, shared by the **Shell** and every **App**. Signing out anywhere ends it everywhere.
_Avoid_: Login, auth
