# Entities

Entities is the second **External App**: a React Router App the Shell frames at `/entities`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), as [Holidays](../holidays/README.md) is. It keeps the **Legal Entities** that employ and pay Workers: our own (**Internal Legal Entities**) and our Accounts'. Only Administrators use it. It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks, and its own database ([below](#the-database)). An Administrator lists, searches and filters the Legal Entities, adds one, edits one, opens one at its page, its details above its Pay groups and its Changes, and Archives and restores one. They list, search, filter, add and edit the **Payroll providers** that run payrolls, open one at its page, with the Legal Entities and Pay groups it runs, Archive and restore one, and choose each Legal Entity's, and any Pay group's own. Its Legal Entities are announced on the platform's Bus from an outbox, for Account's Copy of them ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)), and it keeps a Copy of Accounts from the platform's Events ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)).

Where this README is silent, Entities does what Holidays does: its [README](../holidays/README.md) is the reference for anything an External App shares.

## Pages

A sections strip runs across the top at every width: **Legal Entities · Payroll Providers · Milestones · Schedules · Settings**. Legal Entities and Payroll Providers are live, each a link that keeps its own list's query from a page in its section, and none from the other's (`app/routes/sections.tsx`); the other three are greyed, unclickable, and have no routes, so their paths are not found until their own maps build them.

