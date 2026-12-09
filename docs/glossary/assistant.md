# Assistant

The **Assistant** a **User** can talk to from anywhere in the **Shell**, and the **Conversations** they have with it.

Uses **User** from [Identity](identity.md), and **Shell**, **App** and **Location** from [Platform](platform.md).

## Language

**Assistant**:
The language model a **User** talks to from the **Shell**, whichever **App** they are in. It knows which **App** and **Location** the **User** is at.
_Avoid_: Bot, agent, AI, Claude, copilot

**Conversation**:
One exchange of messages between a **User** and the **Assistant**, kept so the **User** can return to it.
_Avoid_: Chat, thread, Session (a **User** signed in)

**Daily limit**:
How much a **User** may use the **Assistant** in a day, reset at midnight UTC. Once it's reached, they can read their **Conversations** but not send.
_Avoid_: Quota, credits, budget
