# Account roles are relations on the Account, and Entities filters by Account

Until now only ownership gave access ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). **Account members** now hold **Account roles** on an **Account**: a **Payroll manager** sees its **Legal Entities**, **Pay groups** and **Schedules** in Entities, and a **Workforce manager** manages its **Workers**, and an **HR manager** reaches what a Workforce manager does. The **Owner** implicitly holds every role. So **each role is a relation on the `account` type, written by the Account App with the Account's other tuples, and Entities decides what a User sees of a Legal Entity by asking about its Account. No Legal Entity is ever in FGA.**

```fga
type app
  relations
    define platform: [platform]
    define account_app: [app]
    define member: [user] or member from account_app
    define viewer_app: [app]           # on app:entities: the Account App, so Owners view Entities
    define account_member: [user]      # on app:account, written by Account
    define payroll_manager: [user]     # on app:entities and app:payroll, written by Account
    define workforce_manager: [user]   # on app:worker, written by Account
    define hr_manager: [user]          # on app:worker, written by Account
    define creator: member from account_app or workforce_manager or hr_manager
    define can_view: member or member from viewer_app or account_member or payroll_manager or workforce_manager or hr_manager or administrator from platform
    define can_create: creator or administrator from platform
type account
  relations
    define platform: [platform]
    define owner: [user]
    define payroll_manager: [user]
    define workforce_manager: [user]
    define hr_manager: [user]
    define can_view: owner or payroll_manager or workforce_manager or hr_manager or administrator from platform
    define can_edit: owner or administrator from platform
    define can_manage_members: owner or administrator from platform
    define can_change_owner: administrator from platform
    define can_archive: administrator from platform
    define can_add_worker: owner or workforce_manager or hr_manager or administrator from platform
    define can_view_workers: owner or workforce_manager or hr_manager or administrator from platform
    define can_manage_workers: owner or workforce_manager or hr_manager
    define can_approve_worker_time: owner or workforce_manager or hr_manager   # read by worker's account_approver (0071)
    define can_view_legal_entities: owner or payroll_manager or administrator from platform
type worker
  relations
    define platform: [platform]
    define account: [account]
    define owner: [user]
    define can_view: owner or can_manage_workers from account or administrator from platform
    define can_edit: can_view
    define can_change_email: can_manage_workers from account or administrator from platform
    define can_change_account: owner from account or administrator from platform
    define can_archive: can_manage_workers from account or administrator from platform
```

What coverage adds to these is in [0123](./0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md).

**HR manager is a role of its own**, added after the other two ([0126](./0126-fga-says-what-kind-of-approver-a-user-is-and-time-says-which-step-a-request-is-at.md)). It holds what a Workforce manager does, but is never written as `workforce_manager`, or an **Approval step** couldn't tell the two apart. Like a Workforce manager, its holder can't move a Worker to another Account or into a **Pay group**, sees nothing in Entities, Track or Payroll, and none of the Account's files.

**To add another Account role:**

1. A relation on `account`, named in the permissions it holds there. `worker` names no role: it reads `can_manage_workers` and `can_approve_worker_time` from its Account, so a role goes in those.
2. A relation of its own on each App it opens, in `shared_view`, and in `creator` if its holders add records there. The Account App's drain keeps that tuple while the User holds the role on any Account.
3. A migration widening the check on `account_members.roles`, and the role and its name in the Account App's `accountRoles` and `accountRoleLabels`, which its form, its list of members and its History show.
4. A hat on Home, if its holder should see sections there.
5. If an Approval step may name it, a `can_approve_as_…` relation on `worker` and a release of Time (0126).

An External App asks the model that was current when it was last deployed, so give nobody the role on a stage until each is deployed after the platform. The Account's **Events** carry roles as plain strings, so a receiver one deploy behind takes a role it doesn't know.

**The Account App writes every role tuple**, because membership is part of the Account and only its database knows it ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). The trigger also enqueues when an Account's members change. A drain writes the Account's `payroll_manager`, `workforce_manager` and `hr_manager` tuples as its row says now. For each email it touches, under the same per-email lock, it keeps `app:account#account_member`, `app:entities#payroll_manager`, `app:payroll#payroll_manager`, `app:worker#workforce_manager` and `app:worker#hr_manager` while the Account App's database says that User holds the role on any Account.

**App membership is split by who decides it.** A member's tuples go on their own relations of `app`, never on `member`. `member` on `app:account` flows through `account_app` to the Worker App, and through `viewer_app` to Entities. A Payroll manager written there would see the Worker App and could add Workers. Worker would also be writing `app:worker#member` while Account wrote it too, and each would delete it whenever its own database said so. A new fixed tuple, `app:entities#viewer_app@app:account`, gives every Account Owner the Entities App to view: unlike `account_app`, `viewer_app` grants no `can_create`, as an Owner creates nothing in Entities. Payroll managers see Payroll, the Unmigrated Application, as Account Owners already do. Workforce managers and HR managers don't.

**Entities filters by Account.** A Payroll manager's list of Legal Entities is filtered by the Accounts that ListObjects returns for `can_view_legal_entities` on `account`, cached as [0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md) caches Worker's and Account's. A Legal Entity's pages check `can_view_legal_entities` on its Account. An Internal Legal Entity belongs to no Account, so only an Administrator sees it. Entities' receiver of Account **Events** clears the cache rows of the Owner and members before and after each change, so the Events carry the members. Administrators skip the filter, as everywhere.

**Entities now checks Administrator itself.** Until now its gate let in only Administrators, so no route checked anything more. Now Owners and Payroll managers get through the gate. So every write, and every page for Payroll providers, Operations teams and Milestone sets, checks `administrator` on `platform:poc`.

**The Account's Workers tab checks `can_view_workers`**, no longer `can_view`, because a Payroll manager may view the Account but not its Workers. The model test asserts that `can_view_workers` on an Account implies `can_view` on each of its Workers, in place of 0035's claim for `can_view`.

**The new names are part of the External App contract** ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): Entities asks `can_view_legal_entities` on `account:<id>`. Renaming it goes by expand and contract ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)).

## Considered Options

- **A `legal_entity` type in FGA**, with a tuple linking each Legal Entity to its Account. A Legal Entity's Check would be one call on the record itself, but Entities would need a write client, made by hand on `qa` and production ([0039](./0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md)). It would also need a tuple outbox and a drain, for a link that never changes: a Legal Entity never moves between Accounts.
- **The Owner as a member with an Owner role**: one list of who has access, but every `owner` tuple, Access's upsert ([0017](./0017-access-makes-owners-users-from-events.md)) and the Email change path would change, for no new power.
- **One `member` relation on `app` for everyone**, fed by both Apps: Worker and Account would delete each other's tuples, and Account roles would flow through `account_app` to Apps the role shouldn't reach.
- **Each App holding its own rule about roles**, from a Copy of the members: what 0033 chose against. FGA stays the only source of what a User may do.

## Consequences

- Every Account Owner sees Entities, read-only, for their Accounts' Legal Entities.
- Entities gains a list-cache table, and its Account receiver a step that clears it.
- A member's access ends at their next request once they're removed: Checks are live ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)). Their cached lists clear when the drain or a receiver runs, or within 5 minutes.
- Access makes each member's User from the Account's Events, as it does an Owner's.
