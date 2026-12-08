# FGA knows a User by their email, and answers every permission as a relation

Auth0 roles are giving way to Auth0 FGA (OpenFGA locally). FGA is the only source of what a **User** may see and do. Only ownership gives access: a User sees what they **Own**, and an **Account Owner** also sees their Accounts' Workers. **Administrators** see and do everything. So **the model knows a User as `user:<lowercased email>`, links every record to a single `platform:poc` that holds the Administrators, and gives each permission its own relation for the Apps to Check.**

```fga
model
  schema 1.1
type user
type platform
  relations
    define administrator: [user]
    define can_manage_administrators: administrator
type app                      # Account, Worker, Access, Service, Holidays only
  relations
    define platform: [platform]
    define member: [account#owner, worker#owner, app#member]
    define creator: [app#member]
    define can_view: member or administrator from platform
    define can_create: creator or administrator from platform
type account
  relations
    define platform: [platform]
    define owner: [user]
    define can_view: owner or administrator from platform
    define can_edit: owner or administrator from platform
    define can_change_owner: administrator from platform
    define can_archive: administrator from platform
    define can_add_worker: owner or administrator from platform
type worker
  relations
    define platform: [platform]
    define account: [account]
    define owner: [user]
    define can_view: owner or owner from account or administrator from platform
    define can_edit: can_view
    define can_change_email: owner from account or administrator from platform
    define can_change_account: owner from account or administrator from platform
    define can_archive: owner from account or administrator from platform
```

**A User is their lowercased email**, as a Worker's `email`, an Account's `owner_email` ([0017](./0017-access-makes-owners-users-from-events.md)) and Novu ([0021](./0021-novu-knows-a-user-by-their-lowercased-email.md)) already know them. An Owner exists, and can be granted access, before Access has made their Auth0 User. Any tuple writer can write the tuple without asking Auth0, and seeds are plain data. `Email changed` ([0031](./0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)) moves every `user:<old email>` tuple, an Administrator's included, as it moves the rows. Emails containing `#` or `:` clash with FGA's syntax and are refused.

**Every permission is a relation** (`can_view`, `can_edit`, `can_archive`, `can_change_email`, …), so an App asks FGA "may this User archive this Worker?" and holds no rule of its own. One BatchCheck answers a page's buttons. Account Owners can't archive or restore Accounts. They may move a Worker only between Accounts they Own: the App checks `can_change_account` on the Worker and `can_add_worker` on the target. Clearing a Worker's Account is for Administrators. The one rule FGA can't express, that an Administrator can't remove themselves, is enforced by Access's own code. FGA still decides who may manage Administrators.

**"Does this User see any record here?" is one Check of `can_view` on an `app` object.** ListObjects is too throttled to ask on every request. Each record, when it's created, gets a tuple that never changes, making its Owner a member of its App (`app:account#member@account:<id>#owner`). FGA then keeps membership true by itself while ownership changes. `app:worker#member@app:account#member` lets an Account Owner whose Accounts have no Workers see the Worker App. `app:worker#creator@app:account#member` lets them add one. The Account App has no `creator`, so only Administrators create Accounts.

**Each record has a `platform` parent tuple**, so `administrator from platform` reaches it in the same Check. Archiving touches no tuples, because Owners still see their Archived records by address. **Home, Inbox and Settings aren't in FGA**: every User sees them, so the Shell's App list says so, and checking them would only spend the Check budget.

## Considered Options

- **Knowing a User by their Auth0 `user_id`**: an Email change would leave FGA alone, and the id can't clash with FGA's syntax. But only Access, after its upsert, could write ownership tuples. An Owner's access would then wait on Auth0 and Access's one-at-a-time subscriber. The offline e2e stub has no Management API to supply ids. And FGA alone would be keyed differently from records, Novu and History. Moving to `user_id` belongs with the wider re-keying 0031 names.
- **FGA answering only who a User is to a record** (owner, account owner, administrator), with each App mapping that to permissions: fewer relations, but each App would hold its own rule about what an Account Owner may do.
- **A plain `app#member@user` tuple kept by counting** each User's records on every change of Owner: Check doesn't fan out, but the writer must Read and count, and a missed Event leaves it wrong.
- **A separate Administrator check** before each record Check: no `platform` tuple per record, but two questions where one does.

## Consequences

- Each record has two or three tuples that never change (`platform`, its App's userset, and a Worker's `account` while it has one), plus its `owner`.
- `can_view` on an `app` fans out over every record's userset tuple. Whether that stays fast on Auth0 FGA at scale is being checked. If it doesn't, the counted `app#member@user` tuple is the fallback.
- The model is unit-tested with `fga model test` against scenarios for each kind of User.
