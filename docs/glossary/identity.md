# Identity

Who the people using the product are, how they sign in, and what they may do.

Uses **Shell** and **App** from [Platform](platform.md), **Author**, **Owner**, **Worker**, **Account**, **Change** and **System** from [Records](records.md), **Notification** and **Notification preference** from [Notifications](notifications.md).

## Language

**User**:
A person who signs in once and is then known to the **Shell** and every **App**.
_Avoid_: Account (an **App**'s business record, not a person's sign-in), login

**Administrator**:
A **User** who may see and do anything: every **App**, and every **Worker** and **Account**. Only they see the **Apps** for Administrators: Access, where they manage other **Users**, Service, where they keep the platform and its **Apps** running, and Holidays. Other **Users** don't see those **Apps** at all.
_Avoid_: admin, Access (that's the **App**), superuser, staff, role

**Account Owner**:
A **User** who is the **Owner** of at least one **Account**. They see and change those **Accounts** and their **Workers**, and nothing of any other.
_Avoid_: Customer, client admin, Owner (of one record)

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
The **App** where a **User** changes what is theirs alone: their name, their email, their password and their **Notification preferences**. Every **User** may use it. During an **Impersonation** it shows the **Impersonated User**'s, and changes only their **Notification preferences**.
_Avoid_: Profile, preferences, account settings, Account (an **App**'s business record)

**Email change**:
A **User** moving to a new email, which happens only once they follow the confirmation link sent to it, while signed in as themselves, within a day of starting it. The **User** starts one in **Settings**; whoever may change the email on a **Worker** or **Account** they own may start one for them instead, rather than making someone else its **Owner**. It is refused for an email another **User** has. Once confirmed, their **Session** ends everywhere, their old address is told, and the **Workers** and **Accounts** they own move to the new email, as **Changes** by **System**. **Notifications** they already had stay with the old email.
_Avoid_: Email update, re-verification
