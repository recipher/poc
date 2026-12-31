# An Operations team's members are kept by Entities, and only they open its files, Administrators included

Our staff who aren't **Administrators** need access for the first time: in the Files **App**, to the files of the **Legal Entities** their **Operations team** operates. Those files are payslips, contracts, and identity and bank documents, which whoever administers the platform has no need to read. So **Entities keeps each Operations team's members and writes them to FGA, and exchanging a team's files is a permission only its members hold. An Administrator sees that the records exist, but opens nothing without being a member.** It is the first exception to Administrators seeing and doing everything ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)).

```fga
type operations_team
  relations
    define platform: [platform]
    define member: [user]
    define can_view: member or administrator from platform
    define can_exchange_files: member
```

**An Administrator may add themselves to a team.** This isn't a technical bar. It makes opening files a deliberate act, kept in the team's **History** with its **Author**. With `can_view` they see each **Transfer** and **File request**, its title, **Counterparty**, **File kinds** and status, and can give one an Operations team. Reading its message, downloading, sending and asking all need `can_exchange_files`.

**Entities writes the tuples**, because the team is its record ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)), as Account writes its **Account roles** ([0062](./0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)): from an outbox, by the row's current state, with a relation of its own, `operations_member`, on `app:files` kept while a **User** is a member of any team. Members don't gain the Entities App. (Amended by [0127](./0127-payroll-team-members-manage-the-legal-entities-their-team-operates-which-entities-and-track-work-out.md): a Payroll team's members gain Entities and Track, for the Legal Entities their team operates.) (Since **Team kinds**, this is a **Payroll team**'s members alone: **HR** and **Account teams** reach records by **Country** instead, and exchange no files. See [0123](./0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md).)

**Files asks about the team, never the Legal Entity.** It finds a record's team through its Copy of the Legal Entity, or on the record where there is no Legal Entity. So when a Legal Entity changes team, the new one sees everything, past records included, and the old one nothing, with no tuple to move.

**A member's email must be at one of our own domains**, from a list set per stage, and an **Email change** to any other ends the membership.

## Considered Options

- **Administrators open every file**, as everywhere else: nothing new to model, but the people who run the platform could read every payslip and passport without leaving a sign that they'd chosen to.
- **Administrators see nothing of other teams' records**: nobody could give a team to a Transfer that arrives without one.
- **Access keeps the members**, where Administrators manage Users: it has no database and no History, so who gave whom access to these files, and when, would be lost.
- **The team fixed on each Transfer when it's sent**: the old team would keep files it no longer works on, and the new one would start with no background.

## Consequences

- Entities, which only reads FGA today, needs a write client, made by hand on `qa` and production ([0039](./0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md)), a tuple outbox, and a drain and sweep.
- Files can't skip its checks for an Administrator, as other Apps' lists do ([0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)): the list may run unfiltered, but opening a record still asks `can_exchange_files`.
- Records whose Legal Entity has no team can be opened by nobody until it's given one.
- Blocking a User in Access leaves their memberships, and their current **Session** carries on, so a leaver must be removed from their teams as well. Access lists a User's teams on their page and in its Block dialog.
