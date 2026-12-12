# Entities copies Workers to list them, and to show an EOR worker's Account its Employer of record

A **Worker** with an **Account** may be paid in a **Pay group** of an **Internal Legal Entity**, which makes them an **EOR worker**. Nothing marks them as one: it follows from their Account and their Pay group, which stay on the Worker, kept by the Worker App ([0061](./0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md)). Their Account's **Owner** and **Payroll managers** need to see where those Workers are paid. They also need to see the Workers of their Account's own **Legal Entities**. So **Entities keeps a Copy of Workers, holding only each Worker's id, name, Account, Pay group and whether they are Archived, filled from Worker's Events** ([0014](./0014-apps-share-data-by-events-into-copies.md)). Each Legal Entity gets a Workers tab, `entities/:id/workers`, filtered by Pay group.

**What an Account's users see of an Internal Legal Entity follows from that Copy.** If the Copy holds a Worker of their Account, not Archived, in one of its Pay groups, then the Account's Owner and Payroll managers (`can_view_legal_entities` on the Account, [0062](./0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)) may open that Legal Entity, as their Employer of record. They see its overview and, on its Workers tab, only their own Account's Workers. Its Pay groups, Holidays and Changes stay hidden. Holidays and Changes are Not permitted at their addresses, but the Pay groups tab's address is the Legal Entity's own, `entities/:id`, where a link to their Employer of record lands: refusing them there would turn away the very Users it was opened for, so it sends them on to the Workers tab instead. Of those same Pay groups they see the Live **Schedules**, under `schedules/:payGroupId`. Access ends at the next request after the Copy loses the Account's last EOR worker there.

The Copy is only for showing Workers. Entities still never refuses a change, or judges whether a Worker is **Misassigned**, by it: that stays with Worker, as 0061 decided. A new `Worker announced` Event, published by Worker's `npm run announce`, fills the Copy for Workers who existed before it ([0045](./0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)).

## Considered Options

- **An `eor` flag kept on the Worker**: it could disagree with the Pay group, and nothing needs EOR to be decided before a Pay group is chosen.
- **A `pay_group` type in FGA, with tuples Worker writes linking each Pay group to each Account with EOR workers in it**: Entities' Check would be one call, but Worker's drain would have to count each Account's Workers per Pay group to know when to delete a tuple. It would also give FGA a type for a record Worker doesn't own. 0062 turned down a `legal_entity` type for the same reason. And Entities would still need a Copy to list the Workers by name.
- **Account users seeing their EOR workers only under Schedules**, as Schedules is where they already reach Pay groups: the Workers list belongs with the Legal Entity, for Account Legal Entities and Internal ones alike.

## Consequences

- Payroll managers see Workers' names for the first time, though `can_view_workers` still keeps them out of the Worker App. A Worker's name links there only for those it lets in.
- A Workforce manager sees nothing new in Entities.
- Moving an EOR worker to another Account moves who can see their Employer of record, without warning: it's in the Worker's **History**.
- Entities' Legal Entities and Schedules lists, for an Account's users, add the Internal Legal Entities and Pay groups its EOR workers are in to what 0062's filter by Account returns.
