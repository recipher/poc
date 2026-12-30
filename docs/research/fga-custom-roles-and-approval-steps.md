# How does Auth0 FGA model roles customers define, and what should our fixed roles avoid?

Research for [#1545](https://github.com/recipher/poc/issues/1545), part of the map [#1543](https://github.com/recipher/poc/issues/1543). Researched 30 December 2026 against `docs.fga.dev`, `openfga.dev`, the OpenFGA source at `aba8263` and its sample stores at `6802b4d`, and our repository at `823956d5`. "The docs" below means those two sites. **Inference** marks our own reasoning, and **Tested** marks what we ran ([section 6](#6-what-was-tested)).

## Answer

- **Adding HR manager as a fixed relation is what the docs recommend, and it doesn't block custom roles.** Auth0's rule of thumb is "If end-users can define it, store it in tuples. If it's built into your application, define it in the model" ([design principles](https://docs.fga.dev/best-practices/modeling-design-principles)). Its advice for products with both is a hybrid: built-in roles stay relations, and custom roles join them as a `role` type. So Payroll manager, Workforce manager and HR manager never need to move.
- **Custom roles attach to permissions, not to roles.** Each permission a custom role may give gains `[role#assignee]`. What would make that hard here is every place that asks for a role by name instead of a permission. Four relations on `worker` do, and so do `app`, the tuple drain and Home.
- **The most useful thing to do now: put permissions on `account`, and have `worker` read those.** For example, `can_manage_workers` on `account`, read by `worker` as `can_manage_workers from account`. It changes the model only, needs no new tuples, and leaves one line per permission to extend later.
- **The main trap: on `worker`, `can_edit` is `can_view`.** Adding HR manager to `can_view` so that they can see a Worker also lets them change that Worker.
- **Approval steps: the docs have no recipe for them.** Their samples model who may approve a request, never which step it's at. Four designs could work ([section 4](#4-approval-steps-where-a-permission-depends-on-one-requests-state)). The main divide is whether FGA or Time's database holds the current step. [#1549](https://github.com/recipher/poc/issues/1549) chooses.
- **Whichever design wins, a condition or contextual tuple can't answer "which requests wait for me?" at scale.** Request context is one value for the whole ListObjects call, and contextual tuples stop at 100 a request.

## 1. What the docs recommend

Auth0 FGA and OpenFGA publish the same guide, with three approaches ([Modeling roles](https://docs.fga.dev/best-practices/modeling-roles)):

| Approach                      | The docs say it's for                                                                  | How a permission is defined                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Relations as roles**        | Static, predefined roles: "If roles are static, this is always the preferred approach" | `define can_x: admin or project_admin`                                                                |
| **Simple user-defined roles** | Roles an organisation defines for itself, with the same members everywhere in it       | `define can_x: [role#assignee] or admin`                                                              |
| **Role assignments**          | One custom role reused on many objects, with different members on each                 | `define can_x: can_x from role_assignment`, where the assignment needs `assignee and can_x from role` |

- **They're meant to be mixed.** "Combine static relations for well-known roles with dynamic roles for custom ones", and "We recommend to always use static roles when they are known in advance" (same guide).
- **Adding a built-in role is cheap.** It "happens infrequently and doesn't require data migration" ([design principles](https://docs.fga.dev/best-practices/modeling-design-principles)).
- **A new permission doesn't reach existing custom roles.** Someone adds it to each role by writing a tuple; the guide leaves that to the customer.
- **Avoid a meta-model**, one generic `resource` type that can represent anything. The docs say it is harder to audit, slower to evaluate, and mixes types in ListObjects answers (design principles).

**Which would fit us (inference).** An Account role is held on one Account, so an Account that defines its own roles fits **simple user-defined roles**. **Role assignments** earns its complexity only if one role definition is shared by many Accounts, such as by an Account Owner with several.

## 2. What custom roles cost

### Tuples

For a role with P permissions, on A Accounts, with H holders on each:

| Approach                                         | Tuples          | Example: 1,000 Accounts, 2 roles each, P = 5, H = 3 |
| ------------------------------------------------ | --------------- | --------------------------------------------------- |
| Relations as roles (today)                       | A × H           | 6,000                                               |
| Simple user-defined, one role object per Account | A × (P + H)     | 16,000                                              |
| Role assignments, definitions shared             | P + A × (2 + H) | 10,010                                              |
| Role assignments, definitions per Account        | A × (P + 2 + H) | 20,000                                              |

This is our arithmetic from the guide's tuples, and leaves out the `app`-level tuples in section 3. Auth0's limits are 50,000 tuples on the Free Trial, which `qa` uses ([ADR 0039](../adr/0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md)), and 10 million on Enterprise ([Subscription plans](https://docs.fga.dev/subscription-plans)).

### Model changes

- **Once, to introduce them:** a `role` type, and `[role#assignee]` on each permission they may give. A new role after that is tuples only: "No model changes needed for new role instances" ([Modeling roles](https://docs.fga.dev/best-practices/modeling-roles)).
- **Size isn't a constraint.** The limit is 400 KB serialised ([Subscription plans](https://docs.fga.dev/subscription-plans)). Ours is about 11 KB as JSON (tested).

### Calls

| Call            | Calls made                                                                                  | What gets dearer                                                                                                                                                                                          | Auth0 FGA's limits                                                                                                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Check**       | Still one per question                                                                      | Latency. The guide ranks relations fastest, user-defined roles as a "moderate performance impact" and role assignments as the "highest". It gives no figures                                              | 20 a second on the Free Trial, 500 on Enterprise. Each item in a BatchCheck counts ([plans](https://docs.fga.dev/subscription-plans))                                                                                                                                                                |
| **ListObjects** | Still one per list                                                                          | "Relations with 'and' or 'but not' are more expensive to evaluate than relations with 'or'" ([ListObjects](https://docs.fga.dev/integration/perform-list-objects)). Role assignments use `and` throughout | 10 a minute, or 20 a second. At most 10,000 objects or 3 seconds, whichever comes first ([API](https://docs.fga.dev/api/service/relationship-queries/list-objects))                                                                                                                                  |
| **ListUsers**   | Still one per question. It returns the Users in a role, not the role, when asked for `user` | `and` and `but not` are "particularly expensive" ([ListUsers](https://docs.fga.dev/integration/perform-list-users))                                                                                       | 10 a minute, or 5 a second. **At most 250 users** or 3 seconds, whichever comes first ([API](https://docs.fga.dev/api/service/relationship-queries/list-users)). A self-hosted OpenFGA defaults to 1,000 ([source](https://github.com/openfga/openfga/blob/aba8263/pkg/server/config/config.go#L35)) |

Our [earlier benchmark](https://github.com/recipher/poc/blob/research/fga-userset-check-scaling/docs/research/fga-userset-check-scaling.md) found that usersets are fast on this engine unless a relation refers to itself. `[role#assignee]` doesn't, as long as a role can't hold another role (inference).

## 3. What would make the move hard here

Ordered by how much adding HR manager would worsen it. The remedies are inference.

### Role names inside `worker`

`can_view`, `can_change_email`, `can_archive` and `account_approver` on `worker` each name `workforce_manager from account` ([model.fga](../../packages/fga/model/model.fga)). A custom role could never reach a Worker through them, because its tuples say what it may do on the Account, not which fixed role it is. Naming `hr_manager from account` beside each one doubles the lines to unpick.

**Do instead:** name what the role allows, once, on `account`:

```fga
type account
  relations
    define hr_manager: [user]
    define can_manage_workers: owner or workforce_manager or hr_manager
type worker
  relations
    define can_archive: can_manage_workers from account or covered_by_hr or administrator from platform
```

Custom roles later change one line, to `[role#assignee] or owner or …`, and nothing on `worker`. In a copy of our model with this change, a custom role holder could view and archive the Account's Workers, and appeared in ListObjects and ListUsers (tested).

Two cautions:

- **One permission per thing a customer might grant apart.** Managing Workers and approving Leave shouldn't share a relation. In the same test, a role given only `can_manage_workers` couldn't decide time.
- **Say whether HR manager is in each one.** The sketch above isn't a decision: [#1546](https://github.com/recipher/poc/issues/1546) settles what HR manager may do.

### `can_edit` is `can_view` on `worker`

`define can_edit: can_view` means nobody can see a Worker without being able to change them. A read-only role, fixed or custom, can't exist until the two are split. If HR manager should only see Workers and approve Leave, the split has to come first. Splitting is a model change, since nothing is written to either relation.

### Role names on `app`

`app` has `payroll_manager` and `workforce_manager` relations, written while a User holds the role on **any** Account, and `shared_view` and `creator` name them. The drain lists each pair by hand, as in `roleHolderOf("app:worker", "workforce_manager")` ([account-tuples.server.ts](../../packages/account/app/data/account-tuples.server.ts)). A custom role has no name to put there: what matters is whether any of its permissions needs that App.

HR manager needs to get into Worker and Time, and Time takes its viewers from Worker through `viewers_of` ([ADR 0065](../adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). The options:

| Option                                                     | For                                                                                                                                        | Against                                                                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `hr_manager` on `app`, as the others                       | Matches [ADR 0062](../adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md). Home can ask for it by name | One more name that custom roles can't use                                                                                                 |
| The existing `account_member`, written on `app:worker` too | No model change. It already gives viewing without creating, whatever the role, so custom roles can use it                                  | Its comment and meaning widen from "on `app:account`" to "may open this App". Home would have to ask something else to know an HR manager |
| Reuse `workforce_manager` on `app:worker`                  | Nothing to add                                                                                                                             | It is also in `creator`, so HR managers could add Workers, and Home would call them Workforce managers. **Avoid**                         |

### The role's stored name is its relation's name

`roles` in `account_members` holds the FGA relation's name, limited by a check constraint ([values.ts](../../packages/account/db/values.ts), [migration](../../packages/account/db/migrations/2026122400_create_account_members.ts)). That's fine for fixed roles, and adding one needs a migration to widen the constraint. Custom roles would need ids and a table of their own beside it.

**Avoid carrying the assumption into Time.** If a workflow step stores the bare string `hr_manager`, and code uses it as a relation name, a custom role can't be a step's approver without migrating every workflow. Store what kind of approver it is as well, such as `{ kind: "account_role", role: "hr_manager" }`, so that `{ kind: "custom_role", id }` can be added. Events already carry roles as open strings, for this reason ([events](../../packages/events/src/index.ts)).

### Smaller points

- **Names.** The glossary lists "HR manager" under _Avoid_ for an **HR team member** ([identity.md](../glossary/identity.md)), and the model has `hr_member`, `hr_team_member` and `covered_by_hr`, which mean our own staff. The new role needs that entry changed, and a relation name that can't be mistaken for those.
- **Apps should ask for permissions, not roles.** They mostly do already. The exception is Home, which asks for `workforce_manager` and `payroll_manager` on `app` ([sections.server.ts](../../packages/home/app/data/sections.server.ts)).
- **Every new relation an External App asks for joins the contract.** Adding is free, and renaming goes by expand and contract ([ADR 0024](../adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). So choose permission names that still make sense once custom roles exist.

### Left for the custom roles effort

- **FGA can't keep a role inside its Account.** A type restriction limits the type, not which object, so `[role#assignee]` accepts any Account's role. The Account App would have to refuse to write another Account's.
- **Changing a role changes everyone who holds it.** The drain would have to clear all their cached lists ([ADR 0035](../adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)).
- **Whoever defines roles can grant power.** [ADR 0123](../adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md) already stops Account team members giving their own team a role. Defining roles needs the same care.

## 4. Approval steps, where a permission depends on one request's state

### What the docs offer

We searched both sites and every sample store for "approv" and "workflow". **Nothing covers ordered steps.** The nearest:

- **An object per request.** The [HR guide](https://openfga.dev/docs/industries/human-resources) and its [sample model](https://github.com/openfga/sample-stores/blob/main/stores/human-resources/model.fga) have a `time_off` type with `define can_approve: approver or company_can_manage_employees from employee`. It holds no state, so approving a request twice is still allowed as far as FGA knows. [Expenses](https://github.com/openfga/sample-stores/tree/main/stores/expenses) is the same, with an approver derived from the manager.
- **State as a stored flag.** `user:*` written on a relation works as a true or false value ([Modeling ABAC](https://docs.fga.dev/best-practices/modeling-abac)). The guide says to "use stored attributes for stable data, request-time attributes for dynamic data".
- **State as a condition.** The [CRM guide](https://openfga.dev/docs/industries/crm) suggests, in one sentence, conditions so that an approval is "only allowed when the opportunity's stage matches a runtime parameter".
- **State as contextual tuples**, sent with a request and never stored. The limit is 100 a request ([Contextual tuples](https://openfga.dev/docs/interacting/contextual-tuples)).

### The options for Time

Today Time only reads FGA ([ADR 0071](../adr/0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)). Every option can keep "never your own" in the model, with `but not owner`.

**A. Time holds the step, and asks who the User is to the Worker.** One relation for each role a step can name, such as `define step_hr_manager: hr_manager from account but not owner` on `worker`. Time reads the current step from its database and checks that role's relation.

**B. Contextual tuples.** A `time_off` type is in the model but nothing is stored. Each question carries two tuples: the request's Worker, and its current step.

**C. Conditions.** A tuple says who approves at which step, and the question passes the current step. The tuple still has to be stored on something, for each request or each workflow.

**D. Stored request objects.** Time writes tuples for each request: its Worker and its current step. It replaces the step's tuple whenever the request moves on.

A variant of A works for customised workflows: **step objects**, written only when a workflow changes, such as `approval_step:<id>#approver@account:<id>#hr_manager`. The type can accept `role#assignee` later. It can't say "never your own" alone, as it doesn't know the Worker, and it needs a write client.

|                                     | A. Time holds the step                                             | B. Contextual tuples                        | C. Conditions                                           | D. Stored request                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tuples Time writes**              | None                                                               | None                                        | Some, for each request or workflow                      | 2 for each request, then a write and a delete at each step                                                                                              |
| **Check: may I decide this?**       | One                                                                | One                                         | One                                                     | One                                                                                                                                                     |
| **ListUsers: whom to tell?**        | One, on the Worker                                                 | One, with 2 contextual tuples               | One, with the step                                      | One, on the request                                                                                                                                     |
| **ListObjects: what waits for me?** | One for each role, giving Workers. Time joins them to steps in SQL | 100 tuples cover at most 50 requests        | Can't: one step value answers for every request         | One, exact                                                                                                                                              |
| **Who holds the rule**              | FGA who, Time which step                                           | FGA both, but Time supplies the state       | FGA both, but Time supplies the state                   | FGA alone                                                                                                                                               |
| **Main cost**                       | A model change for each fixed role a step may name                 | Lists need another way                      | Lists need another way, and a missing value is an error | A write client, tuple outbox, sweep and reconcile ([ADR 0034](../adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)) |
| **Custom roles later**              | Check `assignee` on the role, plus "not your own". Or step objects | The same, or the role as a contextual tuple | `role#assignee with …`                                  | `[role#assignee]` on the step's tuple                                                                                                                   |

### Limits that bear on the choice

- **A condition's context is shared by the whole list.** In our test, ListObjects with `current: 1` gave a Workforce manager every request with a step 1 for them, whatever step each was at. Storing the current step in the tuple fixes that, but it is then option D.
- **A missing value is an error, not a "no".** With one conditional tuple, ListObjects failed with `is missing context parameters '[current]'` (tested). Adding a condition to a relation that already-deployed callers ask would break them until they all send it.
- **The stored value wins** when the tuple and the request both give one ([Conditions](https://docs.fga.dev/modeling/basics/conditions)).
- **Auth0's Permissions Index supports neither** conditions nor contextual tuples ([docs](https://docs.fga.dev/permissions-index/fga-permissions-index)).
- **D can be behind Time's database (inference).** Tuples are written after the commit, so a former step's approver could pass a Check until the drain finishes. Time must still check the step and version in its own transaction, whichever option is chosen, or two people could decide one step.
- **ADR 0033 rules none of these out (inference).** "FGA answers every permission" forbids an App having a rule of its own about **who**. Time already checks a record's state itself: ADR 0071 has it refuse new Time off for an Archived Worker. A would be the same split.

## 5. What HR manager should do and avoid

**Do**

1. Add `hr_manager: [user]` on `account`, beside the others. The hybrid the docs recommend keeps it there for good.
2. Add permission relations on `account` for what `worker` now takes from role names, and move Workforce manager onto them in the same change. `fga model test` can show that nobody's access changed.
3. Decide `can_view` and `can_edit` on `worker` separately.
4. Have a workflow step store the kind of approver as well as its name.
5. Keep each step's relation separate from `can_decide_time` and `account_approver`. Timesheets, Working patterns and the Inbox ask those too, so narrowing them for steps would change more than Leave.

**Avoid**

1. A `role` type now. It would sit unused, and the docs say to start with relations and evolve.
2. Adding `hr_manager from account` to each `worker` relation.
3. Writing HR managers to `app:worker#workforce_manager`.
4. Making fixed roles into `role` objects, now or later.

## 6. What was tested

A throwaway copy of `model.fga` with the changes above, run by `fga model test` in `openfga/cli:v0.9.0`: 15 Checks, 7 ListObjects and 5 ListUsers, all as expected. They cover a custom role reaching Workers through `can_manage_workers`, options A to D, and step objects. The missing condition value was a separate run. Contextual tuples were tested with all three calls.

This shows what the model **means**, not how fast it is.

## Questions this raises

- **Does the Account Owner satisfy a step that names HR manager?** ADR 0062 says the Owner "implicitly holds every role", while the map says only those the current step names may decide. The model can say either.
- **Can a step name the HR team**, our own staff, who decide Leave today through `covered_by_hr`? They hold no Account role.
- **What does an Unallocated Worker's request follow?** They have no Account, so no Account roles and no Account's workflow. Only Administrators and any HR team that covers them can decide it today.

## What we couldn't confirm

- **Latency on Auth0 FGA** for any of these. The guide's "moderate" and "highest" come with no numbers, and we measured none.
- **Auth0 FGA's own contextual tuple limit.** 100 comes from OpenFGA's docs and [API definition](https://github.com/openfga/api/blob/main/openfga/v1/openfga.proto). Auth0's plans page doesn't list one.
- **Whether a ListUsers answer cut at 250 is marked as cut.** The API page describes no such marker.
- **That no recipe for ordered steps exists anywhere.** We searched the two docs sites' published source and the sample stores, not talks or community forums.

## Found in passing

- **`fgaUserLister` doesn't notice ListUsers' cap** ([users.ts](../../packages/fga/src/users.ts)), as our lists do ListObjects'. Past 250 Users on Auth0 FGA, some would go untold with nothing logged. No Account is likely to have that many Approvers.
- **The FGA README says 40 tuples a request is "under Auth0 FGA's limit of 100"** ([README](../../packages/fga/README.md)). Auth0's limit is now 40, for writes and deletes together ([Transactional writes](https://docs.fga.dev/writing-data/transactional-writes)). The code is right, but it has no room to spare.
