# Notifications

What the product tells a **User** about things they may want to know, and how they read it.

Uses **User** from [Identity](identity.md), **App** from [Platform](platform.md), **Owner**, **Author** and **Change** from [Records](records.md), **Administrator** from [Identity](identity.md), and **Sync** from [Holidays](holidays.md).

## Language

**Notification**:
A message to one **User** about something they may want to know, from one **App**, which they can read and mark read or unread. A **User** is told about a **Change** to a **Worker** or **Account** they are, or were until that **Change**, the **Owner** of, unless they or **System** are its **Author**. The **Administrator** who started a **Sync** is told when it finishes, whether or not it failed.
_Avoid_: Alert, message, Event (that goes from **App** to **App**), Nudge (that goes from an **App** to its own pages)

**Inbox**:
The **App** where a **User** reads all their **Notifications**, from every **App**, and marks them read, unread or **Done**.
_Avoid_: Notification centre, feed

**Done**:
A **Notification** its **User** has put away, out of the **Inbox**'s list and the header, without losing it. It is read, and can be moved back to the **Inbox**.
_Avoid_: Archived (a **Worker** or **Account** taken out of use), dismissed, cleared
