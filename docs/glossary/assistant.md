# Assistant

The **Assistant** a **User** can talk to from anywhere in the **Shell**, and the **Conversations** they have with it; and the **External agents** a **User** lets use the same **Tools**.

Uses **User**, **Impersonation**, **Impersonated User** and **Impersonator** from [Identity](identity.md), and **Shell**, **App** and **Location** from [Platform](platform.md).

## Language

**Assistant**:
The language model a **User** talks to from the **Shell**, whichever **App** they are in. It knows which **App** and **Location** the **User** is at.
_Avoid_: Bot, agent, AI, Claude, copilot

**Conversation**:
One exchange of messages between a **User** and the **Assistant**, kept for 90 days after its last message so the **User** can return to it. During an **Impersonation** it is the **Impersonated User**'s, with the **Impersonator** alongside each message they send.
_Avoid_: Chat, thread, Session (a **User** signed in)

**Tool**:
One thing an **App** offers the **Assistant** and **External agents** to look up or do as the **User**, such as searching Workers. The **Shell** may offer the **Assistant** one of its own.
_Avoid_: Function, plugin, skill, capability

**Proposal**:
An action the **Assistant** asks the **User** to confirm, which does nothing until they do. An **App** words it, through a **Tool**.
_Avoid_: Confirmation (as the thing), pending action, approval, request

**Daily limit**:
How much a **User** may use the **Assistant** in a day, reset at midnight UTC. Once it's reached, they can read their **Conversations** but not send.
_Avoid_: Quota, credits, budget

**Conversation cap**:
How long a **Conversation** may grow before the **User** must start a new one. Once it's reached, they can read the **Conversation** but not send to it.
_Avoid_: Context limit, token limit

**External agent**:
An AI application outside the product, such as Claude, that uses **Tools** as a **User** through a **Connection**. The **Assistant** is not one.
_Avoid_: Agent (alone), client, integration, bot, third-party app

**Connection**:
A **User**'s standing permission for one **External agent** to use **Tools** as them. It is not part of any **Session**, so signing out leaves it in place.
_Avoid_: Connector, linked account, authorisation, grant, Session
