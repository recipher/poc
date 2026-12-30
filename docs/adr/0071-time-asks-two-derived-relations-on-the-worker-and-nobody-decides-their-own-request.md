# Time asks two derived relations on the Worker, and nobody decides their own request

Time v2 lets a **Worker** ask for **Leave** and report **Absence**, and lets an **Approver** decide that **Leave** and record **Time off** for them. An Approver of a Worker is the **Account Owner** of the Worker's **Account**, a **Workforce manager** of it, or an **Administrator**; an **Unallocated** Worker's only Approvers are Administrators. Nobody is their own Approver: a Worker who is also an Account Owner, a Workforce manager or an Administrator has their Leave decided by another. FGA already knows every fact this needs, so **`worker` gains three derived relations, with no new tuples and no new writer, and Time keeps its read-only client** ([0065](./0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)):

```fga
type worker
  relations
    define account_approver: owner from account or workforce_manager from account
    define can_manage_time: account_approver or administrator from platform
    define can_decide_time: can_manage_time but not owner
```

- **`can_manage_time`** is being an Approver: seeing the Worker's Time off, Absence **Types** included, and recording Absence for them. Team's list is ListObjects on it, cached per User ([0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)), and skipped for an Administrator.
- **`can_decide_time`** is approving or declining, recording Leave, correcting and cancelling. `but not owner` makes it "not your own", so the rule lives in the model, and every check, list and ListUsers answers it.
- **`account_approver`** is the Approvers the Account gives, Administrators left out, so the Inbox can ask ListUsers who to tell of a new request and fall back to the Administrators only when the Account gives nobody.
- `owner` on the Worker is My time off, and `administrator` on the platform is Policies.

Checks are live, and no Approver is stored on Time off: whoever holds the relation when they act may act. (_Amended by [0126](./0126-fga-says-what-kind-of-approver-a-user-is-and-time-says-which-step-a-request-is-at.md): a request is decided by the relations its current **Approval step** names, no longer by `can_decide_time`, and Time keeps who passed each step._) Archiving a Worker touches no tuples, so Time's own code refuses new Time off for an **Archived** Worker.

`fga model test` asserts that `can_decide_time` implies `can_manage_time` and both imply `can_view`; that a Worker never holds `can_decide_time` on themself; that a **Payroll manager** holds none of the three; that `account_approver` leaves out Administrators and Payroll managers; and that an Unallocated Worker's only managers are Administrators.

## Considered Options

- **A relation on `account`** (`can_manage_time` on the Worker's Account): it can't say "not your own", which is about the Worker, and it gives no answer for an Unallocated Worker, who has no Account. Time would also have to look up each Worker's Account before every check.
- **Reusing `can_archive`**: today it's the same Users as `can_manage_time`, but it means something else. Changing who may Archive a Worker would silently change who decides their Leave, and an Account Owner who is a Worker on their own Account holds it on themself.
- **A self-approval rule in Time's code** (comparing the asking User's email with the Worker's): every check, list and ListUsers would answer "yes" for the Worker, so Team would list them and the Inbox would ask them to decide their own request, unless each caller remembered to filter. One relation answers it once, everywhere.

## Consequences

- The relations derive from tuples Worker and Account already write, so a change of Owner, Workforce manager or Account changes who manages and decides a Worker's time with no work in Time. Time's cached lists catch up from Worker's and Account's **Events**, or within their expiry.
- An Administrator who is also a Worker manages their own time but can't decide it, so another Administrator, or their Account's Owner or Workforce manager, decides it.
- Teams, groups or line managers can come later as more terms of `can_manage_time` or `account_approver`, without changing what Time asks.
- `account_approver`, `can_manage_time` and `can_decide_time` join the External App contract additively, so neither the Contract level nor the floor moves, and renaming any of them goes by expand and contract ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)).
