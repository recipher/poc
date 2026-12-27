# FGA knows a User by their email, and answers every permission as a relation

Auth0 roles are giving way to Auth0 FGA (OpenFGA locally). FGA is the only source of what a **User** may see and do. Only ownership gives access: a User sees what they own, and an **Account Owner** also sees their Accounts' Workers. **Administrators** see and do everything. (**Account roles** now give access too: see [0062](./0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md). And Administrators no longer open an **Operations team**'s files: see [0109](./0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md). Nor does an Account Owner see the files exchanged with their Workers: see [0111](./0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md).) So **the model knows a User as `user:<lowercased email>`, links every record to a single `platform:poc` that holds the Administrators, and gives each permission its own relation for the Apps to Check.**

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
    define account_app: [app]
    define member: [user] or member from account_app
    define creator: member from account_app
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

**Every permission is a relation** (`can_view`, `can_edit`, `can_archive`, `can_change_email`, …), so an App asks FGA "may this User archive this Worker?" and holds no rule of its own. One BatchCheck answers a page's buttons. Account Owners can't archive or restore Accounts. They may move a Worker only between Accounts they own: the App checks `can_change_account` on the Worker and `can_add_worker` on the target. Clearing a Worker's Account is for Administrators. The one rule FGA can't express, that an Administrator can't remove themselves, is enforced by Access's own code. FGA still decides who may manage Administrators.

**"Does this User see any record here?" is one Check of `can_view` on an `app` object, answered by a tuple kept per User.** ListObjects is too throttled to ask on every request. The tuple writer keeps `app:account#member@user:<email>` while the User owns any Account, and `app:worker#member@user:<email>` while they own a Worker. When an Owner changes, it deletes the old Owner's member tuple once they own none of that type, as the owning App's database says, under a lock per email ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). One fixed tuple, `app:worker#account_app@app:account`, lets anyone who owns an Account see the Worker App, even if their Accounts have no Workers, and add Workers there. The Account App has no `account_app`, so only Administrators create Accounts. Measured on Auth0 FGA at 10k records, this Check takes about 7 ms server-side for yes and no alike ([findings](https://github.com/recipher/poc/issues/323)).

**Each record has a `platform` parent tuple**, so `administrator from platform` reaches it in the same Check. Archiving touches no tuples, because Owners still see their Archived records by address. **Home, Inbox and Settings aren't in FGA**: every User sees them, so the Shell's App list says so, and checking them would only spend the Check budget.

## Considered Options

- **Knowing a User by their Auth0 `user_id`**: an Email change would leave FGA alone, and the id can't clash with FGA's syntax. But only Access, after its upsert, could write ownership tuples. An Owner's access would then wait on Auth0 and Access's one-at-a-time subscriber. The offline e2e stub has no Management API to supply ids. And FGA alone would be keyed differently from records, Novu and History. Moving to `user_id` belongs with the wider re-keying 0031 names.
- **FGA answering only who a User is to a record** (owner, account owner, administrator), with each App mapping that to permissions: fewer relations, but each App would hold its own rule about what an Account Owner may do.
- **Userset tuples that FGA keeps true by itself**: each record writes `app:account#member@account:<id>#owner` once, so nothing has to count. Measured on Auth0 FGA, Check then grows with the records, from about 47 ms server-side at 1k Accounts to about 300 ms at 10k, and throttles at 10k (`throttled_timeout_error`). That's true whether `member` refers to itself (recursive) or splits out an `owner_member` relation, which OpenFGA itself answers in 5–10 ms.
- **A separate Administrator check** before each record Check: no `platform` tuple per record, but two questions where one does.

## Consequences

- Each record has its `platform` tuple and its `owner`, and a Worker has an `account` tuple while it has one.
- App membership is state the tuple writer keeps, not something FGA derives: it must check the App's database before deleting a member tuple, and drift is repaired by hand ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). OpenFGA locally is faster than Auth0 FGA here, so local measurements don't predict Auth0's.
- The model is unit-tested with `fga model test` against scenarios for each kind of User.
