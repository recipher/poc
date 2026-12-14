# Time

Time is the third **External App**: a React Router App the Shell frames at `/time`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), as [Holidays](../holidays/README.md) and [Entities](../entities/README.md) are. It's where **Workers'** Leave and Absence live: a Worker asks for Time off and sees their Balances, an Approver decides, records and corrects it, and an Administrator sets the Policies it's counted by. Its Users are exactly Worker's: a **Worker** themself, an **Account Owner**, a **Workforce manager** and an **Administrator**, but not a **Payroll manager** ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks.

**Three sections** ([Sections](#sections)), each shown only to a User who has it:

- **My time off**, for a User who owns a Worker: their Leave year as a calendar, their [Balances](#balances), and [Time off](#time-off) they ask for, report, change, withdraw and cancel themselves, Open Absence included ([My time off](#my-time)).
- **Team**, for an Approver (an Account Owner or Workforce manager) or an Administrator: the Workers whose time they manage, who's off from last week to the week after next, and on [a Worker's page](#a-workers-page-in-team) their requests to decide, with the clash, and Time off to record, correct, cancel or end ([Team's list](#teams-list)).
- **Policies**, for an Administrator: the Types and the Policies that stack over them ([Types and Policies](#types-and-policies)), and the Entitlements, where an Adjustment is made ([Entitlements and Adjustments](#entitlements-and-adjustments)).

**What Time owns**, in [its own database](#the-database): Types, Policies, Adjustments and Time off with its counted days, each with its History. Balances and Entitlements are never stored, but worked out on every read ([ADR 0069](../../docs/adr/0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md)), on a **today** that the e2e run fixes ([My time off](#my-time)).

**What it announces** ([Time's Events](#times-events)): Types, every write of Time off, and a reminder before carried days lapse, as `poc.time`, through an outbox. The platform's `NudgeForwarder` turns each Time off Event into a Nudge to Time's open pages ([Nudges](#nudges)), and the Inbox tells Approvers of a request and Workers of what others did to theirs, finding them in FGA ([ADR 0072](../../docs/adr/0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)). Policies and Adjustments are never announced.

**What it hears** ([Hearing Events](#hearing-events)): Worker's Workers (Start and Leaving dates included), Account's Accounts (their Closures and Worked Holidays kept but never counted), Entities' Legal Entities (Closures and Worked Holidays included), Pay groups and Working weeks, and Holidays' Country-years, kept as **Copies**. A change to what a Worker's Working days rest on [Recounts](#recounts) their Time off still to come.

**Its seed** writes the Copies, and, off production, its own records once, only while it holds no Type ([The database](#the-database)). **Deploying** goes in an order across Apps ([Per stage](#per-stage)), and what only a deployed stage can show is [checked by hand on `qa`](#checking-qa-by-hand).

## Setup

From a clean checkout, with Node 24 (`.nvmrc`) and AWS credentials for the platform's account:

```sh
cd external/time
# Its postinstall runs `sst install`: SST's platform types and providers,
# which `npm run typecheck` needs. It deploys nothing.
npm ci
cp .env.example .env
```

Then, once per tenant, set the secrets (below), and run the platform's stage first ([Shell mode](#shell-mode)).

Time has its own SST app, `poc-time`, in `sst.config.ts` and `infra/`: the platform's AWS account, `eu-west-2`, Auth0 tenants and stage names, with its own pinned `sst` version. It declares Time's site, `Time`, its own Auth0 client, linked as `TimeAuth`, where it asks FGA, linked as `TimeFga` ([FGA](#fga)), and its database, linked as `TimeDatabase` ([The database](#the-database)), and it links the platform's Bus, as `Bus`, with only `events:PutEvents` on it, from `platformBus()` ([Time's Events](#times-events)), and the platform's `Auth0`, `SignOutRecord`, off `qa` `ImpersonationRecord` and `ImpersonationLookup`, and the server-side Nudge links `Realtime`, `Nudges` and `NudgesSecret` ([Nudges](#nudges)), which `platformLinks()` rebuilds from what the platform publishes to SSM. The site gets `SHELL_URL` and `APP_URL` from the platform's hostname convention, repeated in `infra/domain.ts` (label `time`, dev port 5183), `POC_IMPERSONATE` from `impersonationEnvironment()`, and the Maintenance switch's name and read grant from `platformMaintenance()` ([Maintenance](#maintenance)).

The AWS resources a deploy creates are Time's server (the `Time` site's Lambda and its assets, in the platform's private subnets), its database (`TimeSecurityGroup`, `TimeCluster`, `TimeMigrator` and its invocation, `TimeMigration`: [On deployed stages](#on-deployed-stages)), its outbox sweep (`TimeOutboxSweep`, a `CronV2` and its Lambda: [Time's Events](#times-events)), off `sst dev` its Carry-over job (`TimeCarryOverJob`, a `CronV2`, its Lambda and its role: [My time off](#my-time-off)), its subscriber (`TimeSubscriber`, its queue `TimeEvents`, `TimeFailedEvents`, `TimeEventSourceMapping`, the queues' policies and the rule on the platform's Bus: [Hearing Events](#hearing-events)) and, on `qa`, its certificate, DNS record and CloudFront distribution. In Auth0 it creates Time's client, its credentials and its enablement on the database connection.

### The deploy client

Time's Auth0 client is deployed by its own `poc-time-deploy` machine-to-machine client on each tenant, which deploys Time's Auth0 client and nothing else.

| Secret              | Value                                       |
| ------------------- | ------------------------------------------- |
| `Auth0Domain`       | the tenant's canonical `*.auth0.com` domain |
| `Auth0ClientId`     | `poc-time-deploy`'s client id               |
| `Auth0ClientSecret` | `poc-time-deploy`'s client secret           |

Create `poc-time-deploy` in the tenant's dashboard (Applications → Create Application → Machine to Machine), authorized for the Auth0 Management API with only these scopes, as `poc-entities-deploy` is:

- `read:clients`, `create:clients`, `update:clients`, `delete:clients`
- `read:client_keys`, `update:client_keys` (reading the client's secret back, and setting how it authenticates)
- `read:connections`, `update:connections` (looking `Global` up, and enabling the client on it)

Set the secrets for every personal stage with `--fallback`:

```sh
npx sst secret set Auth0Domain <tenant>.auth0.com --fallback
npx sst secret set Auth0ClientId <client id> --fallback
npx sst secret set Auth0ClientSecret <client secret> --fallback
```

Time's client, in `infra/auth.ts`, is declared as the platform declares a Platform App's in its `infra/auth.ts`, and as Entities declares its own: `regular_web`, named `poc-<stage>-time`, RS256 pinned, `/auth/callback`, a logout URL back to its own `/` everywhere but `qa` ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), `initiateLoginUri` on `qa`, `ClientCredentials`, a random cookie secret, and one `ConnectionClient` on the database connection. When the platform changes how it declares its Apps' clients, change Time's to match.

### FGA

Time asks FGA itself, with its own `time` client, read-only on the platform's store, so it can be revoked or rotated without touching anyone else's. `infra/fga.ts` links it to the site as `TimeFga`, in `@poc/fga`'s `FgaLink` shape, and `app/lib/fga.server.ts` builds an asker from it for each request, as the request's User, the Impersonated one while an Impersonation runs ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)):

- **Under `sst dev`** (Shell mode and Isolation), it asks the local OpenFGA's `dev` store, with no credentials, reading the store's ids from the platform's `.fga-keys.json` at the repo root, which the platform's `npm run dev` writes. Without that file, `npm run dev` stops and says so.
- **On `qa` and production**, it asks the stage's Auth0 FGA store, reading what the platform publishes under `/poc/<stage>/platform/fga/…`, as the `time` client, from two secrets:

| Secret                | Value                      |
| --------------------- | -------------------------- |
| `FgaTimeClientId`     | the `time` client's id     |
| `FgaTimeClientSecret` | the `time` client's secret |

**Stage setup.** On each stage with FGA, make the `time` client by hand in Auth0 FGA's dashboard (Settings → Authorized Clients), with only the "Read and query" permission, beside the platform's `deploy`, `writer` and `reader`, Holidays' `holidays` and Entities' `entities` (the platform's docs/development.md, "A stage's FGA"). Set its secrets for the stage alone:

```sh
npx sst secret set FgaTimeClientId <client id> --stage qa
npx sst secret set FgaTimeClientSecret <client secret> --stage qa
```

Personal stages need neither.

**The gate.** The root's last middleware, the vendored `appGate`, checks `can_view` on `app:time`. The platform's model gives `app:time` the viewers of `app:worker` through one fixed tuple, `app:time#viewers_of@app:worker` ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)), so whoever may use Worker may use Time. Anyone else sees Not permitted with Worker's reason, "There are no workers here for you to see.", and when FGA doesn't answer, Time answers 503 with "Time couldn't check your access" and Try again, never a refusal. `/auth/*` goes through without asking.

### Setting them from `.env`

`npm run secrets:set` sets them from `.env` (`scripts/set-secrets.sh`), each from its upper-case variable, listed in `.env.example`: the deploy client's three on every stage, and the `time` FGA client's two only with `--stage qa` or `--stage production`:

| Variable                 | Secret                |
| ------------------------ | --------------------- |
| `AUTH0_DOMAIN`           | `Auth0Domain`         |
| `AUTH0_CLIENT_ID`        | `Auth0ClientId`       |
| `AUTH0_CLIENT_SECRET`    | `Auth0ClientSecret`   |
| `FGA_TIME_CLIENT_ID`     | `FgaTimeClientId`     |
| `FGA_TIME_CLIENT_SECRET` | `FgaTimeClientSecret` |

It fails, setting none, if any it needs is missing or empty, and passes its arguments on to `sst secret set`, so `npm run secrets:set -- --fallback` sets every personal stage's. With `--stage <stage>` it reads `.env.<stage>` instead of `.env`, if that exists.

### `.env`

`.env` (gitignored, from `.env.example`) holds the secrets' values for `npm run secrets:set`, and `POC_IMPERSONATE`, the emails an Administrator may impersonate ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). Who is an Administrator, and so may start one in Isolation, FGA says, through `TimeFga` (`timeAdministratorCheck` in `app/lib/fga.server.ts`). In Shell mode, list the same emails as the platform's `.env`, so Time honours the Impersonations the Shell starts.

## Sections

Time has three sections, in a strip across the top at every width, as Entities' are, each shown only to a User who has it, and no strip at all for a User with one ([ADR 0071](../../docs/adr/0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)). `app/lib/sections.server.ts`'s `sectionsOf` asks once a request:

- **My time off** (`/my-time-off/:year?`), for a User who owns a Worker: the Worker in Time's Copy with the User's email, ignoring case, that FGA says they're `owner` of. Anyone else is redirected to `/`.
- **Team** (`/team`), for an Administrator, or a User whose `can_manage_time` list (`listViewable("worker", …, { relation: "can_manage_time" })`, cached per User, ADR 0035, not asked for an Administrator) has a Worker other than their own. Anyone else is Not permitted.
- **Policies** (`/policies`, which opens `/policies/default` beside the list of Policies, or below `md` shows the list alone; a Policy at its layer's address; and `/policies/entitlements`, its second tab), for an Administrator. Anyone else is Not permitted.

`/` opens the first section the User has, in that order; a User with none sees "No workers on your accounts yet.". Each strip link keeps its own section's query from a page in it (Team's `q`, `decide`, `archived` and `page`), and nothing else. When FGA doesn't answer, the page is the root's 503.

## Types and Policies

Policies stack in three layers ([ADR 0070](../../docs/adr/0070-leave-and-absence-are-one-record-told-apart-by-their-types-family-and-settings.md)): the **Default Policy**, a **Country Policy** and an **Account Policy** (one per Account in a Country). The Policies tab (`app/routes/policies-list.tsx`) lists them down the side: the Default, then each Country Policy by its Country's name with its Account Policies indented under it, each with how many Workers (Archived ones aside) it's a layer of, searched by Country or Account name. "Add a Policy" picks a Country and, optionally, an Account, and adds it there (an Account's with its Country's, if there's none), empty, changing nothing; below `md` the list and a Policy's page show one at a time.

A Policy is addressed by its layer: `/policies/default` (`app/routes/policies-default.tsx`), `/policies/:country` and `/policies/:country/:accountId` (`app/routes/policy.tsx`; a Country's code in lower case goes to its capitals, an unknown Country or Account is Not found). A layer with no Policy says "No Policy for France yet" with Add. Both routes draw `app/components/policy-page.tsx` from `app/data/policy-page.server.ts` and write through `app/data/policy-actions.server.ts`.

A Policy's page is a grid of its own stack only (`app/components/policy-grid.tsx`): Default, its Country, itself. Its first rows are the Leave year's start and the **Holidays**, then the **Types**, Leave then Absence, each by name. Each cell is what the row comes to once that layer has had its say (`app/lib/effective-policy.ts`): bold where the layer sets it, faint where it comes from the left, "Withdrawn" struck through, "–" where it isn't offered. Only the Policy's own column is edited; another column's heading opens that Policy. Narrow, the grid scrolls sideways with the Type column pinned.

Clicking a cell opens its dialog (`app/components/policy-dialogs.tsx`), which says what the layer above gives and sets all of the Type's settings together: approval in advance, backdating (none, up to 1–365 days, or unlimited), and whether it counts against an Entitlement, with an Allowance in whole and half days, 0 allowed, and its **carry-over rule**. The rule, in a Carry-over section shown only while the Type counts, is the most days that carry over into the next Leave year (in whole and half days from 0.5, or none: everything left lapses; a cap above the Allowance draws a note, never a refusal), how long they last (for good, or 1 to 11 months, only with a cap), and whether a deficit carries over or is written off, whatever the cap, with a sentence saying what it does to a Worker with days left and to one who is over. A cell of a Type that counts says the rule on a third line ("Up to 5 days carry over, for 3 months · a deficit carries", or "Nothing carries over"). The dialog starts from what the Policy sets, else what the layer above gives, else the Type's Family's settings (`familyDefaults` in `app/lib/policies.ts`: Leave needs approval, can't be backdated and counts, with an Allowance of 20 days, carrying nothing and writing a deficit off; Absence needs none, is backdated without limit and doesn't count). A Type the Policy lists can be handed back to the layer above, deleting its row (in the Default, it stops being offered). A Country Policy can withdraw a Type the layer above offers; an Account Policy can't, which the data refuses (`notCountryPolicy`), and a withdrawal stays when the Default stops offering the Type. The Leave year's cell sets a day from 1 to 28 and a month; below the Default it can be left to the layer above, and the Default's is never unset. The Holidays' cell ([ADR 0078](../../docs/adr/0078-a-policy-makes-a-workers-holidays-fixed-or-floating-and-floating-ones-join-one-types-entitlement.md)) sets them **Fixed** or **Floating** into a Type, chosen from those that count against an Entitlement in the Policy's stack, which the data checks too (`typeNotCounting`), or leaves them to the layer above; the Default may leave them unset, meaning Fixed. Like the Leave year, the lowest layer that sets them wins, either way (`resolveHolidays`), and a cell where no layer does says "Fixed". Under the grid, the page warns when the Type the Policy's Holidays float into is withdrawn, isn't offered or doesn't count there (`floatingHolidaysTrouble`), as they then add nothing. While a Policy in use floats its Holidays into a Type, the data refuses Archiving it, and withdrawing, handing back or changing it in any Policy where that would stop it counting in a floating Policy's own stack (`holidaysFloatInto`), and the page says why. A switch between Fixed and Floating changes Workers' Working days, so it [Recounts](#recounts) their Time off to come, and under Floating the Type's Entitlement gains the Worker's Floating Holidays ([Balances](#balances)).

An empty Policy (no Type set, no Leave year, no Holidays, and for a Country Policy no Account Policy under it) can be removed, and adding it again revives it under the same id. Under the grid, a Country Policy lists the Accounts with a Policy there, and every Policy lists the Workers under it, 10 to a page (`?workers-page=`), with their Entitlements in the Leave year each is in, each name opening that Worker in [Entitlements](#entitlements-and-adjustments). A Policy's Changes view (`?view=changes`) is its own History and every Type's as one list; removing and reviving are `edited` Changes, shown as Removed and Added again.

A Worker's **Effective Policy** (`effectivePolicy` in `app/lib/effective-policy.ts`, pure) follows their own Country and Account: no Account layer for an Unallocated Worker or while the Account is Archived, one Leave year start, and no Archived Type offered. Nothing stores it.

Under the grid, Add a Type takes a name, unique ignoring case across every Type, Archived ones too, and a Family, which never changes (a trigger refuses it). A new Type is offered nowhere until a Policy sets it. Each row renames, Archives or restores its Type; an Archived Type's row shows only with "Show archived Types" (`?archived=true`), its cell can't be edited, and the Default keeps what it said of it for when it's restored.

Only an Administrator reads or writes any of it: the loaders ask `sectionsOf`, and the action asks `administrator` afresh with `HIGHER_CONSISTENCY` (`requireAdministratorToWrite`). The action answers each form with its field errors (`app/data/policy-input.server.ts`), keeping the dialog open. The writes are `app/data/policies.server.ts`'s `createPoliciesData`, as the request's User: every edit of a cell or the Leave year, and removing or reviving a Policy, is one `edited` Change on the Policy, a version on, holding the Leave year's month and day, its `holidays`, `removed`, and the touched Type's whole set keyed by its id, its carry-over rule among them (`withdrawn`, or `null` once handed back; a Change from before carry-over, without the rule, reads as carrying nothing); adding a Policy is its `added` Change; a Type's add, rename, Archive and restore are Changes on the Type, each announced ([Time's Events](#times-events)). A Policy is never announced.

## Entitlements and Adjustments

Policies' second tab, `/policies/entitlements` (`app/routes/policies-entitlements.tsx`), an Administrator's alone, lists the Workers in use by name, ten a page, searched by name, Account or Country, with a column per Type that counts for any of them (`app/data/entitlements-page.server.ts`, `app/lib/entitlements.ts`). Each cell is the Worker's **Entitlement** for the Leave year they're in and, where it differs from the Allowance, its sum ("30 → 23 pro-rated +8 Holidays +3", `sumText` in `app/lib/balances.ts`), and its dialog lists how it's made up, Floating Holidays a figure of their own beside the Allowance. The table scrolls sideways with the Worker column pinned. The search (`q`), the page and the chosen Worker (`worker`, by clicking a name) stay in the query.

It's the one place an **Adjustment** is made (ADR 0069): clicking a cell opens `app/components/adjustment-dialog.tsx`, which takes signed days in halves, never 0, this Leave year or the next, and a required reason. The action (`app/data/adjustment-actions.server.ts`) asks `administrator` afresh, and `createEntitlementsData`'s `addAdjustment` (`app/data/entitlements.server.ts`, as the User) refuses a Worker it doesn't hold in use or a Type that doesn't count for them, and anchors it to the first day of the Leave year it's for by their Effective Policy today. It counts in whichever Leave year contains that day, so it follows a moved Leave year start. `adjustments` is insert-only by trigger, whoever writes: an Adjustment is countered by another, never changed or removed. It has no Change and no Event.

Beneath the table are the Adjustments made, newest first, each with its reason, who and when: the chosen Worker's alone, or else the newest 20 among the Workers matched, with Show more (`adjustments=N`).

**A Carry-overs view** sits beside it under the same search (`view=carry-overs`; the switch keeps the query, and carries a count of the matched Workers' Carry-overs that want a look: unused days within 28 days (`reminderLead`) of their expiry date, about to lapse, or days lapsed; a cell's status line and a row's use-by are amber for the same). Its count, filters and forecast look across every Worker the search matches (`carryOversViewData` in `app/data/entitlements-page.server.ts`, `app/lib/carry-overs-view.ts`, `app/components/carry-overs-view.tsx`): a row per Worker and Type with a Carry-over into the Leave year they're in, grouped by Worker, saying the year ended (and when it was fixed again, from what), what was left, the days carried, what didn't carry, the use-by date with what's unused, lapsed or all used, the rule it was fixed by (flagged where the Policy has changed since) and the Adjustments of that year made since. A row is highlighted while hovered, and its Adjust, an icon shown while the row is hovered or focused, opens the same dialog with the first fix filled in (`carryOverFixesOf`, none for a Worker who wasn't employed on the anchor day). Filters narrow the rows, each with its count (`filter=capped|unused|lapsed|over|fixed-again|adjusted`), and the rows they leave show ten Workers to a page, a Worker's rows never split (`carryOverPageOf`, `page=N`); a filter, or switching view, goes back to the first page. Beneath, the Leave years ending in the next three months, with what's left, what would carry over and what wouldn't, as the Policy stands.

## My time off

`/my-time-off/:year?` (`app/routes/my-time.tsx`) shows the User's own Worker's **Leave year** as small months, with a switch above them, on the left, to the Leave year before or after, a panel beside it from `xl` up with a hint and the key under it (the key under the calendar when narrow). `:year` is the calendar year the Leave year starts in; without it, the one today falls in; anything but a four-digit year is Not found. The Leave year's start comes from the Worker's Effective Policy (`policiesInUse` and `app/lib/effective-policy.ts`), its bounds from `app/lib/leave-year.ts`.

The calendar is `app/components/year-calendar.tsx`'s `YearCalendar` and `CalendarKey`, Time's own, used again on a Worker's page in Team. It draws each day from the Worker's **Working days** (`app/lib/working-days.ts`, pure, ADR 0066): their Country's Working week (`days` of Time's Copy of it, removed or not, else Monday to Friday: `heldWorkingWeek`), less their Country's and Region's Holidays on their Observed dates and the Closures of the **Legal Entity** of their **Pay group** wherever it is, plus its Worked Holidays only when its Country is the Worker's ([ADR 0082](../../docs/adr/0082-a-workers-working-days-take-their-legal-entitys-closures-and-worked-holidays-not-their-accounts.md)), so a **Misassigned** Worker keeps its Closures but not its Worked Holidays, and an **EOR worker**'s are their **Employer of record**'s. A Worker in no Pay group, or one whose Pay group or Legal Entity Time doesn't hold or is Archived, gets none. Their Account's Closures and Worked Holidays never count. A year with no Country-year held goes by the Working week and Closures alone. When their Effective Policy makes their Holidays **Floating** (ADR 0078), every one of them is a Working day, Worked or not, and only the Closures are taken away. `createTimeData`'s `workingCalendarInput` reads it all from the Copies, and whether their Holidays float from the Policies in use (`holidaysFloatBy`). Weekends are faint, a Holiday greyed with a mark, a Closure hatched, a Worked Holiday or Floating Holiday drawn as a Working day, saying which Holiday it is, and today ringed; hovering a day names it and what it is. The months reflow by width, four across down to one.

**Today** is read once a request by `todayOf` (`app/lib/today.server.ts`), the root middleware putting it on `todayContext`: the day in UTC, or on a dev server alone `TIME_TODAY` (`YYYY-MM-DD`), which the e2e run sets (`today` in `e2e/config.ts`) and which is ignored anywhere deployed, production included. Every function that depends on today takes it as an argument; tests give their own (`renderAt`'s `today`).

**`npm run carry-over`** runs the job's run once, by hand: the handler's own `carryOverJob` (`db/carry-over-job.ts`, below), from `db/carry-over-script.ts`, under `sst shell --target Time`, which hands it the `TimeDatabase` and `Bus` links `dev:isolated` has, so it reads and writes the local `time` database as `time_app` and publishes to your personal stage's Bus. It makes the missing Carry-overs ([ADR 0073](../../docs/adr/0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md)) by `makeCarryOvers` (`app/data/carry-overs.server.ts`), sends the reminders due, then drains the outbox, on `TIME_TODAY` when it's set, else the day in UTC, and says what it made, reminded and published (`Published 1 Events, 1 Carry-over expiring.`). It skips its run under `POC_MAINTENANCE`, as the job does under Maintenance, and fails, after the rest, as the job does. Run it by hand to watch a Leave year end in Isolation ([Watching a Leave year end](#watching-a-leave-year-end)): the dev server never runs it.

**`TimeCarryOverJob`** (`db/carry-over-job.ts`, declared in `infra/carry-over.ts`) makes them on deployed stages, at five past midnight UTC every day, by the same `makeCarryOvers`, on the day in UTC, then sends the reminders due, then drains the outbox ([Time's Events](#times-events)). It runs as `time_app` in Time's network, linked to `TimeDatabase` and to the Bus with only `events:PutEvents`, and updates only after Time's migrations. Each Worker's are made in their own transaction: one Worker's failure is logged and the rest carry on, the outbox is drained all the same, and then the run fails, so that it shows; the next day's run makes the missing ones. It skips its runs under Maintenance ([Maintenance](#maintenance)). Under `sst dev` there's none: run `npm run carry-over`. It's separate from `TimeOutboxSweep`, the platform's vendored handler.

**The reminder** ([ADR 0074](../../docs/adr/0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)): a Worker is told once, 28 days before carried days would lapse, how many and by when. After making the missing Carry-overs, the job's `remindCarryOvers` (`app/data/carry-over-reminders.server.ts`) finds every Carry-over within 28 days (`reminderLead`) of its expiry date, not yet expired, with no `reminded_at`, of a Worker in use who hasn't left, of a Type that counts against an Entitlement in their Effective Policy today (one that doesn't adds to nothing), and reminds it only if some of its carried days would lapse, counting all Standing Time off of its Type up to and including the expiry date, Requested included, as use. In one transaction under the Worker's lock it puts `Carry-over expiring` by System in the outbox and sets `reminded_at`, which is no Change. A deficit, nothing carried and days that never expire get none; a run missed, or a Carry-over made late inside the window, is reminded on the next run; one reminded is never reminded again, even fixed again; and one whose days are all in use stays unreminded, so it's reminded if some are freed before its expiry. One Carry-over's failure is logged and the rest carry on, then the run fails. The Inbox tells the Worker alone; nothing else is announced for a Carry-over, and it nudges nobody.

### Balances

Above the calendar, My time off shows the Worker's **Balances** for the Leave year shown (`app/components/balances-strip.tsx`'s `BalancesStrip`, Time's own, used again on a Worker's page in Team): one per Type that counts against an Entitlement in their Effective Policy, with the Leave year's dates, the days left ("N days over" below nothing), one bar split into taken, booked and awaiting a decision, and the same three as numbers. The strip wraps on narrow screens. Each Balance opens to say in sentences how its **Entitlement** is made up: the Allowance a Leave year and, where the Start date or the Leaving date pro-rates it, what it comes to and why, how many Floating Holidays it has, and each [Adjustment](#entitlements-and-adjustments) with its days, reason, who made it and when. On a Worker's page in Team, a Balance with days carried over says under it that only an Administrator can extend an expiry or give back lapsed days, so that an Approver sends the Worker to one; My time off doesn't.

Nothing is stored (ADR 0069): `app/lib/balances.ts` (pure) works it all out on every read from today's Effective Policy, the Worker's Start date and `createTimeOffData`'s `standingDays`, each counted day of Standing Time off with its Type and state. The Entitlement is the Allowance pro-rated by calendar days from the Start date (or the Leave year's start) to the Leaving date (or the year's end), inclusive, rounded up to the nearest half day, and none for a Leave year wholly before the Start date or after the Leaving date, plus, for the Type their Holidays float into, if they're Floating and it counts for them (`floatingOf`), their **Floating Holidays** (ADR 0078): their Country's and Region's Holidays, by Observed date, on a day of their Working week, in the Leave year and between their Start date and Leaving date, exactly, not pro rata, Holidays their Account works included (`floatingHolidaysCount` in `app/lib/floating-holidays.ts`, from the Copies by `readHeldHolidays`, so a Country-year that arrives or changes, or a move of Country, shows at once), plus the Worker's Adjustments of the Type anchored in the Leave year (`createTimeOffData`'s `adjustments`). They count toward what's left, the forecast and the Lapse like the Type's other days, and are carried over like them. A Carry-over stores its year's count (`carry_overs.floating_holidays`, by the Effective Policy of the day it's made; null where its Type's Holidays were Fixed, or it was made before they could float, read as none), and a closed year's Entitlement reads it, as it reads the stored Allowance, so a later Holiday or Policy change never reaches a closed year (ADR 0073). Fixing a Carry-over again re-uses it, counting it again only for a changed Start date or Leaving date, by the setting stored: from the Holidays the Copies hold then, and only where they were stored Floating. So a Holiday that changed since the year closed reaches it then, deliberately, as the new dates are counted against the Holidays as they stand. Taken is days gone (before today, in UTC) of Approved or Recorded Time off, booked its days to come, awaiting a decision Requested days; each day counts in the Leave year it falls in. A Type withdrawn or no longer counting has no Balance, and a changed Allowance, Leave year start, Start date or Leaving date shows at once.

The loader works out the Balances of the Leave years either side too, so the Time off form says what a request leaves of the Type's Balance (`leavesOf`, `leavesText`), per Leave year when it crosses one, and warns, never refuses, when it's more than is left.

## Time off

Leave and Absence are one record, **Time off** (ADR 0070), a Worker's, of a Type, in one of five states (`app/lib/time-off.ts`). On My time off a Worker clicks a first and a last day on the calendar, or "Request time off", and `app/components/time-off-form.tsx`'s `TimeOffForm` opens in a dialog, once the last day is clicked: the dates (with pickers), the Types of their Effective Policy grouped by Family, and Half days (all day, morning or afternoon for one day; from the afternoon and to midday for a range). Before it's sent it says what it counts and what it passes over (weekend days, Holidays and Closures by name), and, by the Type, whether it goes to an Approver ("Request leave") or is recorded straight away ("Report absence"). Days gone default to an Absence Type. The form is Time's own, used again by Team's recording dialog ([Recording, correcting and cancelling](#a-workers-page-in-team)): it posts `intent` `add-time-off` to its page's action.

My time off's action (`app/data/time-off-actions.server.ts`) asks `owner` on the Worker afresh with `HIGHER_CONSISTENCY`: only the Worker acts on My time off. `createTimeOffData`'s `addTimeOff` (`app/data/own-time-off.server.ts`, as the request's User) refuses an Archived Worker, a Type their Effective Policy doesn't offer, a first day further back than the Type's backdating allows (starting today isn't backdating), Time off with no Working days, and Time off that shares a half day with other Standing Time off, naming it. A Type that needs approval starts Requested, one that needs none Recorded. Each write takes the Worker's advisory lock (`lockWorker`, ADR 0067), stores one `time_off_days` row per counted Working day (0.5 or 1, ADR 0066), and adds an `added` Change (Type, state, dates, Half day flags and `days`) and a `Time off added` Event, carrying the Type's name as `typeName`.

Clicking a day Time off holds whole, or Time off in "Declined and cancelled" under the calendar (the Leave year's Declined and Cancelled Time off), opens it in a dialog as `?timeoff=<id>` (`app/components/time-off-detail.tsx`): its Type, state, dates, count and History, each Change worded from the state it changed (`app/lib/time-off-history.ts`: "Approved by …", "Withdrawn by …", "Changed to …", with any reason), and only what the Worker may do to it now (`app/lib/own-time-off.ts`'s `workerMay`): change a Requested request's dates within what they could ask fresh, or withdraw it; cancel Approved Leave that hasn't begun, and otherwise only give back days still to come; change or cancel Recorded Time off as far back as they could have backdated it. Where they may do nothing, it says an Approver can. The loader drops an id the User may not see and redirects one in another Leave year to that year, even when the address gives no year (the Inbox's links give none). Its forms post `change-time-off` and `cancel-time-off` with the `id`; `changeOwnTimeOff` and `cancelOwnTimeOff` check `workerMay` again under the Worker's lock and add an `edited` Change and a `Time off changed` Event whose `before` holds what the Change's does (the old state for a cancellation, the old dates and `days` for a change). A change of dates rewrites the counted days by `correctedDays`: a day still covered with the same halves keeps its row, the rest are counted by the calendar now. Cancelled Time off keeps its rows, frozen, and frees its days.

**Open Absence** is Absence with no last day: the form offers "I don’t know when I’ll be back" for a Type that needs no approval, starting today or earlier (`mayBeOpen`), and posts `open`. `addOpenAbsence` records it at once, under the Worker's lock checking that they have no other Open Absence (the partial unique index `time_off_open_key` backs that up) and that its first half day is free; it may run into Leave booked earlier, which keeps its days (`countOpenAbsence` leaves out the halves other Standing Time off holds), and the opened Absence names that Leave. Its rows are written through today, `time_off.counted_to` holding the day of that last write; the days since are worked out on read by the calendar now (`standingDays`, and the opened Absence's "N days so far"), and `days` is null in its History and Events while it's Open. The calendar draws it to today, behind any Time off with a last day. The Worker ends it from the opened Absence ("End it", posting `end-time-off`) with a last day, perhaps at midday, however far back it began: `endOpenAbsence` keeps the rows written through its last write, counts the days since now, deletes those past the last day, clears `counted_to`, and adds an `edited` Change ("Ended on …") and `Time off changed`. It can't end inside or past Standing Time off, which the exclusion constraint also refuses once it has a last day. Cancelling Open Absence gives it today as its last day, its days written through today first (the check `time_off_open_check` allows no end date only while Recorded). When Leave it ran into is cut or cancelled, the days that Leave gives back up to the Absence's last write are counted into it then (`giveBackToOpen`), and a change of dates checks Open Absence only over the half days it newly covers, so Leave it ran into can be cut. Before any calendar change is applied, the receiver writes it up to today by the calendar as it was ([Recounts](#recounts)). Open Absence counts nothing after the Worker's Leaving date: on read, when written, when ended (it can end no later than today or the Leaving date) and when Leave gives days back to it.

**The Start date and the Leaving date** bound Time off for everyone, the Worker, Approvers and Administrators alike (`outsideEmployment` in `app/lib/time-off.ts`): new Time off with any day before the Start date or after the Leaving date is refused (`beforeStartDate`, `afterLeavingDate`), Open Absence by its first day, and a change or correction only for the days it newly covers. Those days are faint and can't be picked on the calendar, and the form's pickers don't offer them. Time off already standing outside them, from before a date changed, stays and keeps counting, and My time off and the Worker's page in Team say so in words (`outsideNotes`, `app/components/outside-notes.tsx`): "Leaving 31 Mar 2027: 3 days of Approved Annual leave fall after it." A changed Start date or Leaving date recounts no Time off and writes no Event in Time: Entitlements and Balances follow when read. It fixes the Worker's Carry-overs of the closed years it reaches again, in the subscriber's transaction under the Worker's lock, pro-rating each one's stored Allowance afresh and counting stored Floating Holidays again (one whose Worker is no longer employed on its anchor day carries nothing), each change an `edited` Change by System with the cause "Start date changed" or "Leaving date changed" ([My time off](#my-time-off)). Before it applies a newer Worker Event that changes the Leaving date, the receiver writes the Worker's Open Absence up to today, stopping at the old Leaving date (`beforeCalendarChange`); days already written stay.

The calendar draws Standing Time off in its Type's colour (`app/lib/type-colours.ts`: by the Type's place among every Type by id, so it never changes), solid when Approved or Recorded and pale with a dashed edge when Requested, a Half day filling half the cell; the key lists the Types shown.

## Team's list

`/team` lists the Workers whose time the User may manage, read-only, from Time's own Copies ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)), with a Worker's page beside it, split by a line:

- **Who's on it**: `sectionsOf`'s `can_manage_time` list, the Approver's own Worker included, or every Worker for an Administrator, whose list isn't asked. An Approver with one Worker still sees the list.
- **Grouped by Account**, sorted by Account name then Worker name, a small heading per Account, "Unknown account" for one the Copy doesn't hold yet, and the Unallocated Workers last, in a group of their own. A page that continues an Account starts with its heading again.
- **Each row**: the Country flag, the name and "role · Country", linking to `/team/<id>` with Team's own query (`q`, `decide`, `archived`, `page`) and nothing else, "Off today" with a dot in the Type's colour when the Worker's Approved or Recorded Time off counts today, and "N to decide" when they have requests waiting.
- **Only with something to decide (N)**: a tick, `?decide=1`, narrowing the list to Workers with a request to decide. N, and each row's count, are worked out across every Worker the User has, whatever the search or page; the User's own Worker's requests aren't theirs to decide, so they're never counted.
- **Who's off**: with nobody chosen, the page beside the list shows "Upcoming time off": last week, this week, next week and the week after next, Monday to Friday, day by day: each Worker off (" am"/" pm" for a Half day), Requested in italic with a "?", each name opening that Worker, "Everyone’s in" for nobody. Below `md` it folds above the list as a closed disclosure, "Upcoming time off · 4 off" counting the Workers off on any of the days. Both it and "Off today" are worked out across every Worker in use the User manages, not only the page shown (`offAmong` in `app/data/time-off-reads.server.ts`, `app/lib/whos-off.ts`): the days Standing Time off counts, and an Open Absence's Working days to today past the days it has written, except a day the Worker's other Time off holds.
- **Search, pager and Show archived** (`?q=`, `page`, `archived`): a search matches the name, role or Account name, and Show archived shows only the Archived Workers. A list with nobody says "No workers.".
- **Below `md`**, the list shows at `/team` and a Worker's page at `/team/:workerId`, never both.
- **The old addresses**: `/workers` redirects to `/team`, keeping its query, and `/workers/:id` to `/team/:id`, or to My time off when it's the User's own Worker.

## A Worker's page in Team

`/team/:workerId/:year?` (`app/routes/team-worker.tsx`) shows the Worker's header: the name, Archived badge, role, status badge and Account (flag and name, or "Not allocated"), with Country (flag, and Region where there is one), Started and, once they have a Leaving date, Leaving as details, as Worker's header shows them, and a back arrow to `/team` keeping Team's query. Pay group leaves the screen; its Copy stays.

Under it is the Worker's Leave year as My time off shows it, read by the same `workerYearOf` (`app/lib/worker-year.server.ts`): their [Balances](#balances) for the Leave year shown, each opening to how its Entitlement is made up, the Leave year as twelve months (`YearCalendar`, reflowing as My time off's does) with a switch above it, on the left, to the year before or after keeping Team's query, the key, and "Declined and cancelled" beneath. An Approver sees all of the Worker's Time off, Absence Types included. Clicking Time off, or one in the list, opens it with its History (`TimeOffDetail`, with the Approver's actions, not the Worker's) in a dialog, as `?timeoff=<id>`, dropped or redirected to its Leave year as on My time off. On an Approver's own page, it says their requests aren't theirs to decide and their Leave isn't theirs to record, pointing to My time off, and their opened Time off links to it there.

- **Requests to decide**: each of the Worker's Requested requests, of any Leave year, is a card above the calendar (`app/components/request-card.tsx`, read by `app/lib/requests-to-decide.server.ts`): its Type, dates and days; what it leaves of the Balance as it stands, the request counted already, with a warning for a shortfall (`leavesOf` with `awaiting`); and the clash (`app/lib/clash.ts`): among the Workers in use on the Worker's Account, their Standing Time off sharing a counted day, Requested included, worded on the busiest day ("With this, 3 of Acme Robotics’s 7 are off on Wed 26 Aug."), then who, with what and how many days in common, tinted when half the Account or more would be off. A clash never stops a decision. An Unallocated Worker's card has no clash. Approve carries no reason; Decline asks for an optional one. The same buttons show on an opened request in the dialog.
- **Deciding**: the page's action (`approverTimeOffAction`) asks `can_decide_time` on `worker:<id>` afresh with `HIGHER_CONSISTENCY`, so nobody decides their own ([ADR 0071](../../docs/adr/0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)); the loader asks it too, to show the buttons, and an Approver's own card says another Approver decides it. `decideTimeOff` decides only a Requested request, once, whether or not its dates have passed, under the Worker's lock: its counted days stay, and it adds an `edited` Change, with a decline's reason as the Change's `reason`, and a `Time off changed` Event whose `before` holds `requested`, carrying the reason and `typeName`.
- **Recording, correcting and cancelling**: "Record time off", or clicking a first and a last free day on the calendar, opens My time off's form in a dialog for the Worker: Leave is Approved as recorded, Absence Recorded, Open Absence included ("They don’t know when they’ll be back"), unbound by the Type's backdating limit, with a warning where the Worker couldn't have entered it themself and where it's more than the Balance has left. It isn't offered on the User's own page or an Archived Worker's, and the data refuses new Time off for an Archived Worker anyway. Opened Time off offers what an Approver may do to it (`app/lib/approver-time-off.ts`): correct the dates of any Standing Time off, days gone included, its state staying, or move an Open Absence's first day, keeping it open; cancel anything Approved or Recorded, at any time, with an optional reason for the Worker (a Requested request is declined instead); and end Open Absence, whose lines naming the Leave it runs into open that Leave, to cut or cancel it first. A correction keeps the counted days still covered, counts days newly covered by the calendar now, and drops the rest; an Archived Worker's Time off may be cut, never newly cover a day. Recording Absence that needs no approval and ending Open Absence are managing the Worker's time (`can_manage_time`); everything else is deciding it (`can_decide_time`), so never on one's own, each asked afresh. Each write is a Change by the Approver and a Time off Event, a cancellation's `before` holding the old state, a correction's the old dates.
- **Links**, each a vendored `ShellLink` through the Shell, from one BatchCheck per page (`app/lib/worker-links.server.ts`), accepting FGA's lag, since the target App's own gate answers a stale one. The Account links to Account with `can_view` on `account:<id>`. Open in Worker links to the Worker in Worker with no Check ([ADR 0013](../../docs/adr/0013-how-an-app-links-to-another-apps-location.md)). Without permission, the name shows as text. In Isolation, with no Shell, every link is disabled.
- **States**: Not found for a Worker whose time the User may not manage (`can_manage_time` on `worker:<id>`) or that the Copy doesn't hold. An Archived Worker's page opens, with their existing Time off. When FGA doesn't answer, the page falls to the error boundary.

Loaders read only through `createTimeData(db)` (`app/data/workers.server.ts`), which the root's middleware puts on the router context, and which never writes.

## Shell mode

Time framed by the Shell at `http://platform.poc.localhost:5173/time`, with each on your personal stage. Both default to the same stage name, so they find each other with no configuration.

1. In the platform's checkout, `npm run dev`, as usual. Its first run on a stage publishes the values Time rebuilds its links from, and it sets the local OpenFGA up and writes `.fga-keys.json`. Who may use Time is then whoever may use Worker in FGA's `dev` store.
2. In **its own terminal** (a new window or tab, not a pane of the platform's `sst dev` multiplexer), from `external/time/`:

   ```sh
   npm run dev
   ```

   It runs `sst dev`, which deploys Time's Auth0 client and links, then runs `react-router dev` at `http://time.poc.localhost:5183`, on a strict port.

Sign-in, sign-out, the theme, navigation and Impersonation then work as for Entities. Time's own URL, opened directly, puts you back in the Shell through its Bridge.

## Isolation

```sh
npm run dev:isolated
```

It runs Time alone, without the Shell and with no platform process running ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)): `sst shell --target Time` hands it its links, then `react-router dev` runs with `POC_ISOLATED=1`. It draws the navigation and header itself, its sidebar showing the Apps FGA says the User sees, and signs itself in and out. It uses the same port as `npm run dev`, so it can't run alongside it.

`sst shell` hands out the links your stage had when `npm run dev` last deployed it, so on a new stage, or whenever a change adds a link, run `npm run dev` until it's up, then stop it, before `npm run dev:isolated`. Otherwise it fails on its first request with `"TimeFga" is not linked in your sst.config.ts`, naming whichever link is missing.

What Isolation shows, needing nothing beyond the platform's `npm run dev` having run since its FGA model last changed:

- **Every section, filtered for real**: Time asks the platform's local `dev` FGA store, the one `npm run dev` in the platform's checkout sets up and seeds ([FGA](#fga)), so who has which section, and whom Team lists, is FGA's answer, as on a stage.
- **Who you see as**: an Administrator has Team and Policies, and sees every Worker. Impersonating a seeded Account Owner shows only that Account's Workers in Team, and Impersonating a seeded Worker shows only My time off. Only the emails in `.env`'s `POC_IMPERSONATE` can be Impersonated.
- **Time's own records**: the seed's Types, Policies, Adjustments and Time off ([The database](#the-database)), and every write to them, with its History.
- **Nudges from your own writes**: they announce on your personal stage's Bus, whose deployed forwarder nudges Time's topic ([Nudges](#nudges)).

What Isolation **can't** show is anything arriving from another App, since an Isolated App receives no Events:

- **The Copies are only the seed's.** A Worker added or renamed in Worker, a Leaving date set there, a Legal Entity's Closures, a Working week changed in Entities or a Holiday in Holidays doesn't show, and nothing is [Recounted](#recounts). The receivers are tested with hand-made Events instead (`app/data/receive-*.test.ts`).
- **No Notification.** The Inbox hears Time's Events only on a stage, so the Inbox's tests and [`qa`](#checking-qa-by-hand) cover them.
- **No framing.** The header's links into other Apps are disabled, with no Shell to follow them through: a Worker's Account and Open in Worker show as text.

### Watching a Leave year end

The seed makes a Carry-over of every shape on the day it runs ([The database](#the-database)), all guaranteed on Monday 15 June 2026, the e2e's today, which leaves Aoife Byrne's for the job: her Leave year, Acme Construction in Ireland's, from 15 June, ended the day before. To watch it end:

```sh
TIME_TODAY=2026-06-15 npm run db:reset       # reseeds as of that day
TIME_TODAY=2026-06-15 npm run dev:isolated   # Time's today is that day too
```

Signed in as an Administrator, Aoife Byrne's page in Team has Annual leave as one row, 20 days left of 25, and no row of hers in the Entitlements tab's Carry-overs view. Then, in another terminal:

```sh
TIME_TODAY=2026-06-15 npm run carry-over
```

It makes hers (7 days left, capped at 5, for 3 months) and sends the one reminder due, Sanne Visser's, whose carried days lapse after 30 June with 1.5 unused, to your personal stage's Bus. Reload: her Balance is 25 days left of 30, a Carried over row "all in use, 0 of 5 left" (her Requested 6 to 10 July uses them) above This year's 25 of 25, and the Carry-overs view has her row, to use by 14 Sept. Run it again and it makes and sends nothing. `npm run db:reset` puts it back.

### Recounts

A day of Time off counts by the Working days as they stood while it was still to come (ADR 0066). When what a Worker's Working days rest on changes, the receiver that applies the Copy (`app/data/recount.server.ts`, called from [`receive`](#hearing-events)) does three things in the Copy's own transaction, only when the Event's `version` is newer than the Copy's, so a repeated or older Event changes nothing:

1. **Writes Open Absence up to today** (`beforeCalendarChange`), under each Worker's lock, taken in id order: the days since its last write get rows by the calendar as it was, and `counted_to` becomes today. No Change, no Event.
2. **Applies the Copy.**
3. **Recounts** (`recount`) each Standing Time off of those Workers with days after today: rows up to today stay, those after are counted again by the calendar now. One whose total changes gets its `version` bumped, an `edited` Change by System with the cause as its `reason` ("Recounted to 4 days by System", with the cause, in its History) and `Time off changed` with that `reason` and `before: { days }`. One whose total doesn't (a day moved, or nothing changed) gets neither. The state stays, with no re-approval, and Time off left counting 0 stays.

The causes, from `systemCauses`, a fixed list in code:

| Event                                                                                            | Whose Time off                                                | Cause                                                  |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ------------------------------------------------------ |
| A Country-year snapshot, `changed` or `announced`, for a year held or not                        | the Country's Workers, touching the year                      | `Holiday changed`                                      |
| A Legal Entity Event changing the dates of its Closures or Worked Holidays, `announced` included | the Workers in its Pay groups                                 | `Closure changed`, `Worked Holiday changed`            |
| An Account Event Archiving or restoring it, `announced` included                                 | only the Account's Workers whose Holidays its Policy switches | `Account archived`, `Account restored`                 |
| A Worker Event changing their Country, Region or Account, `announced` included                   | theirs                                                        | `Country changed`, `Region changed`, `Account changed` |
| A Working week Event changing its Country's days, `announced` included                           | the Country's Workers                                         | `Working week changed`                                 |
| A Policy edit switching Holidays between Fixed and Floating                                      | the Workers whose Holidays it switches                        | `Holidays switched`                                    |

**A Legal Entity's dates** ([ADR 0082](../../docs/adr/0082-a-workers-working-days-take-their-legal-entitys-closures-and-worked-holidays-not-their-accounts.md)): `receive-entities.server.ts` compares the dates in its Copy with the Event's, never the Event's `before`, which `announced` lacks: `Closure changed` when its Closures' dates differ, else `Worked Holiday changed`. A Closure renamed, or a change while the Legal Entity stays Archived, Recounts nobody. A Worker's move to another Pay group, a Pay group or Legal Entity Archived or restored, and a Legal Entity's Country changing aren't Recounted yet. Nobody is told of a change to a Legal Entity's dates: Workers see it in their calendar.

**An Account's dates count for nothing**: a change to its Closures or Worked Holidays Recounts nobody, nor does Archiving or restoring it, unless its own Policy switches some of its Workers' Holidays between Fixed and Floating, since its Policy plays no part while it's Archived: only those are Recounted.

**A Policy's Holidays** ([ADR 0078](../../docs/adr/0078-a-policy-makes-a-workers-holidays-fixed-or-floating-and-floating-ones-join-one-types-entitlement.md)): a Policy edit does the same three things in its own transaction for the Workers whose Holidays it switches (`setHolidays`). Changing only the Type they float into Recounts nobody, deliberately: no day stops or starts being a Working day, and the Entitlements follow when read. A Worker's move of Country or Account between a Fixed and a Floating Policy is a move like any other, Recounted by the Worker receiver.

**Archiving a Worker**: a newer Worker Event that Archives them cancels their Requested Time off in the same transaction (`cancelRequested`), by System with the cause `Worker archived`, keeping its rows, frozen, each with its Change and `Time off changed` (`before: { state: "requested" }`). Approved and Recorded Time off stays, and restoring brings nothing back. Time off is refused for an Archived Worker, by anyone, by `addTimeOff` and `addOpenAbsence`.

## Hearing Events

Time keeps its Copies of Workers, Accounts, Legal Entities, Pay groups, Working weeks and Country-years up to date from the platform's Bus, by a rule in its own SST app ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)), as Entities does. It announces only its own records ([Time's Events](#times-events)), and a change to a Copy nudges nobody unless it makes a Time off Event ([Nudges](#nudges)): its pages refetch on navigation, and, throttled, when the tab becomes visible again, so a sign-out in another tab is noticed.

- **`TimeSubscriber`** (`infra/subscriber.ts`): the rule hears `poc.worker`, `poc.account`, `poc.entities` and `poc.holidays` and puts each Event on `TimeEvents`, a queue kept 14 days, which feeds the Lambda (`db/subscriber.ts`) through `TimeEventSourceMapping`, at most two at once, as `time_app`. An Event that fails 5 times, or that EventBridge can't put on the queue, goes to `TimeFailedEvents`, kept 14 days for inspection. It doesn't hear `poc.settings`: an Email change arrives as `Worker changed` and `Account changed`.
- **Maintenance** ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)) pauses it: `npm run maintenance` disables its mapping, found by its tags, and Events wait on `TimeEvents`. A batch that reaches it all the same is handed back, 15 minutes off ([Maintenance](#maintenance)).
- **`receive`** (`app/data/receive.server.ts`) routes each Event by its `source`: Worker's to `worker_copies` (`receive-worker.server.ts`), Account's to `account_copies` (`receive-account.server.ts`), Entities' Legal Entity, Pay group and Working week Events to `legal_entity_copies`, `pay_group_copies` and `working_week_copies` (`receive-entities.server.ts`, `working-weeks.server.ts`), and Holidays' Country-year snapshots to `holiday_country_years` (`receive-holidays.server.ts`). Record Events and the `… announced` ones apply alike, with `@poc/events`' `applyToCopy`: a higher `version` wins, so an older version or a repeat changes nothing, Archived rows stay, and nothing is deleted. A snapshot (`Holidays changed` or `Holidays announced`) replaces its Country-year whole, by version, with `applyCountryYear`, and no Country-year is ever pruned ([ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)). So a Legal Entity or Pay group renamed or Archived in Entities shows on a Worker's page after navigating. Worker's, Account's, Legal Entity, Holidays' and Working week Events that change what a Worker's Working days rest on Recount their Time off, and Archiving a Worker cancels their Requested Time off, in the Copy's transaction ([Recounts](#recounts)); once each Event is applied, the handler drains the outbox those leave `Time off changed` in. It ignores everything else: Notes Events and `Sync finished` never reach it, and other sources it drops.
- **Clearing the cache**, in the same transaction as the Copy, and only when the Copy changed, so who may see whom follows by the User's next request ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)). Worker drains its tuples before it publishes, so FGA already has the change.
  - On a Worker Event, the Worker's email before and after, and the Owners and Account members of their Account before and after, read from Time's Copy of Accounts.
  - On an Account Event, the Owner and members before (from the Copy, and the Event's `before`) and after.
  - `… announced` Events clear nothing: they change no record, only fill a Copy.
  - Entities' and Holidays' Events clear nothing: who may see a Worker hangs on none of them.

Under `sst dev` the handler runs on your laptop, hearing your personal stage's Bus, against the local container.

## Time's Events

Time announces its own records on the platform's Bus as `poc.time`, in `@poc/events`' shapes, so other Apps can keep Copies of them and the Inbox can tell Users of them ([`@poc/events`' README](../../packages/events/README.md#time-events)). Since a lost Event would leave a Copy stale for good, it announces through an outbox, as Entities does ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)), with the outbox, drain and sweep from the vendored `@poc/events/server`.

- **What it announces**: every Type add, rename, Archive and restore, as `Type added`, `changed`, `archived` or `restored`, each carrying the whole Type (id, name, Family, Archived, `version`, `updatedAt` and `updatedBy`), its Author, and, for a change, the changed fields' `before`, as its Change holds them; and `Type announced`, by `npm run announce` ([Refilling Copies of Types](#refilling-copies-of-types)). `@poc/events` also defines `Time off added`, `Time off changed` and `Time off announced`, each `{ id, by, timeOff, before?, reason? }` with the whole Time off and its counted `days`, announced by each write of Time off ([Time off](#time-off)), with the Type's name at the write as `typeName`. `npm run announce` announces Types only, not Time off. `Carry-over expiring` (`{ id, by, carryOverId, workerId, typeId, typeName, unusedDays, lastDay }`, by System) is `TimeCarryOverJob`'s reminder ([My time off](#my-time-off)), the only Event about a Carry-over. **Policies, Adjustments and Carry-overs themselves are never announced.**
- **Each write** (`announcingType` in `app/data/policies.server.ts`) adds its Change and its Event to the `outbox` in the transaction that writes the row, so a refused write, a name clash included, announces nothing, and one that changes nothing (the same name, Archiving an Archived one, restoring a live one) records and announces nothing. Once it commits, the request drains the outbox to `publisher` (`app/lib/publisher.server.ts`, `eventBridgePublisher` on the linked `Bus`), waiting about 2 s at most and never failing the write: what it couldn't publish stays in the outbox.
- **`TimeOutboxSweep`** (`db/sweep.ts`, declared in `infra/database.ts` as the platform's `declareOutboxSweep`) drains what's left, as `time_app`, daily while the cluster's `minCapacity` is `0 ACU` and every minute once it's raised. A run that can't publish fails, and its Events wait for the next. It skips its runs under Maintenance ([Maintenance](#maintenance)).
- **`TimeMigrator`** drains the outbox once it's migrated and seeded, logging a failure and leaving the Events to the sweep.
- **The `Bus` link**, `platformBus()`'s, grants only `events:PutEvents` on the platform's Bus, and only these five have it: the site, the migrator, the sweep, `TimeCarryOverJob`, which drains the outbox after each run, and `TimeSubscriber`, which drains what its [Recounts](#recounts) leave in the outbox after each Event. Delivery is at least once, so a receiver applies a repeat or a late, older `version` as nothing.
- **`time_app`** may delete from the outbox, so a drain can remove what it published: the role step grants it once the table exists.

In Isolation (`dev:isolated`, under `sst shell`), the writes publish to your personal stage's Bus. The e2e suite links a `Bus` at its stub, which accepts every Event and forwards Time off Events as Nudges, as the platform's forwarder does, and keeps nothing ([e2e](#e2e)).

## Nudges

My time off and Team update while open, so an Approver sees a request arrive and a Worker sees theirs decided without reloading ([ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)). Time only subscribes, through the vendored `@poc/nudge` ([its README](../../packages/nudge/README.md)): the platform's `NudgeForwarder` hears `poc.time` and publishes each `Time off added` and `Time off changed` as a Nudge `{ kind: "worker", id }` on Time's topic, `poc/<stage>/time`, naming the Worker the Event's `timeOff` names. Type Events, `Time off announced` and changes to Time's Copies nudge nobody, unless they make a Time off Event.

- **The token route**, `/nudges/token` (`app/routes/nudge-token.ts`, `nudgeTokenLoader("time")`), hands a page with a live Session a token to subscribe. It reads `Realtime`, `Nudges` and `NudgesSecret`, which `platformLinks({ nudges: true })` rebuilds from what the platform publishes to SSM, granting nothing: Time never holds `iot:Publish`. Without them it answers 404, and the page carries on without Nudges.
- **Who listens**: My time off, `useNudges({ kinds: ["worker"], id })` for the User's own Worker; Team's list, `useNudges({ kinds: ["worker"] })`, since any Worker's Time off may move how many there are to decide and who's off, revalidating the Worker's page beside it too; and a Worker's page in Team, for that Worker. Policies and Entitlements don't listen.
- **A Nudge follows the Event**, a second or two after the write, and nothing replays a lost one: the page is stale until the next Nudge, reconnect or navigation. The platform's forwarder must be deployed with `poc.time` in its rule first.
- **In Isolation**, the writes announce on your personal stage's Bus, whose forwarder nudges Time's topic, so the pages hear Nudges from your own writes. The e2e suite stands in for the Bus, the forwarder and IoT with its stub and a local MQTT broker, so its pages hear Nudges too ([e2e](#e2e)).

## Refilling Copies of Types

A Copy fills only from the Events announced after its subscriber exists, so an App that starts keeping a Copy of Types where some already exist, or a Copy left stale by an Event in a failure queue, needs them all announced again ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)). `npm run announce` does that: `announceTime` (`app/data/announce.server.ts`, run by `db/announce-script.ts`) reads every Type as `time_app`, Archived ones included, and puts one `Type announced` for each on the stage's Bus, whole as its Events carry it, at its current `version`, by System, 10 at a time. It writes nothing: no `version`, Change or outbox row. Run it when an App starts keeping a Copy of Types.

- **It's safe to run again.** A Copy already holding a `version` keeps it. If PutEvents refuses some, it carries on, then says how many it couldn't announce and exits non-zero: run it again.
- **Its credentials**: `sst shell` hands it Time's `TimeDatabase` and `Bus` links, the stage's as Time's last deploy or `npm run dev` there left them, and runs it with your own AWS credentials, the ones you deploy with, not the site's: the `Bus` link's `events:PutEvents` is granted only to the site, the migrator and the sweep. It needs no IAM principal or AWS resource of its own.

It runs under `sst shell`, from `external/time/`:

1. **Locally**, on your own stage, once the platform's `npm run dev` and Time's have run there:

   ```sh
   npx sst shell -- npm run announce
   ```

2. **On `qa` and production**, through Session Manager, since the cluster is private ([On deployed stages](#on-deployed-stages)): read Time's connection with `npx sst shell --stage <stage> -- printenv SST_RESOURCE_TimeDatabase` (its `host`), forward a local port to that host through the platform's NAT instance, as [docs/development.md](../../docs/development.md) shows, and announce through it, `PGHOST` and `PGPORT` pointing at the forward (TLS isn't verified, as the certificate names the cluster's host):

   ```sh
   npx sst shell --stage <stage> -- env PGHOST=localhost PGPORT=15432 npm run announce
   ```

It ends by saying how many Types it announced, and on which Bus.

## Per stage

Every step is by hand: nothing deploys or announces for you, and each announce is safe to run again. Each App deploys from its own checkout, the platform with `npm run deploy:qa` at the repo root on `qa`, and Entities and Time with theirs from `external/entities/` and `external/time/` (`npm run dev` on a personal stage).

### Before the first deploy

On `qa` and production, the hand-made clients first, since the deploys read their secrets:

1. **Time's own**: `poc-time-deploy` in the stage's Auth0 tenant ([The deploy client](#the-deploy-client)) and the `time` client in the stage's Auth0 FGA store ([FGA](#fga)), their five secrets set for the stage ([`qa`](#qa)).
2. **The Inbox's**, for its Notifications of Time off: the `inbox` client in the stage's Auth0 FGA store (Settings → Authorized Clients), with only the "Read and query" permission, for `InboxSubscriber`'s ListUsers ([ADR 0072](../../docs/adr/0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)). Put its id and secret in the platform's `.env.<stage>` as `FGA_INBOX_CLIENT_ID` and `FGA_INBOX_CLIENT_SECRET`, and set them from the repo root with `npm run secrets:set -- --stage <stage>`, which sets them as `FgaInboxClientId` and `FgaInboxClientSecret` ([docs/development.md](../../docs/development.md), "A stage's FGA" and "Secrets"). The platform's deploy links them to `InboxSubscriber` as `InboxFga`, so set them before it.

Personal stages need none of these: they use the dev tenant's fallback secrets and the local OpenFGA.

### The deploy order

1. **The platform**, from a commit with all of Time's platform side. It brings the FGA model's `account_approver`, `can_manage_time` and `can_decide_time` on `worker` ([ADR 0071](../../docs/adr/0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)), which its deploy writes to the store; Worker's Leaving date and its Event field; `NudgeForwarder`'s rule widened to `poc.time`, and the server-side Nudge links published to SSM under `/poc/<stage>/platform/realtime/…`, `…/nudges/…` and `…/nudges-secret/…` for Time's `platformLinks({ nudges: true })` ([Nudges](#nudges)); and the Inbox hearing `poc.time`, with its `InboxFga` link, the `time-off` workflow, which the deploy sets up in Novu, and Time's folder. It also publishes everything else Time rebuilds its links from, under `/poc/<stage>/platform/…`, so Time's deploy fails before it.
2. **Entities**, from a commit with its Working week Events and their announce, and whose Legal Entity Events carry its Closures and Worked Holidays (#784).
3. **Time**. Its migrator migrates and, off production, [seeds](#the-database) its own records, once, only while it holds no Type; its deploy makes or updates its rule on the platform's Bus, hearing `poc.worker`, `poc.account`, `poc.entities` and `poc.holidays`.
4. **Then the announces**, each from its own App, so Time's Copies hold what existed before its rule heard it:
   - **Entities' `npm run announce`** (`external/entities`), after Time's deploy, which is what makes Time keep Working weeks: a Time from before v2 drops `Working week announced`. Entities' seeded Working weeks are never announced by a write, so until this runs every Country counts Monday to Friday; once Time hears a Country's, the Time off still to come of its Workers is [Recounted](#recounts).
   - **Entities' `npm run announce`** again, after the first deploy of a Time that counts a Legal Entity's dates ([ADR 0082](../../docs/adr/0082-a-workers-working-days-take-their-legal-entitys-closures-and-worked-holidays-not-their-accounts.md)): until then a Closure or Worked Holiday bumped its Legal Entity's `version` without announcing it, so Time's Copy of a Legal Entity with dates is a version behind; the announce fills it and Recounts its Workers. A Legal Entity announced since its last day write is held at its latest `version` without them, which the announce won't apply again: enter its dates again, or, on `qa`, reset Time's database to its seed.
   - On a new stage, also Worker's (`packages/worker`), Account's (`packages/account`) and Holidays' (`external/holidays`), in any order. On a stage where Time already ran, its Copies hold them, and Worker's Leaving dates arrive as they're set.

Time's own `npm run announce`, of its Types ([Refilling Copies of Types](#refilling-copies-of-types)), is needed only by an App that keeps a Copy of them.

**Removing a stage** goes the other way: remove Time's stage (`npx sst remove --stage <stage>` here) before the platform's, since its rule sits on the platform's Bus and its cluster in the platform's subnets.

## `qa`

On `qa`, Time runs at `https://time.poc.qa.testglobal.net`, framed by the Shell at `https://platform.poc.qa.testglobal.net/time`. Its site declares that hostname on the `qa` zone (`poc.qa.testglobal.net`), with its own certificate, DNS record and CloudFront distribution, which SST creates and removes with Time's stage. On `qa` its Auth0 client has no logout URL, since only the Shell signs out there, and has `initiateLoginUri`. It links no Impersonation records: Impersonation is dev-only, so the checks below sign in as each User.

1. **The secrets**: create `poc-time-deploy` on the `qa` tenant, with the scopes [above](#the-deploy-client), and the `time` FGA client on `qa`'s store ([FGA](#fga)), then set their five secrets for `qa` alone, by hand or from `.env.qa` with `npm run secrets:set -- --stage qa`:

   ```sh
   npx sst secret set Auth0Domain <qa tenant>.auth0.com --stage qa
   npx sst secret set Auth0ClientId <client id> --stage qa
   npx sst secret set Auth0ClientSecret <client secret> --stage qa
   npx sst secret set FgaTimeClientId <client id> --stage qa
   npx sst secret set FgaTimeClientSecret <client secret> --stage qa
   ```

   And the Inbox's `inbox` FGA client, in the platform's checkout ([Before the first deploy](#before-the-first-deploy)).

2. **Deploy in the [order above](#the-deploy-order)**: the platform (`npm run deploy:qa` at the repo root), Entities (`npm run deploy:qa` in `external/entities`), Time (`npm run deploy:qa` here), then Entities' `npm run announce` through Session Manager, as its README shows.

### Checking `qa` by hand

The e2e suite runs Time alone ([e2e](#e2e)), and Isolation can't show anything arriving from another App ([Isolation](#isolation)), so after a deploy that changes how Time fits with the platform, and after Time v2's first, check on `qa`, signed in as each User, with a Worker, an Approver of their Account (an Account Owner or Workforce manager) and an Administrator to hand:

**Framing in the Shell**

- [ ] Time shows in the Shell's sidebar for the Worker, the Approver and the Administrator, and opens framed at `/time`; Time's own URL, opened directly, goes back into the Shell.
- [ ] The Worker has only My time off, with no strip; the Approver has Team (and My time off if they're a Worker too), listing only their Account's Workers; the Administrator has Team and Policies, Team listing every Worker.
- [ ] A Payroll manager who isn't also a Worker, Account Owner or Workforce manager doesn't see Time in the navigation, and `/time` says Not permitted.
- [ ] On a Worker's page in Team, the Account and Open in Worker go through the Shell to Account's and Worker's pages.
- [ ] Signing out of the Shell signs out of Time; the theme follows the Shell's.

**Copies, from the announces**

- [ ] Renaming a Worker in Worker shows the new name in Team after navigating, and a new Worker appears in Team for its Account's Approver.

**A Leaving date reaching Time**

- [ ] Set a Leaving date this Leave year on a Worker with Annual leave booked after it, in Worker. After navigating, their page in Team and their My time off show the days after it faint and unpickable, the Balance's Entitlement pro-rated and saying why, and "Leaving …: N days of Approved Annual leave fall after it."
- [ ] Clear it in Worker: the Entitlement is whole again.

**A Working week reaching Time**

- [ ] After Entities' announce, a Worker in a Country with one of Entities' seeded Working weeks (Sunday to Thursday in Saudi Arabia, say) shows that week on their calendar, not Monday to Friday.
- [ ] Change a Country's Working week in Entities' Settings, for a Country with a Worker who has Time off to come: after navigating, their calendar follows it, and Time off whose total changed says "Recounted to N days by System" in its History, with the cause "Working week changed". Change it back.

**A Legal Entity's dates reaching Time**

- [ ] After Entities' announce, Acme Construction Ireland Ltd's Closure on 15 January 2027 shows hatched on its Workers' calendars, on My time off and on their pages in Team, and isn't counted in a request over it.
- [ ] Add a Worked Holiday on a Legal Entity in Entities, on one of its Country's Holidays, for a Worker in its Pay group with Time off over it: after navigating, the day shows as a Working day ("… is a Worked Holiday"), and the Time off says "Recounted to N days by System" in its History, with the cause "Worked Holiday changed". A Closure added or removed does the same with "Closure changed". Nobody gets a Notification. Take them off again.
- [ ] A Closure on the Worker's Account, in Entities, changes nothing on their calendar.

**A Notification reaching the Inbox**

- [ ] The Worker asks for Annual leave on My time off: each Approver of their Account, not the Worker, gets "<Worker> asks for Annual leave, <dates> (<days>)" in the Inbox, and its link opens the request on the Worker's page in Team. For a Worker whose Account has no Approver (or an Unallocated one), every Administrator gets it instead.
- [ ] The Approver declines it with a reason, or approves it: the Worker gets "<Approver> declined your Annual leave, <dates>" with the reason, and its link opens it on My time off. The Worker withdrawing their own request tells nobody.
- [ ] The Inbox has a Time folder with one preference row, its email off until the User chooses it.
- [ ] Once a real Carry-over on `qa` is inside its window (28 days before its carried days lapse, some still unused), the morning after `TimeCarryOverJob`'s run its Worker, alone, gets "Your <Type> carried over": "<N> days of <Type> carried over lapse after <date>." in the Inbox, by their Time preference, and its link opens My time off; their Approvers get nothing, and the next morning's run sends no second one. Tickable only then: a stage's seeded Carry-overs date from its deploy.

**Nudges**

- [ ] With the Approver's Team open in one browser and the Worker's My time off in another, the Worker's request shows on Team as "1 to decide" within a few seconds, with no reload, and the Approver's decision shows on My time off the same way.

## The database

Time owns a Postgres database, as each App does ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md), [ADR 0026](../../docs/adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)), reached through Kysely and `pg` with the vendored `@poc/db`, laid out as the platform's per-App pattern ([`@poc/db`'s README](../../packages/db/README.md#the-per-app-pattern)): `db/` holds its migrations (`migrations/index.ts` lists them), its seed, its generated `types.ts`, `local.ts`, `scripts.ts` and `migrator.ts`. It holds Copies, which Time never writes but to apply what it hears and to seed, and its own Types, Policies and Time off with their History, and an outbox, but no tuple outbox:

- **The Copies**: `worker_copies` (with each Worker's `leaving_date`, none until one is set), `account_copies`, `legal_entity_copies` (with its `closures`, `{ date, name }`, and `worked_holidays`, dates, none until an Event carries them) and `pay_group_copies`, each holding what Time hears of the record with its `archived` and `version`, `working_week_copies`, a Country's Working week (`days`, ISO weekdays) with its `removed` and `version`, indexed but not unique by Country (the local seed's may sit beside Entities'), and `holiday_country_years`, exactly Entities' Copy of Holidays, one row per Country-year, which no page shows. Their columns are in the migrations and `db/types.ts`.
- **`list_cache`**: each User's cached ListObjects answer ([Team's list](#teams-list)).
- **`types`**, **`policies`** and **`policy_types`** ([Types and Policies](#types-and-policies)): a Type's name (unique ignoring case), Family and `archived`; a Policy at one of three layers, told apart by which of `country` and `account_id` are null, with partial unique indexes (one Default, one per Country, one per Account in a Country), its Leave year's month and day set together, null meaning "from the layer above" but never for the Default, its `holidays` (`fixed`, `floating` or null for "from the layer above") with `holidays_type_id`, the Type Floating ones join, named by Floating alone (`policies_holidays_type_check`), and `removed`; and one row per Policy and Type, `withdrawn` or a whole set of settings, kept whole by checks, its carry-over rule among them (`carry_over_cap`, null when nothing carries; `carry_over_expiry_months`, null for good; `carry_over_deficit`), allowed only on a Type that counts, an expiry only with a cap. A row written without the rule, by the server a deploy behind, reads as carrying nothing and writing a deficit off. A migration seeds the Default Policy, its Leave year starting on 1 January, by System, with its `added` Change, production included.
- **`time_off`** and **`time_off_days`** ([Time off](#time-off)): Time off's Type, state, first and last day (null for no end date, only when Recorded) and Half day flags, kept by checks, with a generated `slots` range of half days and an exclusion constraint (`time_off_no_overlap`, needing `btree_gist`) over Standing rows with an end date, and a partial unique index allowing one Open Absence per Worker; and one row per counted Working day. The migration creates `btree_gist` and the constraint only where the extension is available, as `npm run db:types`' in-memory PGlite has none.
- **`adjustments`** ([Entitlements and Adjustments](#entitlements-and-adjustments)): a Worker's Adjustment of a Type, signed days in halves and never 0 (`numeric(4, 1)`, by check), a non-blank reason, the first day of the Leave year it was made for (`leave_year_start`), and who made it and when. A trigger refuses every update, delete and truncate, the owner's too.
- **`history`**: every Change to them, from the vendored `@poc/history` with its `reason`, record kinds `type`, `policy` and `time-off`.
- **`outbox`**: each write's Events until they're published ([Time's Events](#times-events)).

The Copies have no foreign keys between them and keep Archived rows: nothing is ever deleted, so Events may arrive in any order. Time connects as `time_app`, which reads, inserts and updates, but never deletes or creates a table, but for deleting a Policy's say on a Type from `policy_types` and counted days from `time_off_days`, granted in their migrations, and what a drain published from `outbox`, and never updates `history` (`db/roles.test.ts`).

Its seed (`db/seed.ts`) writes Time's hand-kept Copies of the platform's 8 seeded Accounts (`db/seeded-accounts.ts`, with their Owners, Regions and Acme's two members, and no Closures or Worked Holidays, as Account seeds none) all 54 seeded Workers (`db/seeded-workers.ts`, 45 on those Accounts and 9 on none, none with a Pay group), through `@poc/events`' `seedCopy`, at version 1, and Entities' 33 seeded Country-years (`db/seeded-holiday-country-years.ts`, 11 Countries from 2026 to 2028) through `applyCountryYear`, at version 0, so any real snapshot replaces them. Locally (`db:seed`, `db:reset`, the test harness and Isolation), `localSeed` also writes Worker's 12 seeded Legal Entities and 15 Pay groups (`db/seeded-entities.ts`) at version 1, and Entities' 13 seeded Working weeks (`db/seeded-working-weeks.ts`, under Time's own ids, since Entities' are random) at version 0, so any of Entities' outranks them, since no Entities runs beside Time to announce them. The migrator's seed on a deployed stage leaves them out: Entities' `npm run announce` fills them from what Entities holds, which may hold a seeded Pay group's name under another id. A reseed adds what's missing and never rolls back what Events moved on. Each list names its source in its header (Account's `packages/account/db/seeded-accounts.ts`, Worker's `packages/worker/db/seed.ts` and `packages/worker/db/seeded-entities.ts`, Entities' `external/entities/db/seeded-holiday-country-years.ts` and `external/entities/db/migrations/2026121016_seed_working_weeks.ts`): Time never imports the platform's seed, so change one list, change the other. Drift is harmless, since an Event at a higher version overwrites a Copy.

Then, off production only, it seeds Time's own records (`db/seed-records.ts`), through Time's own data functions, so each has its History and counted days, but leaves nothing in the outbox and sends nothing: the Types (Annual leave, Sickness, Parental leave, Time off in lieu, and Study leave, Archived); the Default Policy's Types and the Policies for the United Kingdom, the Netherlands, Japan (its Leave year from 1 April), Guatemala (withdrawing Time off in lieu), Acme Construction in the Netherlands and Acme Construction in Ireland (its Leave year from 15 June), with carry-over rules; a few Adjustments; last Leave year's Time off and the Carry-overs it leaves (below); and Time off among Acme's and Brightside's Workers, sanne and Hannah Price (Unallocated) in every state, a Half day, an Open Sickness, a span over the Leave year's end and a Worker over their Balance. It writes them only when Time holds no Type at all, so a second deploy, or a run after an Administrator has begun, adds and resets nothing; and it dates them from the day it runs (`todayOf`), or, for the e2e run, its fixed today (`localSeedOn`). Workers act for themselves, their Account's Owner (Priya Shah, Tom Hughes) decides, and System stands for an Administrator, as no seeded User is one; their Author ids are made up (`seed|<email>`). Time off a stage's Copies refuse, a Worker since Archived say, is left out with a warning, never failing the deploy. The test harness seeds the Copies alone (`localCopies`).

**Its Carry-overs** are made as the System makes them (`seedCarryOvers` in `db/seed-records.ts`): it sets the Policies' rules, writes last Leave year's Time off through Time's data functions, moves the go-live date (`carry_over_go_live`) back a year, to before those years ended, and runs the job's own `makeCarryOvers` as of yesterday, so each has its "made" Change, and one whose year ended yesterday is left for the job. Then it cancels Hannah Price's closed-year Time off, fixing hers again. It sends nothing: the outbox and every `reminded_at` stay empty, so the first run of the job sends any reminder due. On the e2e's today, 15 June 2026 (`db/seed-records.test.ts` asserts each), the shapes are:

| Policy                                     | Rule                                      | Worker                   | Shape                                                                                                               |
| ------------------------------------------ | ----------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Default                                    | carries nothing, a deficit written off    | everyone else            | nothing carried; Catalina Muñoz's 2 over written off                                                                |
| United Kingdom                             | up to 5, for 3 months                     | Oliver Bennett           | 8 left, capped at 5, expired 31 March, 2 used and 3 lapsed; Callum Reid's 5 all lapsed                              |
| United Kingdom                             | the same                                  | Hannah Price             | fixed again: nothing left, then 3 once her December was cancelled, all used in February                             |
| Acme Construction in the Netherlands       | up to 5, for 6 months                     | Sanne Visser             | 4 carried, to use by 30 June, in the reminder's window, 2.5 used and 1.5 unused                                     |
| Japan, from 1 April                        | up to 3, for 3 months                     | Kenji Watanabe           | 4 left, capped at 3, to use by 30 June, in the window but all used, so no reminder                                  |
| Guatemala                                  | up to 10, never expire, a deficit carries | Rosa Tzul, Sofía Morales | Rosa's 2 over carried; Sofía's 6, under the cap, for good; Héctor Cifuentes's 10 too                                |
| Acme Construction in Ireland, from 15 June | up to 5, for 3 months                     | Aoife Byrne              | her year ended yesterday with 7 left: unmade, for the job ([Watching a Leave year end](#watching-a-leave-year-end)) |

On any other day the seed dates them from the day it runs, and which have expired or are in the window falls as the date gives. `db:seed` and `db:reset` take `TIME_TODAY` as their today when it's set (`localTodayOf`), as the dev server does; a deployed stage's seed keeps to the clock. A database already seeded gets no Carry-overs added.

### Locally

Time's database is `time` in the platform's one local Postgres, the `poc` Docker container, started from the vendored `@poc/db/local`. Its owner role is `time` (password `time`), which migrates and seeds, and Time connects as `time_app` (password `time_app`).

| Script                    | Runs                                                                        |
| ------------------------- | --------------------------------------------------------------------------- |
| `npm run db:dev`          | `db:up`, `db:migrate`, then `db:seed`: what `npm run dev`'s `Database` runs |
| `npm run db:up`           | starts the shared container and provisions Time's roles and database        |
| `npm run db:down`         | stops the shared container, every App's (`-- -v` deletes its data too)      |
| `npm run db:migrate`      | runs the role step, then every pending migration                            |
| `npm run db:migrate:down` | reverts the latest migration                                                |
| `npm run db:seed`         | reseeds                                                                     |
| `npm run db:reset`        | drops `time`, then creates, migrates and seeds it again                     |
| `npm run db:types`        | regenerates `db/types.ts` from the migrations, without Docker               |

To add a migration, add a timestamp-prefixed file to `db/migrations/`, list it in `index.ts`, run `npm run db:migrate`, then `npm run db:types`, and commit `db/types.ts`: `npm run typecheck` fails until you do. Each migration stays backwards-compatible with the code one deploy behind, and an applied one is never edited ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

Tests get their own copies: `vitest.global-setup.ts` builds a migrated, seeded `time_test_…` template each run, and each test file's `testDb()` copies it. So `npm test` needs Docker running.

### On deployed stages

`infra/database.ts` copies Entities', and so the platform's `declareAppDatabase` and `withRdsCertificates`, which are the reference. On a deployed stage it declares:

- **Time's network**: the platform's two private subnets, from `platformNetwork()`, and `TimeSecurityGroup`, Time's own, which lets in Postgres from itself and from the platform's NAT instance's group, for Session Manager. It never joins the platform's `StageSecurityGroup`, Holidays' or Entities'.
- **`TimeCluster`**, an Aurora Serverless v2 cluster (Postgres 17, 0 to 2 ACU, pausing after 30 minutes idle), with production's protections as the platform's.
- **`TimeDatabase`**, the link the site reads, as `time_app` with a `RandomPassword` (bump its `rotation` keeper to rotate it), over verified TLS.
- **`TimeMigrator`**, run on every deploy by `TimeMigration`, before the site updates. As the cluster's master user, it runs the role step, setting `time_app`'s password, then the migrations, then, off production, the seed, so every non-production stage, `qa` included, starts from it, and production starts empty, then publishes what's in the outbox to the platform's Bus, logging a failure and leaving the Events to the sweep. A failed migration fails the deploy. It returns the latest migration's name, which the site gets as `TIME_DATABASE_MIGRATION`, so the site updates after its migrations.

The site joins the same subnets and security group, with a 30-second timeout, as a paused cluster takes about 15 s to resume. Under `sst dev` there's no cluster: `TimeDatabase` points at the local container, and a `Database` dev command runs `npm run db:dev`.

## Maintenance

Time honours **Maintenance** ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)) through the vendored `@poc/auth`. The platform's `npm run maintenance -- on time --stage <stage>`, or `on suite`, shuts it, and `off` reopens it: the root's maintenance middleware, first in its chain, answers every request, `/auth/*` included, with a 503 and the maintenance page, before Isolation and sign-in, framed, at its Own URL and in Isolation. The site reads the switch, `/poc/<stage>/platform/maintenance`, with `ssm:GetParameter` on it alone, from the vendored `platformMaintenance()` (`infra/maintenance.test.ts` holds it to that). In Isolation and tests, set `POC_MAINTENANCE` to the switch's JSON instead. **Planned Maintenance** ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)) shuts nothing: in Isolation the root loader hands `plannedFor("time")` to `isolationData`, so the vendored chrome shows the suite's banner and Time's own above the page. Its background writers are paused with it, and read the switch too: `TimeSubscriber` ([Hearing Events](#hearing-events)), `TimeOutboxSweep`, which skips its runs, leaving the outbox as it is ([Time's Events](#times-events)), and `TimeCarryOverJob`, which skips its runs, making no Carry-overs until a run after Time reopens ([My time off](#my-time-off)). Its row in the platform's `infra/writers.ts` names all three, and the platform's `writers.test.ts` holds that row to `infra/`. `npm run maintenance` acts only on a row's buffered subscribers, by their event source mappings; it never looks a job up, since each job pauses itself by reading the switch. So a job listed in the row that a stage doesn't have deployed changes nothing the script does: it neither fails nor waits for it.

## Checks

Run these from `external/time/` before calling work done. The platform's root checks don't cover `external/`; CI runs them in its `time` job.

| Script                 | Runs                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `npm run typecheck`    | `react-router typegen && tsc`, twice, then `db:types --verify` |
| `npm run lint`         | `eslint .`                                                     |
| `npm test`             | `vitest run`                                                   |
| `npm run format`       | `prettier --write .`                                           |
| `npm run format:check` | `prettier --check .`                                           |
| `npm run vendor`       | re-vendors `@poc/*`, then runs the rest                        |
| `npm run e2e`          | the Playwright suite, in Isolation ([e2e](#e2e))               |

- TypeScript and its strictness match the platform's (`~6.0.3`, `strict`, `verbatimModuleSyntax`, `isolatedModules`), because `tsc` type-checks the vendored `@poc/*` source as well as Time's own. The SST app is type-checked apart, with `tsc -p tsconfig.sst.json`, which needs `.sst/platform`: `npm ci`'s postinstall installs it with `sst install`.
- `vitest.config.ts` is kept separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code: `app/root.test.tsx` the root gate (a User FGA lets in sees the page, anyone else Not permitted with Worker's reason and no page's loader run, FGA not answering a 503 with Try again, `/auth/*` let through) and the Isolated sidebar's Apps; `app/routes.test.ts` which paths `app/routes.ts` serves; `app/routes/sections.test.tsx` the sections (which each User has and where `/` lands, for a Worker, an Approver, an Approver who is also a Worker, an Administrator and a Payroll manager, Team's ListObjects, Not permitted, the strip's links, Policies' tabs); `app/routes/team.test.tsx` Team's list (filtered, grouped, an Administrator's, search, pager, Show archived, the query its links keep, a lagging Copy), a Worker's page in Team (the header, the way back, an Archived Worker, Not found, FGA unavailable), the Nudges Team and My time off listen for and Policies and Entitlements don't (`vitest.setup.ts` mocks `useNudges`, as no test has a Realtime), and the old `/workers` redirects, on the seeded Copies, through `app/test/render.tsx`'s `renderAt`; `app/routes/policies-default.test.tsx` the Default Policy's page (only an Administrator, a stale one refused a write, adding, setting, stopping offering, renaming, Archiving and restoring a Type, the Leave year, the carry-over rule's section, limits and line, and each form's errors); `app/routes/policy.test.tsx` the list of Policies, adding one, a layer with none, a Country or Account Policy's grid, handing back, withdrawing, its Leave year, removing and reviving, the carry-over rule's line from each layer, and its Changes; `app/data/policies.test.ts` each write to Types and the Default Policy, its refusals, its History and the checks behind them; `app/lib/carry-overs.test.ts` the carry sum, the Lapse and the forecast; `app/lib/balances.test.ts` a Balance's Carried over and This year's rows, its year's end, and what a request leaves of carried days; `app/routes/my-time.test.tsx` My time off's Balances with a Carry-over, the request form's pots and warning, and the forecast; `app/routes/team.test.tsx`'s carried days an Approver decides and records with; `app/routes/policies-entitlements.test.tsx` the Entitlements tab's Carry-overs, the Adjustments it offers, and the Carry-overs view with its filters, pages and forecast; `app/lib/carry-overs-view.test.ts` a page of the Carry-overs view; `app/data/carry-overs-fixed-again.test.ts` fixing a Carry-over again for each Time off write that changes its closed year, Open Absence included, down the chain, and what doesn't; `app/data/carry-overs-employment.test.ts` fixing it again for a changed Start date or Leaving date; `app/data/carry-overs-floating.test.ts` the Floating Holidays it stores, what a closed year reads of them after a Holiday or Policy change, and fixing it again with them; `db/carry-over-job.test.ts` `TimeCarryOverJob` under Maintenance, one Worker failing, and making good on the next run; `app/lib/today.server.test.ts` today, `TIME_TODAY` on a dev server and in local scripts alone; `app/data/carry-over-reminders.test.ts` the reminder's window, `reminded_at`, what counts as use, each case that gets none, a Type that no longer counts, a late or missed one, one fixed again and a failure; `db/carry-over-job-reminders.test.ts` the job's reminders and their Event against a fake EventBridge, and a second run sending nothing; `app/data/carry-overs.test.ts` making the missing Carry-overs (who gets one, go-live, run twice, the History), what a closed Leave year reads, the refused Adjustment and the table's checks; `app/data/policy-layers.test.ts` adding, removing, reviving and withdrawing in Country and Account Policies, the list and the Workers under each; `app/lib/effective-policy.test.ts` the Effective Policy's stacking, the carry-over rule's with the rest of a Type's settings, withdrawals, hand-backs, Leave year and Archived Types; `app/data/type-announce.test.ts` what each Type write leaves in the outbox and publishes, nothing for a refusal, a no-op or a Policy, and an Event the Bus refuses kept for the next drain; `app/data/announce.test.ts` `npm run announce`; `db/sweep.test.ts` `TimeOutboxSweep` against a fake EventBridge, and under Maintenance; `db/roles.test.ts` what `time_app` may do; `db/migrator.test.ts` the migrator, and its drain; `db/seed.test.ts` the seeded Copies; `db/seed-records.test.ts` the seeded records on the fixed today, each Carry-over's shape and nothing sent, and that they're seeded once; `db/migrations.test.ts` that `migrations/index.ts` lists every migration; `app/maintenance.test.ts` the maintenance page with a 503 under Time's entry or the suite's, framed, at its Own URL and in Isolation, `/auth/*` included; `infra/maintenance.test.ts` that the site, the sweep and the subscriber can read the switch; `app/data/receive-workers.test.ts`, `receive-accounts.test.ts`, `receive-entities.test.ts` and `receive-holidays.test.ts` `receive`, with hand-made Events (each kind and announced, an older version, a repeat, Archived, and the cache cleared or not); `receive-working-weeks.test.ts` the Working week Copy, counting by it, and its Recounts; `db/subscriber.test.ts` the subscriber's handler, from each source, Notes Events and `Sync finished` acknowledged, and Maintenance; `infra/subscriber.test.ts` its rule's sources and concurrency; `app/lib/fga.server.test.ts` the Administrator check; `infra/fga-link.test.ts` the `TimeFga` link's properties; and `app/routes/not-found.test.ts` that any other path is a 404.

### e2e

A small Playwright suite of Time's own, in Isolation, against the vendored `@poc/stub` standing in for Auth0 and the sign-out record ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)), as Entities' is: one journey per section, on a fixed today, and none across Apps. It needs no AWS and no Auth0, but it needs Docker, for the local OpenFGA and Postgres. Run it on demand, one run per machine:

```sh
npx playwright install chromium   # first time
npm run e2e
```

- **Its servers** (`playwright.config.ts`, with ports, URLs, the client and Users in `e2e/config.ts`): the stub at `https://localhost:5385` (`e2e/stub.ts`), with a self-signed certificate `npm run e2e` makes first, and Time as `dev:isolated` runs it at `http://time.poc.localhost:5384`. Ports of their own, so it runs alongside `npm run dev`, the platform's e2e, Holidays' and Entities'.
- **Its today** is fixed: `TIME_TODAY` is `today` in `e2e/config.ts`, Monday 15 June 2026, mid-way through a Leave year the seeded Country-years cover, which Time's server honours on a dev server alone, and which the seed dates its records from.
- **Its database** is `time_e2e`, in the local container beside Time's dev one: the global setup (`e2e/global-setup.ts`, running `e2e/database.ts`) drops, creates, migrates and seeds it on every run, Copies and Time's own records (`localSeedOn(today)`), then passes two hand-made Worker Events through `receive`: `Worker archived` for Callum Reid, one of Brightside Homes' Workers (`archivedWorker`), and `Worker added` for alice's own Worker (`administratorsWorker`). Playwright hands it to Time as `TimeDatabase` (`e2eConnection`).
- **Its FGA store** is `time-e2e`, in the local OpenFGA beside the platform's, Holidays' and Entities'. `npm run e2e` runs `e2e/fga.ts` first, which makes it up to date with the platform's model (from the vendored `@poc/fga`) and fixed tuples, empties it and seeds it with alice its only Administrator, then writes the other Users' tuples (below) and Aoife Byrne's `platform`, as Worker's drain would, so alice manages her time, then writes its ids to git-ignored `e2e/.fga.json`. Time's own relations follow from those tuples alone ([ADR 0071](../../docs/adr/0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)). Run the suite through `npm run e2e`: Playwright alone fails without that file.
- **Its Bus and Nudges** (`e2e/nudges.ts`): Time's `Bus` link points EventBridge at the stub, which accepts every `PutEvents` and hands each Event to the vendored forwarder's `forwardedNudge`, publishing the Nudge on Time's topic (`poc/time-e2e/time`) on a local MQTT broker (aedes) on the stub's server at `/mqtt`, where IoT has its own. The `Realtime`, `Nudges` and `NudgesSecret` links point there, so the pages connect as on a stage. Nothing else hears the Events.
- **Its Users** (`users` in `e2e/config.ts`), whose tuples `e2e/fga.ts` writes as Worker's and Account's drains would: `alice`, an Administrator who owns a Worker too, so has all three sections, signs in by default; the others with `test.use({ user: … })`. `bob` has no tuples; `paula` is a Payroll manager of Acme Construction; `tom` owns Brightside Homes, with its six Workers on it; `sanne` is a seeded Worker on Acme Construction, in the Netherlands, the Owner of her own Worker alone; `kenji` is a seeded Worker on Brightside Homes, the Owner of his own; and `wendy` is a Workforce manager of Acme Construction, managing only a Worker id Time's Copy doesn't hold.
- **Its specs** (`e2e/tests/`), each test using records no other test changes, so they run in parallel:
  - `sign-in.spec.ts`: alice gets in, to My time off, and signs out back to the stub's sign-in; bob and paula see Not permitted with Worker's reason.
  - `sections.spec.ts`: sanne has only My time off, tom only Team, neither with a strip, and alice all three.
  - `my-time.spec.ts`: sanne's Leave year with today and a Holiday marked; her Annual leave's Carried over row, 1.5 of 4 left to use by 30 June, and This year's, 22 of 27; she requests Annual leave in September, which shows Requested with her Balance down from 23.5 to 18.5 days, all from This year's, the carried days untouched, then reports Sickness from today with no end date.
  - `team.spec.ts`: tom's Team lists only Brightside Homes' Workers, with search, Show archived, the search kept onto a Worker's page and back when narrow, and a Worker's header beside the list; he approves Luka Kovačević's seeded request and records Annual leave for Esther Maetala, Approved as recorded; the old `/workers/:id` links land in Team, or on My time off for sanne's own; and wendy sees an empty list.
  - `policies.spec.ts`: alice changes the United Kingdom's Annual leave from 28 days to 30, then adjusts Hannah Price's Entitlement under it by 2 days, with a reason.
  - `carry-over.spec.ts`: across a Leave year's end, alice opens Aoife Byrne's page in Team, one row of 25 days, then runs the job's script (`db/carry-over-script.ts`) against `time_e2e` on the suite's today, with the links Time's server has, its Bus at the stub. The run succeeds, the stub accepting its one Event, Sanne Visser's `Carry-over expiring`; Aoife's page then shows 5 carried, all in use, of 30, and the Carry-overs view her row, to use by 14 Sept; a second run makes and sends nothing. No other spec touches Aoife, and none other runs the job.
  - `nudges.spec.ts`: tom's Team, listening, shows "1 to decide" on Kenji Watanabe's row as soon as kenji, in another browser, asks for Leave, without a reload.

## The vendored `@poc/*` packages

Time depends on `@poc/frame`, `@poc/chrome`, `@poc/auth`, `@poc/ui`, `@poc/db`, `@poc/history`, `@poc/events`, `@poc/fga` and `@poc/nudge`, and, as a dev dependency, `@poc/stub`, as `npm pack` tarballs in `vendor/`, referenced as `file:vendor/poc-<name>-0.1.0-<sha>.tgz`, all from one platform commit that admits Time, whose full sha is in their names. They hold raw `.ts` and `.tsx` source with no build step: Vite inlines them, and the lockfile's integrity hashes pin them.

- **Never edit `vendor/` by hand**, and never install a `@poc/*` package another way. Re-vendor instead.
- **Styles:** the root imports `@poc/ui/globals.css`, whose `@source` lines find the classes in the vendored `@poc/ui` and `@poc/chrome` as well as Time's own.

### Re-vendoring

```sh
npm run vendor
```

It runs the platform's `npm run pack:poc` in the platform checkout (`POC_PLATFORM`, by default `../..`), which refuses a dirty tree, so commit there first; replaces the tarballs in `vendor/`; rewrites the `file:vendor/…` specifiers in `package.json`; then runs `npm install`, `typecheck`, `lint`, `test` and `format:check`. Commit `vendor/`, `package.json` and `package-lock.json` together.

Re-vendor when the platform raises the Contract floor above the Contract level you vendored, or when you want a newer `@poc/*`. The Shell–App contract changes only additively or by expand and contract ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), so a snapshot keeps working with the live Shell until then.
