# Notifications

What the product tells a **User** about things they may want to know, and how they read it.

Uses **User** from [Identity](identity.md), **App** and **Shell header** from [Platform](platform.md), **Owner**, **Author** and **Change** from [Records](records.md), **Administrator**, **HR team member** and **Email change** from [Identity](identity.md), **Sync** from [Holidays](holidays.md), **Settings** from [Identity](identity.md), **Working pattern**, **Approval step** and **Recount** from [Time](time.md), **Operations team**, **HR team**, **Payroll provider** and **Bulk generation** from [Entities](entities.md), and **Transfer**, **File request**, **Reported** and **Misdelivery** from [Files](files.md).

## Language

**Notification**:
A message to one **User** about something they may want to know, from one **App**, which they can read and mark read or unread. A **User** is told about a **Change** to a **Worker** or **Account** they are, or were until that **Change**, the **Owner** of, unless they or **System** are its **Author**. The **Administrator** who started a **Sync** is told when it finishes, whether or not it failed. The one who started a **Bulk generation** is told when it finishes or stops itself. When a request for **Leave** reaches an **Approval step**, those in the **Worker**'s **Account** who may pass it are told; when there are none, the **HR team members** it names; and when nobody may pass it, every **Administrator**. While it waits there, everyone who may pass it is reminded, after 3 days, then every 7, and once when the **Leave** is about to start. A **Worker** is told of every **Change** another **User** makes to their **Time off**, but of an **Approval step** passed only when it was the last, and never of **System**'s, but for a **Recount** that leaves their request **Approved**; and of every change another **User** makes to their **Working pattern**. **System** also tells a **Worker** that days of a **Carry-over** are about to **Lapse**, once, before it expires. Each person on the side that receives a **Transfer** or **File request** is told of it, and never its title or what its files are.
_Avoid_: Alert, message, Event (that goes from **App** to **App**), Nudge (that goes from an **App** to its own pages)

**Inbox**:
The **App** where a **User** reads all their **Notifications**, from every **App**, and marks them read, unread or **Done**.
_Avoid_: Notification centre, feed

**Done**:
A **Notification** its **User** has put away, out of the **Inbox**'s list and the **Shell header**, without losing it. It is read, and can be moved back to the **Inbox**.
_Avoid_: Archived (a **Worker** or **Account** taken out of use), dismissed, cleared

**Channel**:
A way a **Notification** reaches its **User**: **In-app**, in the **Inbox** and the **Shell header**, or **Email**.
_Avoid_: Medium, transport, provider

**Notification preference**:
A **User**'s choice, for one **App** and one **Channel**, of whether they are told about what that **App**'s **Notifications** cover. Time has two: one for requests a **User** may decide, reminders included, and one for everything else. A **User** may turn every **App** off on every **Channel**, but a few **Notifications** ignore their choice: those about an **Email change**, a **Transfer** that is **Reported** or a **Misdelivery**, and being given access to an **Operations team** or **Payroll provider**. Until they choose, **In-app** is on and **Email** off, except for the Files **App**, where both are on. They are set in **Settings**.
_Avoid_: Subscription, opt-out, notification setting
