# Platform

How the product, made of separately built and deployed web apps, is shown to the user inside a common **Shell**: framing, addresses and navigation between **Apps**.

Uses **User**, **Session**, **Impersonated User** and **Impersonator** from [Identity](identity.md).

## Language

**Shell**:
The frame around every **App**: it owns the navigation and the address the user sees, and shows one **App** at a time inside it.
_Avoid_: Core, platform, host, container

**Shell header**:
The bar across the top of the **Shell**, above whichever **App** it shows, holding what belongs to the **Shell** rather than to any one **App**. An **App** in **Isolation** draws its own.
_Avoid_: Header (alone), top bar, app bar

**App header**:
What every **App** opens with, inside the frame below the **Shell header**: the **App**'s label as the page's heading, then its **Sections** and at most one main action, closed by a line across the frame. Its heading sits exactly where the **App**'s loading and error pages put theirs.
_Avoid_: Header (alone), page header, title bar

**Sections**:
An **App**'s top-level navigation, shown in its **App header** when the **User** may see more than one. Tabs within a page or a record are not **Sections**.
_Avoid_: Tabs, section strip, subnav

**App**:
A separately deployed part of the product (Home, Worker, Account, Access, Service, Inbox, Settings) that the **Shell** shows. The **Shell** is not an **App**.
_Avoid_: Sub-app, framed app, micro-frontend

**External App**:
An **App** built and deployed apart from the **Shell** and the other **Apps**, the way a team outside the platform would build one: Holidays is the first. Still an **App** in every other respect: the **Shell** shows it, and it can run in **Isolation**.
_Avoid_: Team app, remote app, third-party app

**Platform App**:
An **App** built and deployed together with the **Shell**: Home, Worker, Account, Access, Service, Inbox and Settings. Used only to contrast with an **External App**.
_Avoid_: Internal app, core app

**Admission**:
The one change to the platform that makes an **External App** one of the **Apps** the **Shell** shows. After it, the **External App** deploys on its own.
_Avoid_: Registration, onboarding

**Unmigrated Application**:
An application the navigation lists among the **Apps** but the **Shell** doesn't show: choosing it leaves the **Shell**, for the address the **Shell** has for it on that stage. Not an **App**, and inert in **Isolation**. Once it moves into the **Shell**, its **Admission** makes it an **External App**.
_Avoid_: Unframed app, linked app, legacy app

**Contract level**:
How much of the contract between the **Shell** and its **Apps** a given copy of the shared packages understands. It goes up when a breaking change starts.
_Avoid_: Contract version, protocol version

**Contract floor**:
The lowest **Contract level** the platform still serves on a stage. An **External App** below it must re-vendor before it can deploy there.
_Avoid_: Minimum version

**Maintenance**:
An **App**, or the **Shell** and every **App** together, shut to every **User** while work is done on it, with what it would have done in the background waiting until it reopens.
_Avoid_: Maintenance mode, downtime, outage

**Planned Maintenance**:
**Maintenance** an operator has announced ahead of time, which **Users** are warned of until it starts. Announcing it never starts it.
_Avoid_: Scheduled maintenance, maintenance window, downtime notice

**Location**:
Where the user is inside an **App**: its path, query and fragment. The **App** owns it; the **Shell** only follows it.

**Isolation**:
An **App** running on its own, without the **Shell**, a **Bridge** or the other **Apps**, so that it can be worked on locally. It shows navigation and a **Shell header** of its own, like the **Shell**'s, but only its own entry in the navigation leads anywhere.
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

**Page view**:
A **User** arriving at a **Location** in an **App** during a **Session**, whether by moving within the **App**, coming from another, or opening its **Shell URL** or **Own URL**; or leaving the **Shell** for an **Unmigrated Application**. A change of title alone isn't one. During an **Impersonation** it is the **Impersonated User**'s, with the **Impersonator** alongside.
_Avoid_: Navigation event, hit, pageview event

**Trail**:
Every **Page view** of one **Session**, in order, across the **Shell** and every **App**.
_Avoid_: Clickstream, journey, session log
