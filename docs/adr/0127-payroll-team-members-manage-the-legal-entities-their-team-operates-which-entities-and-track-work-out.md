# Payroll team members manage the Legal Entities their team operates, which Entities and Track work out

A **Payroll team** operates **Legal Entities**, but [0109](./0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md) gave its members the Files **App** alone, so every change to a Legal Entity, a **Schedule** or a **Pay run** went through an **Administrator**, who may do anything. So **a Payroll team's members get Entities and Track, and there do what an Administrator can to each Legal Entity their team operates now, and to nothing else.** This amends 0109, which says that members don't gain the Entities App. Who opens a team's files doesn't change.

```fga
type operations_team
  relations
    # beside the relations in 0109
    define can_manage_legal_entities: member or administrator from platform
```

**No Legal Entity goes into FGA.** FGA knows who is in a team. Entities knows which team operates each Legal Entity, and Track has that in its **Copy**. Someone may manage a Legal Entity if they're an Administrator or hold `can_manage_legal_entities` on the team operating it now. One with no team is an Administrator's alone. It's how Entities already finds what a **Payroll provider member** sees ([0110](./0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)). When a Legal Entity changes team, the new team's members gain it, with its past Schedules and Pay runs, the old team's lose it, and no tuple moves.

**Lists use the cached answer, a record's page asks live, and every write asks live with higher consistency** ([0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md), [0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), about the team operating the Legal Entity at that moment. A **Bulk generation** asks as it starts, which settles what it covers, and again when its rest is generated: a **Legal Entity** given to another team while it runs is still generated.

**What reaches beyond one Legal Entity stays with Administrators**: **Milestone sets**, **Payroll providers**, **Operations teams** and their members, adding a Legal Entity, and choosing which team operates one. A member could otherwise change another team's Schedules, let others into their own team, or take a Legal Entity over.

**One member may both generate and approve a Schedule.** Approving is a deliberate step, and **History** keeps its **Author**, but a second person isn't required.

**Entities writes `operations_member` on `app:entities` and `app:track`**, as it does on `app:files`, while a **User** is a member of any Payroll team, an Archived one included. Track needs a tuple of its own because `viewers_of` passes on `shared_view`, which leaves `operations_member` out ([0065](./0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)).

## Considered Options

- **Each Legal Entity in FGA, linked to its team**: one question would answer everything, but Entities would write a tuple for every Legal Entity and move it with each change of team, and Track would need the same for its Pay runs.
- **Putting `operations_member` in `shared_view`**: Track would need no tuple, but every App that shares another's viewers would let these members in.
- **Making them Administrators**: nothing to build, and what this avoids.
- **A second person to approve a Schedule**: it catches more mistakes, but a team with one person at work couldn't make a Schedule **Live**.

## Consequences

- Entities' and Track's lists, pages, actions and **Tools** each need this rule, beside those by **Account** and by Payroll provider. A User with a second role sees what either allows, and changes only what their team operates.
- Whether Track shows a User what it withholds is decided for each Pay run, as they may manage one and only view another.
- The rules must be live in both Apps before Entities writes the new tuples, or members would open Apps that show them nothing: deploy the platform, then Track, then Entities, then run the reconcile script once on each stage for the members there already.
