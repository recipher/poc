# HR and Account teams reach records by Country, through coverage objects in FGA

**Operations teams** now have a **Team kind**. A **Payroll team** is chosen by hand for each **Legal Entity**, but an **HR team** covers every **Worker** in its **Country**, and an **Account team** every **Account** in its own, with nobody assigning them. Their members see and change those records, and FGA, the only source of what a **User** may do ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)), doesn't know a record's Country. So **FGA gains a `coverage` object for each Country and each Region. Entities links each HR or Account team to its one object, Worker and Account link each record to its Country's and its Region's, and who covers a record follows from the two.**

```fga
type coverage                 # coverage:<Country>, coverage:<Region>
  relations
    define hr_team: [operations_team]
    define account_team: [operations_team]
    define hr_member: member from hr_team
    define account_team_member: member from account_team
type worker
  relations
    define coverage: [coverage]
    define covered_by_hr: hr_member from coverage
type account
  relations
    define coverage: [coverage]
    define covered_by_account_team: account_team_member from coverage
```

**A record with a Region has two links, a team only one.** A team with no Region is linked to its Country's object, so it covers every record there. A team with a Region is linked to that Region's alone, so it covers only the records in it.

**HR team members** (`covered_by_hr`) join `can_view`, `can_edit`, `can_change_email`, `can_archive` and `can_manage_time` on the Worker, so `can_decide_time` too, never their own. They don't join `can_change_account`, `can_exchange_files` or `account_approver`: the Inbox tells them of a request for **Leave** only when the **Account** gives nobody to tell, and **Administrators** only when no HR team covers the Worker either.

**Account team members** (`covered_by_account_team`) join `can_view`, `can_edit`, `can_manage_members` and `can_view_legal_entities` on the Account. They don't join `can_change_owner`, `can_archive`, `can_add_worker`, `can_view_workers` or `can_exchange_files`. `can_view_legal_entities` used to show the names of the **Workers** each **Legal Entity** pays too ([0064](./0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)), so those now have a permission of their own, `can_view_paid_workers`, held by the **Owner**, **Payroll managers** and **Administrators**.

**Each App's records keep their own writer** ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). Entities writes a team's link, and deletes it while the team is **Archived**, so its coverage ends at once and comes back when it is restored. It also keeps a relation of its own for these members on `app:worker`, `app:account` and `app:entities`, in `shared_view`, so Time and Track follow ([0065](./0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). It can't reuse `workforce_manager`, which also lets a User add Workers.

**Account team members can't give their own teams a role on an Account.** They manage its **Account members**, but those roles hold what they're refused: a **Workforce manager** sees its Workers, and a **Payroll manager** exchanges its files. So someone who may manage an Account's members only because their Account team covers it can't add anyone in a team that covers it, themselves included, nor change such a member's role. They may remove one. Its **Account Owner** and Administrators aren't limited. Account asks FGA live who covers the Account, by the email given, as the model can't: `can_manage_members` doesn't know who is being added.

**Lists still filter by the ids ListObjects gives** ([0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)). Each member is expected to cover fewer than 1,000 records.

## Considered Options

- **Linking every record to every team that covers it**: adding, moving or archiving one team would rewrite the tuples of a whole Country, and Worker and Account would need Copies of the teams.
- **Each App comparing a record's Country with the User's teams**: no new tuples, but every App would hold a rule about who sees what, which only FGA does.
- **Lists asking which Countries and Regions a User covers, and filtering by them in SQL**: no limit on how many records a team covers, but it puts part of the rule in each App, and some Copies would need a Country or Region they don't hold. It is the way out if the number expected above proves wrong.

## Consequences

- A list fails closed at ListObjects' cap: 10,000 ids on Auth0 FGA, 1,000 locally. A member who covers that many sees an old list or an error, never part of one. Seeds must stay under the local cap.
- An Account team member can still add a colleague who is in no team covering the Account, on its Owner's email domain. The Account's **History** shows who did.
- A change to a team, or to its members, ends or starts access at once, and clears its members' cached lists: Entities' as its outbox drains, and Worker's, Account's, Home's, Time's and Track's when they hear the team's Event, a second or two later.
- A drain can't tell whose cached lists a covered record belongs in, so a Worker or Account that enters or leaves a team's Country can take 5 minutes to show in its members' lists. Opening or changing one is always asked live.
- Changing a record's Country or Region now changes who sees it, so Worker's and Account's outbox triggers must fire on those columns, and a migration enqueues every existing record.
- Only a Payroll team's members get `operations_member` on `app:files`, and Files offers only Payroll teams, so `can_exchange_files` on the other kinds is never used.
- A Country with no HR or Account team stays as it was: only Administrators reach its records from our side.
