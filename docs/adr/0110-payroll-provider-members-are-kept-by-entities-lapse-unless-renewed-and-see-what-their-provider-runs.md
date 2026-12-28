# Payroll provider members are kept by Entities, lapse unless renewed, and see only what their provider runs

Status: Proposed

People at a **Payroll provider** need to sign in for the first time: to exchange files in the Files **App**, and to see in Entities the **Legal Entities**, **Pay groups** and **Schedules** their provider runs. Most work for another company, which may not tell us when one of them leaves, and they sign in with a password that outlives their mailbox. So **Entities keeps each Payroll provider's members, as it does an Operations team's ([0109](./0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)), and each membership ends after 6 months unless an Administrator renews it. What a member sees in Entities follows whichever provider runs a Pay group now.**

```fga
type payroll_provider
  relations
    define platform: [platform]
    define member: [user]
    define can_view: member or administrator from platform
    define can_exchange_files: member
    define can_view_legal_entities: member or administrator from platform
type app
  relations
    # On app:files and app:entities, written by Entities while a User is a
    # member of any Payroll provider.
    define payroll_provider_member: [user]
    # Everyone an App shares with the one that names it in viewers_of.
    define shared_view: member or member from viewer_app or account_member or payroll_manager or workforce_manager or shared_view from viewers_of or administrator from platform
    # operations_member is ADR 0109's.
    define can_view: shared_view or operations_member or payroll_provider_member
```

**Only Administrators add, renew and remove members**, on the provider's page, each time as a **Change** in its **History**. The end is a Change by **System**, made by a job that also takes the tuples away.

**A member's email must be at one of the provider's domains.** An Administrator lists them on each **External payroll provider**, and they can't include ours. An **Internal payroll provider**'s members must be at one of ours. An **Email change** to any other domain ends the membership, and so does taking the domain off the list. A provider's kind can't change while it has members.

**Entities filters by effective provider** ([0050](./0050-a-pay-group-follows-its-legal-entitys-payroll-provider-unless-it-names-its-own.md)). A member sees the Pay groups their provider runs, with their Live Schedules, and each Legal Entity that names their provider or has such a Pay group. They don't see that Legal Entity's other Pay groups, its **Workers**, its Changes or any Draft. Entities asks FGA which providers the User may see Legal Entities for, then finds the rest in its own database, so no Legal Entity or Pay group goes into FGA ([0062](./0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)). When a Pay group changes provider, no tuple moves.

**Members don't gain Track.** Track's viewers are Entities' viewers, through `viewers_of` ([0065](./0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). That relation now passes on `shared_view`, which leaves Payroll provider members out, so nobody else's access changes.

**An Archived provider's members lose their access at once**, unlike an Archived Operations team's, because it usually means we've stopped working with that company. Restoring it brings back the memberships that haven't ended.

## Considered Options

- **Each provider manages its own members**: leavers would be removed sooner, but an outsider would decide who can open payslips.
- **Ending a membership after a time without use**: it needs no renewing, but misses the leaver who keeps signing in, who is the greater risk.
- **Relying on being told**: the only control would be a promise from the company with least reason to remember it.
- **Showing the whole Legal Entity to any provider that runs part of it**: a simpler filter, but one provider would see another's Pay groups.
- **Giving members Track too**, as `viewers_of` would by itself: Track doesn't filter by provider for them, so it would open empty.

## Consequences

- Administrators have members to renew every 6 months, one at a time or a whole provider at once.
- A provider that loses a Pay group loses its past Schedules too.
- Entities' lists, pages and **Tools** each need this filter beside the one by **Account**. A User who is also an **Account Owner** or **Payroll manager** sees what either allows.
- Members keep Home, the Inbox, **Settings** and the **Assistant**, as every User does: there is no separate kind of User for outsiders.
