# Identity

Who the people using the product are, how they sign in, and what they may do.

Uses **Shell** and **App** from [Platform](platform.md), and **Author** from [Records](records.md).

## Language

**User**:
A person who signs in once and is then known to the **Shell** and every **App**.
_Avoid_: Account (an **App**'s business record, not a person's sign-in), login

**Administrator**:
A **User** allowed to use the **Apps** only for Administrators: Access, where they manage other **Users**, and Service, where they keep the platform and its **Apps** running. Other **Users** don't see those **Apps** at all.
_Avoid_: admin, Access (that's the **App**), superuser, staff

**Session**:
A **User**'s time signed in, begun by a successful **Sign-in**: one, shared by the **Shell** and every **App**. Signing out anywhere ends it everywhere.
_Avoid_: Login, auth

**Sign-in**:
One attempt by a **User** to start a **Session**, kept by Auth0, whether it succeeded or failed.
_Avoid_: login, History (that's a record's **Changes**, in [Records](records.md))

**Impersonation**:
A **User** (the **Impersonator**) acting as another **User** (the **Impersonated User**) within their own **Session**, without signing in as them, so that the **Shell** and every **App** treat them as that **User**. Only in local development. It ends when the **Impersonator** switches back or the **Session** ends, and can't be nested.
_Avoid_: Sign in as, switch user, sudo, masquerade

**Impersonator**:
The **Administrator** whose **Session** an **Impersonation** runs in.

**Impersonated User**:
The **User** an **Impersonator** acts as. They are the **Author** of whatever is done during the **Impersonation**.
