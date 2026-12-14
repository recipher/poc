# A Timesheet requirement applies from a date, the one dated setting on a Policy

A **Policy** sets each **Worker**'s **Timesheet**: **Required**, **Optional** or **Off**. Like the **Leave year**, it's set on the **Default Policy** (shipped as Off) and may be set again on a **Country Policy** or an **Account Policy**, where a blank setting leaves it to the layer above. An **Account Policy** may raise its **Country**'s setting (Off, then Optional, then Required) but never lower it, as it can't withdraw a **Type** its **Country Policy** offers.

**Required carries the date it applies from**, which defaults to the day it's set, may be in the future, and stays editable. A blank setting inherits the date along with the state. A **Worker** must record each day from the latest of their **Start date** and that date, up to and including their **Leaving date**. Days before it may be recorded where the **Timesheet** allows it, but are never missing. Without the date, turning the requirement on would make every day since each **Worker**'s **Start date** look missing, to their reminders, to their **Approvers** and to an inspector.

Every other part of a **Policy** is undated ([0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md)), and this one keeps to that apart from the date. Whether a past day needed a record is worked out from today's **Effective Policy**, not from what applied on the day.

## Considered Options

- **Required since each Worker's Start date**: no date to keep, but every Worker's whole employment turns missing the moment the requirement is turned on.
- **Effective-dating the whole Policy**, so a Worker's past days follow the setting that applied on each day: the time axis [0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md) turned down, for an edge only a move between Countries or Accounts reaches.
- **A fourth state, "kept elsewhere"**, for Countries where Time can't be the legal record (Brazil, Chile): it would act exactly like Off, so it's Off.

## Consequences

- A **Worker** who moves to a **Country** or **Account** whose requirement started before the move has their days before it judged by the new **Policy**, so those days can look missing. This is accepted for v1: reminders look only at recent days.
- An **Administrator** who moves the date earlier makes the days between missing. The **Policy**'s **History** says when it was changed.
- When a **Worker**'s **Timesheet** turns Off, the days they already recorded are kept, and are still shown to them, their **Approvers** and **Administrators**, read-only.
