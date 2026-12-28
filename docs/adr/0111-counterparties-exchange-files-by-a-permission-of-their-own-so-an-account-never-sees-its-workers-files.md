# Counterparties exchange files by a permission of their own, so an Account never sees its Workers' files

Status: Proposed

A **Transfer** or **File request** has two sides: an **Operations team** and one **Counterparty**, which is a **Payroll provider**, an **Account** or a **Worker**. Everywhere else an **Account Owner** sees whatever belongs to their **Workers**, so asking `can_view` on the Worker would show them that Worker's payslips, passport and bank details. So **who exchanges a Counterparty's files is a relation of its own, `can_exchange_files`, on the Counterparty's record. Nobody outside the two sides learns that a Transfer exists, except an Administrator.**

```fga
type worker
  relations
    define can_exchange_files: owner
type account
  relations
    define can_exchange_files: owner or payroll_manager
type operations_team        # beside the relations in 0109
  relations
    define can_recall_files: member or administrator from platform
```

`payroll_provider` has `can_exchange_files: member` already ([0110](./0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)), and so does `operations_team` ([0109](./0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)).

**A Transfer is for the whole Counterparty, never a named person.** Whoever holds the relation now sees everything their side still has, from before they joined too. Whoever loses it loses everything at once, what they sent themselves included. Staff see who can open a Transfer before they send it.

**Files asks about the two sides, never the Transfer.** It finds the record's team and Counterparty in its own database and asks `can_exchange_files` on each, so no Transfer or File request goes into FGA. Lists filter by ListObjects for the same relation on each of the four types, cached as in [0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md). A Counterparty's own page then asks about each record that list names, uncached, so whoever leaves loses everything on their next request. A **User** on both sides holds both kinds of access, but does each thing as one side, which the record keeps.

**An Administrator may recall what our staff sent** without being a member. It discloses nothing, and a file sent to the wrong place can't wait. They can't recall what a Counterparty sent, or change, complete or cancel a File request.

**Everyone who could exchange a file sees the Files App**, with or without a Transfer yet, because a Counterparty may send without being asked:

- One fixed tuple, `app:files#viewer_app@app:worker`, brings in every Worker and Account Owner, because `member` on `app:worker` already covers both. It passes on neither **Workforce managers** nor `can_create`.
- The Account App also keeps `payroll_manager` on `app:files`, as it does on `app:entities` ([0062](./0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)).
- Entities keeps a relation there for each of its two kinds of member.

**What FGA can't say, Files' own code refuses**, because Archiving a Worker, Account or Legal Entity touches no tuples, and FGA doesn't know who runs a **Legal Entity**'s payroll:

- When a Worker or Account is **Archived**, its people keep what they have and may answer an **Open** File request. Nothing else new goes either way until it's restored.
- When a Payroll provider stops running any payroll for a Legal Entity, its members keep the Transfers they have, and may answer an Open File request about it, but can't otherwise send about it.
- When a **Legal Entity** is Archived, the same holds for everything about it. Nothing is cancelled for it, and a Worker still in one of its **Pay groups** can't be sent anything new until they're moved or it's restored.

## Considered Options

- **`can_view` on the Worker and the Account**, as Time first did for its lists: no new relations, but an Account Owner would read their Workers' files, and a **Workforce manager** both theirs and the Account's.
- **Naming the people a Transfer is for**: tighter, but it's stranded when they're away or leave, and Files would hold a rule of its own about who sees what.
- **Workforce managers too, for every file**: they'd see everyone's pay, which their role doesn't show them.
- **Splitting an Account's files by File kind**: closer to what each role does, but one wrongly picked kind would disclose someone's pay.
- **A `transfer` type in FGA**: one Check per record, but Files would need a write client, an outbox and a drain, and every change of a Legal Entity's team would move the tuples of all its Transfers.

## Consequences

- An Account that needs a Worker's contract is sent it as a Transfer of its own, even for an **EOR worker**.
- A **Payroll manager** sees no Workers elsewhere, but payroll files they open may name them.
- A provider's members can keep a Transfer about a Legal Entity they no longer see in Entities. Staff end that sooner by recalling it.
- The Account App's existing Payroll managers need a backfill of the new tuple.
- Files needs FGA's ListUsers to show who can open a Transfer, and to refuse sending to, or asking, a Payroll provider with no members.
- `can_exchange_files`, `can_recall_files` and the new relations on `app` join the External App contract additively ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)).