| Route                               | Shows                                                                                                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                 | Redirects to `/entities`, keeping the search                                                                                                                          |
| `/entities`                         | The Legal Entities column, beside "Select a legal entity" from `md`; below `md` the list alone, and everything under it without the list                              |
| `/entities/new`                     | Add, beside the list ([below](#adding))                                                                                                                               |
| `/entities/:id`                     | A Legal Entity's page beside the list, Archived or not, on its Pay groups tab ([below](#pay-groups)). Not found for an unknown or malformed id                        |
| `…/:id/changes`                     | The same page on its Changes tab, paged by `changes-page`                                                                                                             |
| `…/:id/edit`                        | Edit, beside the list in place of its page ([below](#editing)). Its page for an Archived one; not found for an unknown or malformed id                                |
| `…/:id/pay-groups/new`              | Add pay group, beside the list in place of its page ([below](#adding-and-editing-pay-groups)). Its page for an Archived one; not found for an unknown or malformed id |
| `…/:id/pay-groups/:payGroupId/edit` | A Pay group's Edit, the same way. Also not found for another Legal Entity's Pay group                                                                                 |
| `/providers`                        | The Payroll providers column, beside "Select a payroll provider" from `md`, laid out as the Legal Entities list ([below](#payroll-providers))                         |
| `/providers/new`                    | Add a payroll provider, beside the list                                                                                                                               |
| `/providers/:id`                    | A Payroll provider's page beside the list, Archived or not, on its Used by tab, the Legal Entities and Pay groups it runs. Not found for an unknown or malformed id   |
| `/providers/:id/changes`            | The same page on its Changes tab, paged by `changes-page`                                                                                                             |
| `/providers/:id/edit`               | A Payroll provider's Edit, beside the list in place of its page. Its page for an Archived one; not found for an unknown or malformed id                               |
| `/auth/*`                           | Sign-in, through `@poc/auth`, as Holidays                                                                                                                             |
| `*`                                 | Not found (404)                                                                                                                                                       |

The Shell prefixes `/entities`, so the list is at `/entities/entities` in the Shell.

**The list column** has the "Legal Entities" heading with Add, a link to `/entities/new` keeping the query, a search of legal names and registration numbers (ignoring case, and spaces in a number), a **Belongs to** dropdown (All, Internal, then each Account in Entities' Copy by name, an Archived one marked "(archived)"), the rows (flag, legal name, and whom it belongs to: the Account's name, or "Internal"), a pager and Show archived, which lists only the Archived ones, as Account's does. Filtered to an Archived Account, the list still shows its Legal Entities. The screens never say "owner": they say Belongs to.

**The query** is Account's, plus `belongs-to`: `q`, `archived` (bare), `page` and `size`, each left out at its default, and `belongs-to`, `internal` or an Account's id, left out for All (`app/lib/search.ts`). Every link keeps it, the sections strip's included, and drops anything else. A malformed `page` or `belongs-to` reads as the default, a `belongs-to` that's no Account Entities knows goes to the same page without it, and a page past the end shows the last.

**A Legal Entity's page** (`/entities/:id`) has `RecordHeader` with its legal name, its Archived badge, its actions, Edit and Archive, or Restore once Archived ([below](#archiving-and-restoring)), and its details, as Account's page has: Belongs to, "Internal" or the Account's name linking to its Legal Entities tab in Account (`ShellLink`, disabled in Isolation), its Country with its flag, its Payroll provider by name, "(archived)" when Archived, linking to its page in the Payroll Providers section with none of this list's query, its registration number or "None", and its Pay groups ([below](#pay-groups)). Below it are its two tabs: **Pay groups**, at the page's own address, and **Changes**, at `/entities/:id/changes`, keeping `changes-page` and the list's query: Account's `ChangesTab` on its History (`@poc/history`, record kind `legal-entity`) and each of its Pay groups', Archived ones included (record kind `pay-group`), read as one, newest first. Its Added entry alone shows Belongs to, by the Account's current name in the Copy or "Internal". Its Added and Edited entries show its Payroll provider, which they record by id, by the Payroll provider's current name. Each Pay group Change is named "Pay group <name>", by the Pay group's current name (`ChangesTab`'s `subject`), and shows its Name, its Pay frequency and Pay date rule in words, as the Pay groups tab does, its Period start as its weekday and date, or "None", and its Payroll provider, which it records as the Payroll provider's id, or `legal-entity` (`followsLegalEntity`) when it follows its Legal Entity's, as the Payroll provider's current name or "Same as legal entity"; its Archived and Restored ones show Archived Yes or No, as the Legal Entity's do. A change of the Legal Entity's Payroll provider is one Change, the Legal Entity's: the Pay groups that follow it write none. It opens by its link even when Archived with Show archived off, with no row highlighted. Below `md`, it shows alone with a link back to the list, as Account's does.

### Adding

**Add** (`/entities/new`) is a form titled "Add a legal entity": **Belongs to**, a searchable Combobox offering Internal first, then the open Accounts in the Copy by name (never an Archived one), pre-selected from the query's `belongs-to` when that's Internal or an open Account; **Legal name** ("As registered"); **Country**; **Payroll provider**, required, a searchable Combobox ("Choose a payroll provider") offering every open Payroll provider by name, each with its Country's flag and its kind, the Legal Entity's Country's first, as it's chosen, though any Country may be chosen (`PayrollProviderPicker` in `app/components/payroll-provider-picker.tsx`, which a Pay group's form can share); and **Registration number (optional)** ("Unique within its country"). As Account's form, each field is checked as it's left and Save says "Save (n to fix)", while the server's zod schema (`app/data/legal-entity-input.server.ts`) stays the authority: values are trimmed, a blank registration number is stored as none, and duplicate legal names are allowed.

Below them, a **First pay group** section asks for the Legal Entity's first Pay group ([below](#pay-groups)), so none is added without one, with the Pay group form's fields (`PayGroupFields` in `app/components/pay-group-fields.tsx`, which Add and Edit pay group share): **Name** ("Unique within its legal entity"), pre-filled from the Pay frequency ("Monthly") until the Administrator types their own; **Pay frequency**; **Period start**, shown and required only for Weekly, Fortnightly and Four-weekly; and **Pay date rule**, its kind, then its parameters: **Days**, with its limit as a hint ("1 to 14"); **Weekday** and **Which one**; or **Day of the month** and **Month**; and, last, its own **Payroll provider**, the same picker as the Legal Entity's, its first choice and default "Same as legal entity", following the Country as it's chosen. A day of the month is offered only for Monthly. Choosing another Pay frequency clears a rule, or a number of days, it rules out, and flags it as if it was left, so it shows its error and Save counts it. Its fields are checked with the Legal Entity's, counted in the same "Save (n to fix)", against the same rules as the server's zod schema, the authority (`payGroupInput` in `app/data/pay-group-input.server.ts`, and `checkPayGroup` in `app/lib/pay-group-checks.ts` for the browser): a name of at most `mostPayGroupNameCharacters` characters, a period start that's a real date, N from 1 to one Pay period's length (`payPeriodDays`), saying why ("Enter 1 to 7 days: no more than one weekly pay period"), and a day of the month from 1 to `mostDayOfMonth` (both in `app/lib/pay-groups.ts`, the name's limit in `app/lib/pay-group-checks.ts`). A period start for Semi-monthly or Monthly, and another kind's parameters, are ignored.

The save re-checks Belongs to against the Copy as it is then, so a stale picker can't give an Archived Account a Legal Entity: the form comes back with "That account is archived now" or "That account is no longer available". It re-checks the Payroll provider too, as it is then, and the First pay group's own, if it names one, each at its own field: an Archived one comes back with "That payroll provider is archived now", and one that's gone with "That payroll provider is no longer available". A registration number held in the same Country, ignoring case and spaces, by any Legal Entity, Archived ones included, comes back as "<legal name> already has this registration number in <Country>", ending "(archived)" for an Archived holder: the unique index decides, so of two added at once the second gets it. The row, its first Pay group and their two Added Changes, the Legal Entity's first, which records Belongs to as the Account's id or `internal` and its Payroll provider by id, then the Pay group's, commit in one transaction: if either part fails, nothing is written. Saved, the Legal Entity opens on its Pay groups tab, keeping the query, with "Added <legal name>"; a save that fails unexpectedly keeps the form with "Couldn’t save <legal name>: something went wrong. Try again." (`toastSubmission` in `app/lib/submission-toast.ts`, which each form's `clientAction` calls: it says a save worked once the server action redirects, rather than by the page watching itself load, as Account's does, which a fast load or a slow device can skip).

### Editing

**Edit** (`/entities/:id/edit`), from the Edit button in a Legal Entity's header, which an Archived one doesn't show, is the same form, titled "Edit <legal name>" and filled in. Belongs to is read-only text with the hint "A legal entity never moves", and isn't submitted: a Legal Entity never changes whom it belongs to. The legal name, Country, Payroll provider and registration number change, with Add's validation and registration-number clash (`legalEntityEdit`, Add's schema without Belongs to). Its picker offers the open Payroll providers and its own, shown "(archived)" if that's been Archived since, which a save that doesn't change it keeps; a newly chosen one is re-checked as Add's is. One a server a deploy behind added without a Payroll provider must have one chosen. Saved, its page opens, keeping the query, with "Saved <legal name>". The row and its Edited Change, of only the fields that changed (a cleared registration number shows as "None" in its Changes, a Country with its flag), commit in one transaction; a save that changes nothing writes nothing. The last save wins: there's no version check.

Edit on an Archived Legal Entity redirects to its page, keeping the query. If it's Archived while the form is open, Save goes to its page with "Couldn’t save <legal name>: it was archived by someone else", as Account's does (`leaveUnsaved`).

### Archiving and restoring

**Archive**, on a Legal Entity's page, asks first, "Archive <legal name>?", saying "It leaves the list of legal entities but still opens by its link. You can restore it from Show archived."; **Restore** doesn't ask. Each posts to the page's own action (`intent` `archive` or `restore`), which writes the row and its Archived or Restored Change, recording Archived, in one transaction, then shows the page, on its Pay groups tab, keeping only the list's query, with "Archived <legal name>" or "Restored <legal name>". Both are allowed whether or not the Account it belongs to is Archived, and a restore never clashes on registration number, since an Archived Legal Entity still holds its own. Archiving an Archived one, or restoring one that isn't, writes nothing and adds no Change. One that fails unexpectedly keeps the page with "Couldn’t <archive|restore> <legal name>: something went wrong. Try again." Its Changes show an Archived or Restored Change with its one field, Archived Yes or No (`ChangesTab`'s `showArchiveFields`), where Account's shows the kind alone.

### Pay groups

Every Legal Entity has one or more **Pay groups**: the Workers it pays together, on one **Pay frequency** (Weekly, Fortnightly, Four-weekly, Semi-monthly or Monthly) and one **Pay date** rule, relative to the **Pay period**. A Pay group stores only that structure, never the dates themselves, and nothing in Entities works them out ([ADR 0049](../../docs/adr/0049-a-pay-group-stores-the-structure-of-its-pay-dates-and-schedules-calculates-them.md)). It belongs to one Legal Entity for good, has a name unique within it, ignoring case, Archived ones included, and announces no Events. Only Weekly, Fortnightly and Four-weekly ones have a period start, the day their Pay periods are counted from; Monthly ones follow the calendar month, and Semi-monthly ones the 1st to the 15th and the 16th to the month's end. The rule is one of five kinds: the last day of the period; N days before it ends; N days after it ends, N from 1 to one Pay period's length (`payPeriodDays` in `app/lib/pay-groups.ts`); the last given weekday of the period, or the first after it ends; or, for Monthly only, a day of the month of the period's month or the following one.

**The Pay groups tab** (`/entities/:id`) lists each Pay group's name, its Pay frequency and rule in words, and, for one that names its own Payroll provider, "Provider: <name>" ("(archived)" when it's Archived), but nothing for one that follows its Legal Entity's, open ones first and Archived ones last with an Archived badge, each by name. Each row has **Edit** ([below](#adding-and-editing-pay-groups)), and one **Add pay group** sits below them. A Legal Entity with none, which a server a deploy behind could still add, shows "No pay group yet: add one", linking to Add pay group.

**Archive**, on each open row, asks first, "Archive <name>?"; **Restore**, on each Archived row, doesn't ask. Each posts to the tab's own action (`intent` `archive` or `restore`, and the `payGroupId`), which writes the Pay group and its Archived or Restored Change, recording Archived, in one transaction, announcing nothing, then shows the tab, keeping the list's query, with "Archived <name>" or "Restored <name>", the header and the tab's order updated. A Legal Entity always keeps an open Pay group: Archive is disabled on its last, with the hint "A legal entity needs at least one pay group", and the server refuses it too (`lastOpenPayGroup`), locking the Legal Entity's row first, so of two Archives at once, the second is refused. A refusal the page didn't foresee, that or a Legal Entity Archived meanwhile, shows the tab as it is with "Couldn’t <archive|restore> <name>: <why>". Archiving an Archived Pay group, or restoring an open one, writes nothing, and a restore never clashes on name, since an Archived Pay group keeps its own. An unexpected failure keeps the tab with "Couldn’t <archive|restore> <name>: something went wrong. Try again." An Archived Legal Entity shows its Pay groups as they were, with no Add pay group, Edit, Archive or Restore, and "No pay group yet" with no link, and Archiving and restoring the Legal Entity leave its Pay groups as they are.

**The header's** fourth detail, after Registration number, leaves Archived Pay groups out: "Pay group", with its rule in words, for one open Pay group; "Pay groups", with the count and names, each linking to its row on the tab (`#pay-group-<id>`), for several; and "None" for none, linking to Add pay group, but for an Archived Legal Entity.

### Adding and editing pay groups

**Add pay group** (`/entities/:id/pay-groups/new`), titled "Add a pay group to <legal name>", and a row's **Edit** (`…/pay-groups/:payGroupId/edit`), titled "Edit <name>" and filled in, an Archived Pay group's included, are one form, `PayGroupForm` in `app/components/pay-group-form.tsx`: Add a legal entity's First pay group's fields (`PayGroupFields`), with their checks, "Save (n to fix)" and clearing on a new Pay frequency. Add's name follows the Pay frequency until typed, as the First pay group's does; Edit's doesn't. Each replaces the Legal Entity's page beside the list, as its Edit does, and keeps the list's query. Everything is editable but whose it is: a Pay group never moves. Its **Payroll provider**, last, is "Same as legal entity" unless it names its own, offering the open Payroll providers, its Legal Entity's Country's first, and, on Edit, its own, shown "(archived)" if that's been Archived since, which a save that doesn't change it keeps. A newly named one is re-checked as it's saved, as a Legal Entity's is, coming back with "That payroll provider is archived now" or "That payroll provider is no longer available". Both actions parse with `payGroupInput` (`savePayGroup` in `app/data/pay-group-save.server.ts`), and the row and its Added or Edited Change, of only the fields that changed, commit in one transaction, the Legal Entity's row locked first, announcing nothing; a save that changes nothing writes nothing, and the last save wins. Saved, the Pay groups tab shows, keeping the query, with "Added <name>" or "Saved <name>".

A name another of the Legal Entity's Pay groups has, ignoring case, comes back as "<legal name> already has a pay group called <name>", ending "(archived)" for an Archived one: the unique index decides, so of two saved at once the second gets it. Both routes redirect to the Legal Entity's page for an Archived Legal Entity, and if it's Archived while the form is open, Save goes to its page with "Couldn’t save <legal name>: it was archived by someone else". An unexpected failure keeps the form with "Couldn’t save <name>: something went wrong. Try again." Every Pay group form, Archive's and Restore's included, submits the name as `payGroupName`, which `toastSubmission` names when there's no `legalName`.

**The rule in words** is one function, `payDateStructureInWords` in `app/lib/pay-groups.ts`, beside the Pay group types every page and write shares: `<Frequency> · paid <rule>`, the counted frequencies adding "from <weekday date>", such as "Fortnightly from Mon 5 Jan 2026 · paid on the last Friday of the period". Its rules read "on the last day of the period", "3 days before the period ends", "1 day after the period ends", "on the last Friday of the period", "on the first Friday after the period ends", "on the 25th of the month" and "on the 1st of the following month".

### Payroll providers

A **Payroll provider** runs a payroll: an **Internal payroll provider**, which is us, or an **External payroll provider**, a third party, in one **Country**. Its name is unique within its Country, ignoring case, Archived ones included, and the same name may be used in another Country. Payroll providers announce no Events. Every Legal Entity has one, chosen on Add and Edit ([above](#adding)), and its Pay groups follow it unless one names its own ([ADR 0050](../../docs/adr/0050-a-pay-group-follows-its-legal-entitys-payroll-provider-unless-it-names-its-own.md)). A Pay group's **effective** Payroll provider, its own, else its Legal Entity's, is worked out in one place, `effectivePayrollProviderId` in `app/lib/pay-groups.ts`: Used by, and anything else reading a Pay group's provider, asks it, never the Pay group's own column alone.

**The list column** (`/providers`) has the "Payroll Providers" heading with Add, a link to `/providers/new` keeping the query, a search of names (ignoring case), a **Country** dropdown (All countries, then each Country with a Payroll provider, Archived ones included, by name), a **Kind** dropdown (All kinds, Internal, External), the rows (flag, name and kind), a pager and Show archived, which lists only the Archived ones, as the Legal Entities list's does. Its query is `q`, `country` (an ISO 3166-1 code), `kind` (`internal` or `external`), `archived` (bare), `page` and `size`, each left out at its default (`app/lib/payroll-provider-search.ts`). Every link in the section keeps it, the strip's included, and drops anything else. A malformed value reads as its default, and a page past the end shows the last.

**A Payroll provider's page** (`/providers/:id`) has `RecordHeader` with its name, its Kind and Archived badges, its actions (Edit and Archive, or Restore once it's Archived) and its details, its Country with its flag. Below it are its two tabs: **Used by**, at the page's own address, a row per open Legal Entity it runs, or with a Pay group that names it, by legal name: its flag and name, linking to its page with none of this section's query, and beside it, on one line separated by dots, its open Pay groups whose effective Payroll provider it is, those that follow it and any that name it, each linking to its row on the Pay groups tab (`#pay-group-<id>`), an override badged Override; and, with the list's Show archived, the Archived Legal Entities and Pay groups too, badged (`listPayrollProviderUsedBy`, in `app/data/payroll-provider-use.server.ts`), or a note, "No legal entity or pay group uses this payroll provider yet.", when there are none; and **Changes**, at `/providers/:id/changes`, keeping `changes-page` and the list's query: `ChangesTab` on its History (record kind `payroll-provider`), its Name, Kind, Country and Archived: an Added Change shows all three fields, an Edited Change only those that changed, and an Archived or Restored Change Archived Yes or No. It opens by its link even when Archived with Show archived off. Below `md`, it shows alone with a link back to the list.

An **Override** on Used by is an exception to ADR 0050's rule: a Pay group that names this Payroll provider as its own while its Legal Entity uses another. It's listed under its Legal Entity like any other, badged Override. One whose Legal Entity is Archived counts as Archived, so it shows only with Show archived.

**Add** (`/providers/new`) is a form titled "Add a payroll provider" (`PayrollProviderForm` in `app/components/payroll-provider-form.tsx`): **Name** ("Unique within its country"), submitted as `payrollProviderName`, which `toastSubmission` names; **Kind**, an Internal or External radio pair; and **Country**, the Country and kind pre-selected from the list's `country` and `kind`. Each field is checked as it's left and Save says "Save (n to fix)", while the server's zod schema (`app/data/payroll-provider-input.server.ts`) stays the authority, the name trimmed. A name its Country already has, ignoring case, comes back as "There's already a payroll provider called <name> in <Country>", ending "(archived)" for an Archived one: the unique index decides, so of two added at once the second gets it. The row and its Added Change, of its name, kind and Country, commit in one transaction (`addPayrollProvider`, in `app/data/payroll-providers.server.ts`, whose operations `createEntitiesData` gives with the rest). Saved, the new Payroll provider's page opens, keeping the query, with "Added <name>"; a save that fails unexpectedly keeps the form with "Couldn’t save <name>: something went wrong. Try again."

**Edit** (`/providers/:id/edit`), from the header's Edit, keeping the query, replaces the page beside the list with the same form titled "Edit <name>", filled in. Name, kind and Country all change, with Add's checks and name clash, the Payroll provider's own name, recased, never clashing. Saved, its page opens, keeping the query, with "Saved <name>". Only the fields that changed go into its Edited Change, written with the row in one transaction (`editPayrollProvider`); a save that changes nothing writes nothing, and the last save wins, as a Legal Entity's does. Edit on an Archived Payroll provider goes to its page; a save after it was Archived meanwhile goes to its page with "Couldn’t save <name>: it was archived by someone else"; and an unexpected failure keeps the form with the usual toast.

**Archive**, on an open Payroll provider's header, asks first: "Archive <name>?", saying it stays on the legal entities and pay groups that already use it, but can't be newly chosen, and can be restored from Show archived. It's allowed whether or not anything uses it. **Restore**, on an Archived one's header in place of Edit and Archive, doesn't ask, and never clashes on name, which an Archived one keeps. Each posts its `intent` and `payrollProviderName` to the page's action, which writes the row and its Archived or Restored Change, recording Archived, in one transaction (`archivePayrollProvider`, `restorePayrollProvider`), then shows the page, keeping only the list's query, with "Archived <name>" or "Restored <name>". Archiving an Archived one, or restoring an open one, writes nothing; an unexpected failure keeps the page with "Couldn’t archive <name>: something went wrong. Try again." (or restore).

It was admitted into the platform's `apps` list by one platform change ([ADR 0023](../../docs/adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)), so `@poc/chrome` type-checks `slug="entities"`.

**Only Administrators use it.** Its entry is `gated` with no Inbox folder, so the Shell asks FGA (`can_view` on `app:entities`), shows Entities in the navigation only to those it lets view it, Administrators, and answers 404 for `/entities` to anyone else. Entities refuses anyone else itself, by asking FGA, as Holidays does ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): its root's last middleware, the vendored `appGate("entities", rootData)`, is a live Check of `can_view` on `app:entities`, as the request's User (the Impersonated one, while an Impersonation runs), through Entities' own read-only client ([FGA](#fga)), before any loader or action runs. A User FGA says no to sees `NotPermitted` ("Only Administrators can use Entities.") in place of any page, a missing one included. When FGA doesn't answer, the gate answers 503 and every page shows "Entities couldn't check your access" with Try again: never Not permitted. `/auth/*` goes through without asking. In Isolation its sidebar shows the Apps FGA says the User sees.

## Setup

From a clean checkout, with Node 24 (`.nvmrc`) and AWS credentials for the platform's account:

```sh
cd external/entities
# Its postinstall runs `sst install`: SST's platform types and providers,
# which `npm run typecheck` needs. It deploys nothing.
npm ci
cp .env.example .env
```

Then, once per tenant, set the secrets (below), and run the platform's stage first ([Shell mode](#shell-mode)).

Entities has its own SST app, `poc-entities`, in `sst.config.ts` and `infra/`: the platform's AWS account, `eu-west-2`, Auth0 tenants and stage names, with its own pinned `sst` version. It declares Entities' site, `Entities`, its own Auth0 client, linked as `EntitiesAuth`, its database, linked as `EntitiesDatabase` ([The database](#the-database)), where it asks FGA, linked as `EntitiesFga` ([FGA](#fga)), `EntitiesSubscriber`, its rule on the platform's Bus, retrying into `EntitiesFailedEvents` ([Account's Events](#accounts-events)), and `EntitiesOutboxSweep`, which publishes what its writes left in its outbox ([Legal Entity Events](#legal-entity-events)), and it links the platform's `Bus`, from `platformBus()`, to what drains the outbox, and the platform's `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and `ImpersonationLookup`, which `platformLinks()` rebuilds from what the platform publishes to SSM. The site gets `SHELL_URL` and `APP_URL` from the platform's hostname convention, repeated in `infra/domain.ts` (label `entities`, dev port 5182), and `POC_IMPERSONATE` from `impersonationEnvironment()`.

### The deploy client

Entities' Auth0 client is deployed by its own `poc-entities-deploy` machine-to-machine client on each tenant, which deploys Entities' Auth0 client and nothing else.

| Secret              | Value                                       |
| ------------------- | ------------------------------------------- |
| `Auth0Domain`       | the tenant's canonical `*.auth0.com` domain |
| `Auth0ClientId`     | `poc-entities-deploy`'s client id           |
| `Auth0ClientSecret` | `poc-entities-deploy`'s client secret       |

Create `poc-entities-deploy` in the tenant's dashboard (Applications → Create Application → Machine to Machine), authorized for the Auth0 Management API with only these scopes, as `poc-holidays-deploy` is:

- `read:clients`, `create:clients`, `update:clients`, `delete:clients`
- `read:client_keys`, `update:client_keys` (reading the client's secret back, and setting how it authenticates)
- `read:connections`, `update:connections` (looking `Global` up, and enabling the client on it)

Set the secrets for every personal stage with `--fallback`:

```sh
npx sst secret set Auth0Domain <tenant>.auth0.com --fallback
npx sst secret set Auth0ClientId <client id> --fallback
npx sst secret set Auth0ClientSecret <client secret> --fallback
```

Entities' client, in `infra/auth.ts`, is declared as the platform declares a Platform App's in its `infra/auth.ts`, and as Holidays declares its own: `regular_web`, named `poc-<stage>-entities`, RS256 pinned, `/auth/callback`, a logout URL back to its own `/` everywhere but `qa` ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), `initiateLoginUri` on `qa`, `ClientCredentials`, a random cookie secret, and one `ConnectionClient` on the database connection. When the platform changes how it declares its Apps' clients, change Entities' to match.

### FGA

Entities asks FGA itself, with its own `entities` client, read-only on the platform's store, so it can be revoked or rotated without touching the platform's or Holidays' clients. `infra/fga.ts` links it to the site as `EntitiesFga`, in `@poc/fga`'s `FgaLink` shape, and `app/lib/fga.server.ts` builds an asker from it for each request:

- **Under `sst dev`** (Shell mode and Isolation), it asks the local OpenFGA's `dev` store, with no credentials, reading the store's ids from the platform's `.fga-keys.json` at the repo root, which the platform's `npm run dev` writes. Without that file, `npm run dev` stops and says so.
- **On `qa` and production**, it asks the stage's Auth0 FGA store, reading what the platform publishes under `/poc/<stage>/platform/fga/…`, as the `entities` client, from two secrets:

| Secret                    | Value                          |
| ------------------------- | ------------------------------ |
| `FgaEntitiesClientId`     | the `entities` client's id     |
| `FgaEntitiesClientSecret` | the `entities` client's secret |

Make the `entities` client on each stage's store with FGA in Auth0 FGA's dashboard (Settings → Authorized Clients), with only the "Read and query" permission, beside the platform's `deploy`, `writer` and `reader` and Holidays' `holidays` (the platform's docs/development.md, "A stage's FGA"). Set its secrets for the stage alone:

```sh
npx sst secret set FgaEntitiesClientId <client id> --stage qa
npx sst secret set FgaEntitiesClientSecret <client secret> --stage qa
```

Personal stages need neither.

### Setting them from `.env`

`npm run secrets:set` sets them from `.env` (`scripts/set-secrets.sh`), each from its upper-case variable, listed in `.env.example`: the deploy client's three on every stage, and the `entities` FGA client's two only with `--stage qa` or `--stage production`:

| Variable                     | Secret                    |
| ---------------------------- | ------------------------- |
| `AUTH0_DOMAIN`               | `Auth0Domain`             |
| `AUTH0_CLIENT_ID`            | `Auth0ClientId`           |
| `AUTH0_CLIENT_SECRET`        | `Auth0ClientSecret`       |
| `FGA_ENTITIES_CLIENT_ID`     | `FgaEntitiesClientId`     |
| `FGA_ENTITIES_CLIENT_SECRET` | `FgaEntitiesClientSecret` |

It fails, setting none, if any it needs is missing or empty, and passes its arguments on to `sst secret set`, so `npm run secrets:set -- --fallback` sets every personal stage's. With `--stage <stage>` it reads `.env.<stage>` instead of `.env`, if that exists.

### `.env`

`.env` (gitignored, from `.env.example`) holds the secrets' values for `npm run secrets:set`, and `POC_IMPERSONATE`, the emails an Administrator may impersonate ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). Who is an Administrator, and so may start one in Isolation, FGA says, through `EntitiesFga` (`entitiesAdministratorCheck` in `app/lib/fga.server.ts`). In Shell mode, list the same emails as the platform's `.env`, so Entities honours the Impersonations the Shell starts.

## Shell mode

Entities framed by the Shell at `http://platform.poc.localhost:5173/entities`, with each on your personal stage. Both default to the same stage name, so they find each other with no configuration.

1. In the platform's checkout, `npm run dev`, as usual. Its first run on a stage publishes the values Entities rebuilds its links from, and it sets the local OpenFGA up and writes `.fga-keys.json`. Who may use Entities is then FGA's `dev` store's Administrators.
2. In **its own terminal** (a new window or tab, not a pane of the platform's `sst dev` multiplexer), from `external/entities/`:

   ```sh
   npm run dev
   ```

   It runs `sst dev`, which deploys Entities' Auth0 client and links, then runs `react-router dev` at `http://entities.poc.localhost:5182`, on a strict port, and a `Database` pane that runs `npm run db:dev` ([The database](#the-database)).

Sign-in, sign-out, the theme, navigation and Impersonation then work as for Holidays. Entities' own URL, opened directly, puts you back in the Shell through its Bridge.

## Isolation

```sh
npm run dev:isolated
```

It runs Entities alone, without the Shell and with no platform process running ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)): `sst shell --target Entities` hands it its links, then `react-router dev` runs with `POC_ISOLATED=1`. It draws the navigation and header itself, and signs itself in and out. It uses the same port as `npm run dev`, so it can't run alongside it.

`sst shell` hands out the links your stage had when `npm run dev` last deployed it, so on a new stage, or whenever a change adds a link, run `npm run dev` until it's up, then stop it, before `npm run dev:isolated`. Otherwise it fails on its first request with `"EntitiesFga" is not linked in your sst.config.ts`, naming whichever link is missing. Isolation doesn't start the database: after Docker restarts, run `npm run db:up` first, and run `npm run db:migrate` after pulling new migrations.

## Per stage

Each stage, `qa` included, comes up in this order:

1. **The platform first**, from a commit with Entities' Admission and Account's side of Entities: its Copy of Legal Entities, its Legal Entities tab and `npm run announce`. That publishes the values Entities rebuilds its links from, under `/poc/<stage>/platform/…`, its FGA store's and network's included, and gives the Shell Entities' URL, for its navigation and `frame-ancestors`.
2. **Then Entities**, from `external/entities/`: `npm run dev` on a personal stage, `npm run deploy:qa` on `qa`. Its deploy fails when the platform's stage hasn't published its values, when it has no FGA or network there, or when the vendored Contract level is below the platform's floor ([How stages fail](#how-stages-fail)). Otherwise it publishes its level (2) at `/poc/<stage>/apps/entities/contract`.
3. **Then `npm run announce`**, Account's, after Entities' deploy has made its rule on the Bus, so Entities' Copy of Accounts holds the Accounts that existed before it (see Account's README). It's safe to run again.

**Removing a stage** goes the other way: remove Entities' stage (`npx sst remove --stage <stage>` here) before the platform's, since its rule sits on the platform's Bus and its cluster in the platform's subnets.

## `qa`

On `qa`, Entities runs at `https://entities.poc.qa.testglobal.net`, framed by the Shell at `https://platform.poc.qa.testglobal.net/entities`. Its site declares that hostname on the `qa` zone (`poc.qa.testglobal.net`), with its own certificate and DNS record, which SST creates and removes with Entities' stage. On `qa` its Auth0 client has no logout URL, since only the Shell signs out there, and has `initiateLoginUri`. It links no Impersonation records: Impersonation is dev-only.

1. **The secrets**: create `poc-entities-deploy` on the `qa` tenant, with the scopes [above](#the-deploy-client), and the `entities` FGA client on `qa`'s store ([FGA](#fga)), then set their five secrets for `qa` alone, by hand or from `.env.qa` with `npm run secrets:set -- --stage qa`:

   ```sh
   npx sst secret set Auth0Domain <qa tenant>.auth0.com --stage qa
   npx sst secret set Auth0ClientId <client id> --stage qa
   npx sst secret set Auth0ClientSecret <client secret> --stage qa
   npx sst secret set FgaEntitiesClientId <client id> --stage qa
   npx sst secret set FgaEntitiesClientSecret <client secret> --stage qa
   ```

2. **Deploy in the [order above](#per-stage)**: the platform (`npm run deploy:qa` in its checkout), then Entities (`npm run deploy:qa` here), then `npm run announce`.

### Checking `qa` by hand

After each deploy that changes how Entities fits with the platform, check on `qa`:

- [ ] As an Administrator, Entities shows in the Shell's sidebar, straight after Holidays, and opens framed at `/entities/entities`, under the sections strip, with only Legal Entities and Payroll Providers live.
- [ ] As someone who isn't an Administrator, Entities isn't in the sidebar, and `/entities/entities` isn't found.
- [ ] Entities' own URL, opened directly, puts you back in the Shell; sign-out from the Shell signs Entities out too, and switching the theme reaches it.
- [ ] Adding an Account's Legal Entity in Entities shows it on that Account's Legal Entities tab in Account; editing, Archiving and restoring it there show too.
- [ ] A new Account added in Account appears in Entities' Belongs to filter once you navigate, and renaming or Archiving it there shows its new name, or "(archived)", in Entities.
- [ ] After the deploy, `npm run announce` (Account's) backfills Entities' Copy of Accounts: every Account shows in Belongs to, the Archived ones marked. Re-running it changes nothing.

## The database

Entities owns a Postgres database, as each App does ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md), [ADR 0026](../../docs/adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)), reached through Kysely and `pg` with the vendored `@poc/db`, laid out as the platform's per-App pattern ([`@poc/db`'s README](../../packages/db/README.md#the-per-app-pattern)): `db/` holds its migrations (`migrations/index.ts` lists them), its seed, its generated `types.ts`, `local.ts`, `scripts.ts` and `migrator.ts`. Its migrations create `legal_entities`, with a unique index on the Country and the registration number ignoring case and spaces (Archived ones included, none never clashing), and its `payroll_provider_id`, referencing `payroll_providers` and required: every Legal Entity has a Payroll provider. It was added nullable, the backfill below gave every Legal Entity already there one, and a later migration made it required once that had run everywhere ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), Entities' Copy of Accounts (`account_copies`), its History (`@poc/history`'s, record kinds `legal-entity`, `pay-group` and `payroll-provider`), its outbox, which the seed's `reseed` writes to, `pay_groups`, with a unique index on the Legal Entity and the lowercased name, and check constraints for the Pay frequency, the period start (present exactly for the counted frequencies), which parameters each rule kind has, N's range per Pay frequency, a day of the month from 1 to 31, and that only Monthly Pay groups have one, and `payroll_providers`, with a unique index on the Country and the lowercased name, Archived ones included, and a check that the kind is `internal` or `external`. `pay_groups` has a `payroll_provider_id` too, referencing `payroll_providers`: a Pay group's own, or none when it follows its Legal Entity's, so it stays nullable for good.

**The backfill**, `2026121005_backfill_pay_groups`, plain SQL frozen like any migration, gives each Legal Entity without a Pay group, Archived or not, one named "Monthly", Monthly, paid on the last day of the period, at version 1, with its Added Change by System (record kind `pay-group`), and leaves a Legal Entity that has one alone. A Pay group's Changes, the backfill's included, hold the fields `payGroupChangeFields` in `app/data/pay-groups.server.ts` gives.

**The Payroll providers backfill**, `2026121008_backfill_legal_entity_payroll_providers`, frozen in the same style, adds one Internal Payroll provider named "Unassigned", in GB, by System, with its Added Change (record kind `payroll-provider`), if any Legal Entity, Archived or not, has none, and points each such one at it (using one already called that in GB instead). It writes no Legal Entity Change, bumps no `version` and announces nothing. Production starts empty, so it adds nothing there.

Loaders and actions reach it only through the data factory, `createEntitiesData(db, user, publisher)` in `app/data/legal-entities.server.ts`, which the root's middleware puts on the router context for the request's User. Each write and its Change add its Event to the outbox in one transaction, which `publisher` puts on the platform's Bus ([Legal Entity Events](#legal-entity-events)).

Its seed (`db/seed.ts`) is a write by System. First it adds the 5 seeded Payroll providers in `db/seeded-payroll-providers.ts`, with fixed ULIDs, none Archived, each with its Added Change by System: Recipher Payroll (Internal, GB), Recipher Payroll NL (Internal, NL), and three invented External ones, Northgate Payroll Services (GB), Liffey Payroll Bureau (IE) and Lohnwerk GmbH (DE). One already there, renamed or Archived, is left as it is, and one whose name its Country already uses isn't added: the seeded records that use it use that one instead. Then, through `@poc/events`' `reseed`, 12 Legal Entities with fixed ULIDs, none Archived, in `db/seeded-legal-entities.ts`, 2 Internal (Recipher Ltd, GB; Recipher B.V., NL) and 10 matching Account's seeded Copy of them exactly (`packages/account/db/seeded-legal-entities.ts`). Each has a seeded Payroll provider, part of its seeded row: Recipher Payroll the Internal one in GB and Recipher Payroll NL the one in NL, Northgate Acme's two British ones and Liffey its Irish one, and Recipher Payroll, in GB, every other, each in another Country from its own; none uses Lohnwerk. So a reseed puts a changed one back too, and moves a seeded Legal Entity the backfill put on "Unassigned" to its seeded Payroll provider, as an edit by System, which, as the App's own Edit of only that, announces nothing: `reseed`'s `unannounced` keeps the Payroll provider out of its Events. Each one's Added Change, by System, records whom it belongs to as Add's does: Belongs to, the Account's id or `internal`, and its Payroll provider by id. Then it adds the 14 seeded Pay groups in `db/seeded-pay-groups.ts`, with fixed ULIDs, each with its Added Change by System: one for every seeded Legal Entity and a second for Recipher Ltd and Acme Construction Ltd, using every Pay frequency and rule kind between them. Those two seconds name their own Payroll provider, another than their Legal Entity's: Recipher Ltd's Weekly hourly is Northgate Payroll Services', and Acme Construction Ltd's Fortnightly site staff Recipher Payroll's; the rest follow their Legal Entity's. A seeded Pay group already there is left as it is, but for one of those two still following its Legal Entity's, as one seeded before Pay groups had a Payroll provider is: it gets its own, as an edit by System, while one an Administrator gave another keeps it. One whose name its Legal Entity already uses, as the backfill's "Monthly" on a stage that had Legal Entities first, isn't added. Then `seedCopy` writes Entities' hand-kept Copy of the platform's 8 seeded Accounts, `db/seeded-accounts.ts`. Neither App imports the other's list: change one, change the other.

### Locally

Entities' database is `entities` in the platform's one local Postgres, the `poc` Docker container, started from the vendored `@poc/db/local`. Its owner role is `entities` (password `entities`), which migrates and seeds, and Entities connects as `entities_app` (password `entities_app`), which reads, inserts and updates, but never deletes or creates a table.

| Script                    | Runs                                                                        |
| ------------------------- | --------------------------------------------------------------------------- |
| `npm run db:dev`          | `db:up`, `db:migrate`, then `db:seed`: what `npm run dev`'s `Database` runs |
| `npm run db:up`           | starts the shared container and provisions Entities' roles and database     |
| `npm run db:down`         | stops the shared container, every App's (`-- -v` deletes its data too)      |
| `npm run db:migrate`      | runs the role step, then every pending migration                            |
| `npm run db:migrate:down` | reverts the latest migration                                                |
| `npm run db:seed`         | reseeds                                                                     |
| `npm run db:reset`        | drops `entities`, then creates, migrates and seeds it again                 |
| `npm run db:types`        | regenerates `db/types.ts` from the migrations, without Docker               |

To add a migration, add a timestamp-prefixed file to `db/migrations/`, list it in `index.ts`, run `npm run db:migrate`, then `npm run db:types`, and commit `db/types.ts`: `npm run typecheck` fails until you do. Each migration stays backwards-compatible with the code one deploy behind, and an applied one is never edited ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

Tests get their own copies: `vitest.global-setup.ts` builds a migrated, seeded `entities_test_…` template each run, and each test file's `testDb()` copies it. So `npm test` needs Docker running.

### On deployed stages

`infra/database.ts` copies the platform's `declareAppDatabase` and `withRdsCertificates`, which are the reference, as Holidays' does. On a deployed stage it declares:

- **Entities' network**: the platform's two private subnets, from `platformNetwork()`, and `EntitiesSecurityGroup`, Entities' own, which lets in Postgres from itself and from the platform's NAT instance's group, for Session Manager. It never joins the platform's `StageSecurityGroup` nor Holidays'.
- **`EntitiesCluster`**, an Aurora Serverless v2 cluster (Postgres 17, 0 to 2 ACU, pausing after 30 minutes idle), with production's protections as the platform's.
- **`EntitiesDatabase`**, the link the site reads, as `entities_app` with a `RandomPassword` (bump its `rotation` keeper to rotate it), over verified TLS.
- **`EntitiesMigrator`**, run on every deploy by `EntitiesMigration`, before the site updates. As the cluster's master user, it runs the role step, setting `entities_app`'s password, then the migrations, then, off production, the seed, so every non-production stage, `qa` included, starts from it, and production starts empty, then publishes what the reseed announced to the platform's Bus, logging a failure and leaving the Events to the sweep. A failed migration fails the deploy. It returns the latest migration's name, which the site gets as `ENTITIES_DATABASE_MIGRATION` (`none` until there's one).

To reach the cluster by hand, forward a port through the platform's NAT instance with Session Manager, as for the platform's clusters ([docs/development.md](../../docs/development.md)). Remove Entities' stage before the platform's: the cluster sits in the platform's subnets ([Per stage](#per-stage)).

## Legal Entity Events

Entities announces every Legal Entity add, edit, Archive and restore on the platform's Bus, as `poc.entities` `Legal Entity added`, `changed`, `archived` or `restored`, so Account keeps its Copy for its Legal Entities tab. Each carries the whole Legal Entity (id, legal name, Country, registration number, `accountId`, null when Internal, Archived and `version`), its Author, and, for a change, the changed fields' `before`, in `@poc/events`' shapes. Never its Payroll provider, which Entities keeps to itself, a reseed's Event included: an edit of only that records its Change but announces nothing, which a Copy, taking any higher `version`, never misses. Since a lost Event would leave Account's Copy stale for good, Entities announces through an outbox, as a Platform App does ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)), with the outbox, drain and sweep from the vendored `@poc/events/server`:

- **Each write** (`announcing` in `app/data/legal-entities.server.ts`) adds its Change and its Event to the `outbox` in the transaction that writes the row, so a refused or failed write announces nothing, and one that changes nothing (a save with nothing changed, Archiving an Archived one, restoring a live one) writes, records and announces nothing. Once it commits, the request drains the outbox to `publisher` (`app/lib/publisher.server.ts`, `eventBridgePublisher` on the linked `Bus`), waiting about 2 s at most and never failing the write: what it couldn't publish stays in the outbox.
- **`EntitiesOutboxSweep`** (`db/sweep.ts`, declared in `infra/database.ts` as the platform's `declareOutboxSweep`) drains what's left, as `entities_app`, daily while the cluster's `minCapacity` is `0 ACU` and every minute once it's raised. A run that can't publish fails, and its Events wait for the next.
- **`EntitiesMigrator`** drains what the reseed announced once the seed commits.
- **The `Bus` link**, `platformBus()`'s, grants only `events:PutEvents` on the platform's Bus, and only these three have it: the site, the migrator and the sweep. Delivery is at least once, so Account applies a repeat or a late, older `version` as nothing.
- **`entities_app`** may delete from the outbox, and from nothing else, so a drain can remove what it published.

In Isolation (`dev:isolated`, under `sst shell`), the writes publish to your personal stage's Bus. The e2e suite links no Bus, so its writes' Events stay in `entities_e2e`'s outbox, and each write logs that it couldn't publish.

## Account's Events

Entities keeps its Copy of Accounts (`account_copies`: id, name, Country, Archived and `version`) up to date from Account's Events, by a rule on the platform's Bus in its own SST app ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)). `infra/subscriber.ts` copies the platform's `declareBusSubscriber`, which is the reference, as `database.ts` copies `declareAppDatabase`:

- **`EntitiesSubscriber`**, made with `sst.aws.Bus.subscribe` on the Bus's ARN from the vendored `platformBusArn()`, which grants nothing (only `platformBus()` grants `PutEvents`), filtered on `poc.account`. Its Lambda, `db/subscriber.handler`, runs in Entities' network on deployed stages with `EntitiesDatabase`, a 30 s timeout and `ENTITIES_DATABASE_MIGRATION`, so it updates after the migrations. Under `sst dev` it runs on the laptop, hearing the personal stage's Bus.
- **`EntitiesFailedEvents`**, a queue kept 14 days: an Event that fails after Lambda's 2 retries, or EventBridge's 24 h, lands there for inspection. Running Account's `npm run announce` again repairs a Copy it left stale ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)).

The handler is the vendored `subscriberHandler`, which checks each Event against `@poc/events`' shapes and acknowledges a detail-type it doesn't know. `receive` (`app/data/receive.server.ts`) applies `Account added`, `changed`, `archived`, `restored` and `announced` alike with `applyToCopy`: a higher `version` wins, so a repeat or an older version arriving late changes nothing, and Archived Accounts stay as rows. Every other Event is ignored.

**Entities' pages don't hear Nudges.** They read the Copy when they load, so a new, renamed or Archived Account shows once you navigate, and a save checks the Account's current state in the Copy rather than trusting the page. In Isolation, and in the e2e suite, Entities hears no Events: its Copy holds only what the seed puts there.

## How stages fail

As Holidays' ([its README](../holidays/README.md#how-stages-fail)): each side removes only its own resources, and both fail closed. Entities' `npm run dev` or deploy fails with "no platform stage `<stage>`" until the platform's has run there, with "re-vendor `@poc/*`" when the vendored Contract level is below the platform's floor, with "no FGA on stage `<stage>`" or "no platform network on stage `<stage>`" on a deployed stage the platform hasn't published them for, and at once on a deployed stage without a domain. With Entities' stage removed, the Shell still lists Entities, but its frame doesn't load.

## Checks

Run these from `external/entities/` before calling work done. The platform's root checks don't cover `external/`; CI runs them in its `entities` job.

| Script                 | Runs                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `npm run typecheck`    | `react-router typegen && tsc`, twice, then `db:types --verify` |
| `npm run lint`         | `eslint .`                                                     |
| `npm test`             | `vitest run`                                                   |
| `npm run format`       | `prettier --write .`                                           |
| `npm run format:check` | `prettier --check .`                                           |
| `npm run vendor`       | re-vendors `@poc/*`, then runs the rest                        |
| `npm run e2e`          | the Playwright suite, in Isolation ([e2e](#e2e))               |

- TypeScript and its strictness match the platform's (`~6.0.3`, `strict`, `verbatimModuleSyntax`, `isolatedModules`), because `tsc` type-checks the vendored `@poc/*` source as well as Entities' own. The SST app is type-checked apart, with `tsc -p tsconfig.sst.json`, which needs `.sst/platform`: `npm ci`'s postinstall installs it with `sst install`.
- `vitest.config.ts` is kept separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code, against the template database: `app/root.test.tsx` the root gate (an Administrator sees the page, anyone else Not permitted with no page's loader run, FGA not answering a 503 with Try again, `/auth/*` let through); `app/routes.test.ts` which paths `app/routes.ts` serves, the Payroll Providers section's included, and that Milestones, Schedules and Settings have none; `app/routes/payroll-providers.test.tsx` the Payroll providers list and its query handling, filters, paging and Show archived, a Payroll provider's page, its header, Used by's empty state and its Changes, `app/routes/payroll-provider-used-by.test.tsx` its Used by tab's Legal Entities, their Pay groups, overrides badged, their links, Show archived and the empty state, its 404s, and the sections strip's two live links and their queries; `app/routes/payroll-provider-new.test.tsx` Add a payroll provider, its pre-selection, no browser suggestions on its name, inline and server errors, the name clashes and the toasts; `app/routes/payroll-provider-edit.test.tsx` a Payroll provider's Edit, its link from the header, the save and its Changes, the save that changes nothing, the checks, the name clashes, the redirect for an Archived one, the 404s, and the toasts, an Archive meanwhile's included; `app/routes/payroll-provider-archive.test.tsx` a Payroll provider's actions, Archive's confirm, restoring, their Changes, the toasts and an unexpected failure; `app/data/payroll-providers.test.ts` the data factory's Payroll provider listing, search, filters, paging and Show archived, finding one, and adding one, its Added Change, announcing nothing, and the name clashes, two added at once included; `app/data/payroll-provider-edit-archive.test.ts` editing, Archiving and restoring Payroll providers, their Changes, announcing nothing, the save that changes nothing, the last save winning, the no-op Archive and restore, and the refusals (unknown, Archived, a name clash); `app/data/payroll-provider-input.test.ts` the Payroll provider form's validation, server and browser alike; `app/routes/legal-entities.test.tsx` the redirect from `/`, the list and its query handling, a Legal Entity's page, its details and its Belongs-to link through the Shell, its 404s and the sections strip, rendered with `createRoutesStub` (`app/test/render.tsx`) with the data factory on the router context; `app/routes/legal-entity-new.test.tsx` Add, its pre-selection, its Payroll provider picker (required, its order, flags and kinds, no Archived one, the refusals, the header's link), its First pay group's own (Same as legal entity by default, an override, a refusal at its field), its First pay group section, its pre-filled name and what a new Pay frequency clears, no browser suggestions on its text fields, inline and server errors, the Account and clash refusals and the toasts; `app/routes/legal-entity-archive.test.tsx` a Legal Entity's actions, Archive's confirm, restoring, the toasts and an unexpected failure; `app/routes/legal-entity-edit.test.tsx` Edit, its read-only Belongs to, no browser suggestions, the save and its Changes, changing its Payroll provider, keeping an Archived one, the refusals, the checks, clash refusals, the redirect for an Archived one, the 404s, and the toasts, an Archive meanwhile's included; `app/routes/legal-entity-changes.test.tsx` a Legal Entity's Changes, its second tab, at `/entities/:id/changes`; `app/routes/legal-entity-pay-groups.test.tsx` its Pay groups tab, their order, badges and empty state, every Pay frequency and rule kind in words, and the header's Pay groups detail with one, several or none; `app/routes/pay-group-form.test.tsx` Add pay group and a Pay group's Edit, the links to them on the tab and in the header, their saves and Changes, the checks, clearing, name clashes, the redirects, the 404s and the toasts, an Archive meanwhile's included; `app/routes/pay-group-archive.test.tsx` a Pay group's Archive, its confirm, its disabling on the last open one, Restore, the toasts, the header and order updating, the refusals, an unexpected failure, and an Archived Legal Entity's Pay groups; `app/data/legal-entities-list.test.ts` the data factory's listing, search, filter, paging and Show archived; `app/data/legal-entity-add.test.ts` adding, with its first Pay group, their Changes, nothing written when the Pay group fails, the Archived-Account check and the registration-number clashes; `app/data/legal-entity-archive.test.ts` Archiving and restoring, their Changes, doing nothing when there's nothing to do, and an Archived Account; `app/data/pay-group-add-edit.test.ts` adding, finding and editing Pay groups, their Changes, the save that changes nothing, the last save winning, name clashes, two added at once included, and the refusals; `app/data/pay-group-archive.test.ts` Archiving and restoring Pay groups, their Changes, refusing the last open one, two Archives at once included, the no-op writes, the refusals, and a Legal Entity's Archive leaving its Pay groups alone; `app/data/legal-entity-payroll-provider.test.ts` a Legal Entity's Payroll provider on Add and Edit, its Changes, the Archived and unknown refusals, keeping an Archived one, its Events carrying none, and `listPayrollProviders` and `listPayrollProviderUsedBy`; `app/data/pay-group-payroll-provider.test.ts` a Pay group's own Payroll provider on Add, Edit and a Legal Entity's first, its Changes, `legal-entity` included, the Archived and unknown refusals, keeping an Archived one, one Change on a Legal Entity's provider change and none on its Pay groups, and Used by's Pay groups, following, overriding and Archived; `app/routes/pay-group-payroll-provider.test.tsx` the Pay group form's Payroll provider, its default and options, an override's row and Changes, going back to following, keeping an Archived one, and the refusals; `app/data/legal-entity-edit.test.ts` editing, its Edited Change, the save that changes nothing, the last save winning, and the refusals (unknown, Archived, a clash); `app/data/legal-entity-announce.test.ts` each write's Event, the writes that announce nothing, and an Event the Bus refuses staying in the outbox; `app/data/legal-entity-input.test.ts` the form's validation, server and browser alike; `app/data/pay-group-input.test.ts` the Pay group form's, each rule kind and frequency, and N's limits; `app/data/receive.test.ts` `receive` with hand-made Account Events of each detail-type, in and out of order and repeated; `db/subscriber.test.ts` `EntitiesSubscriber`'s handler, from an EventBridge envelope; `db/sweep.test.ts` `EntitiesOutboxSweep` putting what's left on a fake EventBridge endpoint in `@poc/events`' shapes, and a refused put staying in the outbox; `db/seed.test.ts` the seed, its Pay groups and Payroll providers included, each seeded Legal Entity's Payroll provider, and the seeded Pay groups that name their own; `db/schema.test.ts` the registration-number index, `pay_groups`' name index and check constraints, `payroll_providers`' name index and kind check, `legal_entities`' and `pay_groups`' Payroll provider keys, and that every Legal Entity has one; `db/migrations.test.ts` the migrations' index, the Pay groups backfill and the Payroll providers backfill, against the schema it ran on; `app/lib/fga.server.test.ts` the Administrator check; `infra/fga-link.test.ts` the `EntitiesFga` link's properties; `db/migrator.test.ts` the deployed migrator, publishing what the reseed announced; `db/roles.test.ts` what `entities_app` may do, deleting only from its outbox, never from Legal Entities or Payroll providers; and `app/routes/not-found.test.ts` that any other path is a 404.

### e2e

A small Playwright suite of Entities' own, in Isolation, against the vendored `@poc/stub` standing in for Auth0 and the sign-out record ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)), as Holidays' is. It needs no AWS and no Auth0, but it needs Docker, for the local Postgres and OpenFGA. Run it on demand:

```sh
npx playwright install chromium   # first time
npm run e2e
```

- **Its servers** (`playwright.config.ts`, with ports, URLs, the client and Users in `e2e/config.ts`): the stub at `https://localhost:5383` (`e2e/stub.ts`), with a self-signed certificate `npm run e2e` makes first, and Entities as `dev:isolated` runs it at `http://entities.poc.localhost:5382`. Ports of their own, so it runs alongside `npm run dev`, the platform's e2e and Holidays'.
- **Its FGA store** is `entities-e2e`, in the local OpenFGA beside the platform's and Holidays'. `npm run e2e` runs `e2e/fga.ts` first, which makes it up to date with the platform's model, empties it and seeds it with alice its only Administrator, then writes its ids to git-ignored `e2e/.fga.json`. Run the suite through `npm run e2e`: Playwright alone fails without that file.
- **Its database** is `entities_e2e`, which the global setup drops, creates, migrates and seeds on every run, then Archives Cobalt Facilities' Copy by passing a hand-made `Account archived` through `receive`, as Holidays' setup Syncs 2026. Nothing about Events goes further than `receive` in the suite.
- **Its Users**: `alice`, an Administrator, signs in by default; `bob`, who isn't, with `test.use({ user: "bob" })`.
- **Its specs** (`e2e/tests/`): `sign-in.spec.ts`, alice gets in at the Legal Entities under the strip and signs out back to the stub's sign-in, and bob sees Not permitted; `legal-entities.spec.ts`, filtering by Belongs to, which marks the Archived Account, and searching, with every link keeping the query, opening a Legal Entity by its address, on its Pay groups tab with its Pay group in words in its header, and adding an Internal one with its first Pay group, its rule in words in its header and on its tab, and an Account's, with Add pre-selecting from `belongs-to`, the Archived Account not offered, a clash naming its holder and its Changes, and Archiving one, then restoring it from Show archived, and its Changes, and editing one, with its Edited Change; `payroll-providers.spec.ts`, adding a Payroll provider, choosing it on a Legal Entity, adding one of its Pay groups with another, its row naming it, then the Legal Entity and its following Pay group on the first's Used by, and the Pay group, badged Override, on the other's, linking to its row.

## The vendored `@poc/*` packages

Entities depends on `@poc/frame`, `@poc/chrome`, `@poc/auth`, `@poc/ui`, `@poc/db`, `@poc/history`, `@poc/events` and `@poc/fga`, and, as a dev dependency, `@poc/stub`, as `npm pack` tarballs in `vendor/`, referenced as `file:vendor/poc-<name>-0.1.0-<sha>.tgz`, all from one platform commit that admits Entities, whose full sha is in their names. They hold raw `.ts` and `.tsx` source with no build step: Vite inlines them, and the lockfile's integrity hashes pin them.

- **Never edit `vendor/` by hand**, and never install a `@poc/*` package another way. Re-vendor instead.
- **Styles:** the root imports `@poc/ui/globals.css`, whose `@source` lines find the classes in the vendored `@poc/ui` and `@poc/chrome` as well as Entities' own.
- **`@poc/db`'s tools** for `db:types`, `@electric-sql/pglite`, `kysely-codegen` and `prettier`, are its dev dependencies, so Entities lists them as its own.

### Re-vendoring

```sh
npm run vendor
```

It runs the platform's `npm run pack:poc` in the platform checkout (`POC_PLATFORM`, by default `../..`), which refuses a dirty tree, so commit there first; replaces the tarballs in `vendor/`; rewrites the `file:vendor/…` specifiers in `package.json`; then runs `npm install`, `typecheck`, `lint`, `test` and `format:check`. Commit `vendor/`, `package.json` and `package-lock.json` together.

Re-vendor when the platform raises the Contract floor above the Contract level you vendored, or when you want a newer `@poc/*`. The Shell–App contract changes only additively or by expand and contract ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), so a snapshot keeps working with the live Shell until then.
