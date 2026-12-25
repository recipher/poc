# Cross-App Signals, Events, and HTTP Endpoints Inventory for Home

> Research note for [#1249](https://github.com/recipher/poc/issues/1249) (part of [#1248](https://github.com/recipher/poc/issues/1248), _Home dashboard redesign_).
> Every claim below is traced to primary sources in this repository (`packages/*`, `external/*`, `infra/*`, `docs/adr/*`).

---

## 1. Current State of Home (`packages/home`)

- **Database (`packages/home/db/types.ts`, `infra/home.ts`)**: Home owns its own Aurora Serverless v2 Postgres database (`HomeCluster` / `HomeDatabase`, `home_app` role). It currently holds:
  - **Copies**: `worker_copies` (`id`, `status`, `archived`, `version`) and `account_copies` (`id`, `status`, `archived`, `version`).
  - **Seeded/dummy tables** (to be retired per #1248): `stats`, `week`, `activity`.
- **EventBridge subscription (`infra/home.ts`, `packages/home/db/subscriber.ts`, `packages/home/app/data/receive.server.ts`)**: `HomeSubscriber` is a buffered SQS-backed subscriber listening only to `poc.worker` and `poc.account`. It applies record Events (`added`, `changed`, `archived`, `restored`) and `announced` refill Events to `worker_copies` and `account_copies` (keeping only `id`, `status`, `archived`, `version`), then publishes a best-effort `worker` or `account` **Nudge** on `poc/<stage>/home`.
- **FGA usage (`packages/home/app/routes/home.tsx`)**: One live `BatchCheck` (`checkEach`, accepting FGA's ~20 s lag) checking `app:worker#can_view`, `app:account#can_view`, and `platform:poc#administrator`. No `ListObjects` and no FGA list cache table yet. On `FgaUnavailable`, it fails closed with an alert and a retry button.
- **Links (`infra/home.ts`)**: Linked to `HomeAuth`, `HomeFga`, `HomeDatabase`, `Realtime` (Nudges), and SSM Maintenance read permission (`maintenanceServer.permissions`). **Not** linked to `Novu`, **not** linked to the Shell's credential signing key, and has no URL links to other Apps' origins.

---

## 2. Complete Inventory of Events (`@poc/events`)

Source: `packages/events/src/index.ts`. All Events travel over the stage's Classic EventBridge Bus (at-least-once, unordered). Record Events carry whole post-write state and a monotonic `version` (plus optional `before` for changed fields); `announced` Events refill Copies (ADR 0045).

| Source | Detail-types | Payload highlights | Home subscribes today? |
| --- | --- | --- | --- |
| `poc.worker` | `Worker added`, `Worker changed`, `Worker archived`, `Worker restored`, `Worker announced` | Full `workerRecord`: `id`, `name`, `role`, `location`, `status`, `email`, `country`, `region`, `startDate`, `leavingDate`, `serviceDate`, `accountId`, `payGroupId`, `archived`, `version`, `updatedAt`, `updatedBy`; optional `before`. | **Yes** (stores only `id`, `status`, `archived`, `version`) |
| `poc.worker` | `Worker note added` | `id` (Note ULID), `by`, `worker` (ULID). No note text. | Received on `poc.worker`, ignored |
| `poc.worker` / `poc.account` | `Email change requested` | `id`, `record: { kind, id }`, `oldEmail`, `newEmail`, `by`. | Received, ignored |
| `poc.account` | `Account added`, `Account changed`, `Account archived`, `Account restored`, `Account announced` | Full `accountRecord`: `id`, `name`, `ownerEmail`, `country`, `region`, `plan`, `status`, `customerSince`, `seats`, `members: [{ email, roles }]`, `closures: [{ date, name }]`, `workedHolidays: [{ date }]`, `archived`, `version`, `updatedAt`, `updatedBy`; optional `before`. | **Yes** (stores only `id`, `status`, `archived`, `version`) |
| `poc.account` | `Account note added` | `id`, `by`, `account` (ULID). No note text. | Received on `poc.account`, ignored |
| `poc.entities` | `Legal Entity added/changed/archived/restored/announced` | `id`, `legalName`, `country`, `region`, `registrationNumber`, `accountId` (null if Internal), `closures`, `workedHolidays`, `operationsTeamId`, `payrollProviderId`, `archived`, `version`. | No |
| `poc.entities` | `Pay group added/changed/archived/restored/announced` | `id`, `name`, `legalEntityId`, `payrollProviderId`, `frequency`, `archived`, `version`. (Pay date rules stay in Entities.) | No |
| `poc.entities` | `Operations team added/changed/archived/restored/announced` | `id`, `name`, `country`, `region`, `archived`, `version`. | No |
| `poc.entities` | `Payroll provider added/changed/archived/restored/announced` | `id`, `name`, `kind`, `country`, `region`, `archived`, `version`. | No |
| `poc.entities` | `Supplementary cycle added/changed/archived/restored/announced` | `id`, `payGroupId`, `name`, `frequency`, `archived`, `version`. | No |
| `poc.entities` | `Off-cycle added/changed/archived/restored/announced` | `id`, `payGroupId`, `name`, `archived`, `version`. | No |
| `poc.entities` | `Schedule approved`, `Schedule announced` | Immutable Live `scheduleRecord` (dedupe by `id`, no `version`): `id`, `payGroupId`, `supplementaryCycleId`, `offCycleId`, `periodFirstDay`, `periodLastDay`, `payDate`, `number`, `supersededScheduleId`, `milestoneSetVersionId`, `approvedAt`, `approvedBy`, `milestones: [{ position, name, side, plannedDate, role, parties }]`. **Draft Schedules announce nothing.** | No |
| `poc.entities` | `Working week added`, `Working week changed`, `Working week announced` | `id`, `country`, `days` (ISO 1–7), `removed`, `version`. | No |
| `poc.time` | `Type added/changed/archived/restored/announced` | `id`, `name`, `family` (`leave` \| `absence`), `archived`, `version`. | No |
| `poc.time` | `Time off added`, `Time off changed`, `Time off announced` | `timeOff`: `id`, `workerId`, `typeId`, `state` (`requested`/`approved`/`declined`/`cancelled`/`recorded`), `firstDay`, `lastDay` (null if Open Absence), `startsAfternoon`, `endsMorning`, `days`, `minutes`, `version`; plus `before`, `reason`, `typeName`, `unit` (`weeks`/`days`/`hours`/`calendarDays`). **Never names an Arrival or Occasion.** | No |
| `poc.time` | `Carry-over expiring` | Daily job (`TimeCarryOverJob`, 00:05 UTC): `carryOverId`, `workerId`, `typeId`, `typeName`, `unusedDays`/`unusedMinutes`, `unit`, `lastDay`, `protectedBy`, `carriedFromYear`, `carriedFrom`. One-shot reminder, not a record Event. | No |
| `poc.time` | `Requirement not yet booked` | Daily job: `workerId`, `workerName`, `typeId`, `typeName`, `leaveYear`, `rule`, `season`, `lastStart`, `paths: { worker, approvers }`. One-shot reminder. | No |
| `poc.time` | `Working pattern added/changed/removed` | `workingPattern: { id, workerId, from, weeks, minutes[] }`, `before`, `recounted`. | No |
| `poc.time` | `Timesheet day changed` | `timesheetDay: { workerId, date, version, stretches: [{ start, end }], notWorked }`, `before`, `reason`. | No |
| `poc.time` | `Timesheet missing` | Daily job (`TimeTimesheetReminderJob`, 12:05 UTC): `workerId`, `dates[]` (newly missing days in past 7 days, reminded once per day). One-shot reminder. | No |
| `poc.track` | `Pay run added`, `Pay run changed`, `Milestone changed`, `Note added` | **ID-only**: `{ id, by, payRunId }`. Carries **no** Pay run status, dates, milestones, or overdue state — published solely to nudge Track's own pages. | No |
| `poc.holidays` | `Sync finished` | `id`, `by`, `year`, `outcome` (`finished` \| `finished-with-failures` \| `failed`), `counts: { added, updated, dropped, kept }`, `countries: { done, failed, total }`, `reason` (`licence` \| `key-refused` \| `other`). | No |
| `poc.holidays` | `Holidays changed`, `Holidays announced` | Country-year snapshot (ADR 0055): `country`, `year`, `version`, `holidays: [{ name, date, observed?, regions[] }]`. | No |
| `poc.settings` | `Email changed`, `Email change refused` | `Email changed`: `{ id, userId, from, to, at }`. `Email change refused`: `{ id, record, oldEmail, newEmail, by, reason }`. | No |
| `poc.shell` | `Page viewed`, `Session ended` | Best-effort (no outbox, ADR 0037). `Page viewed`: `id`, `revision`, `sid`, `user`, `impersonator`, `app`, `location`, `title`, `via`, `tab`, `time`, `received`. `Session ended`: `id`, `sid`, `at`. | No |

### Key Event Gaps for Home
- **Track emits ID-only Events (`{ id, by, payRunId }`)**: Home cannot build a Copy of Pay runs or Milestone progress/overdue status from today's Track Events without Track expanding its Events.
- **Time's computed state is not in Events**: Leave balances, monthly Accrual, Waiting periods, Length-of-service steps, Scheduling limits/requirements, and current Missing Timesheet days are computed on read from Effective Policies, Working patterns, Holidays, and Time off (ADRs 0069, 0098, 0100). `Carry-over expiring`, `Requirement not yet booked`, and `Timesheet missing` are one-shot daily reminders, not stateful snapshots (e.g. nothing emits "missing day was filled" or "carry-over was used").
- **Entities' Draft Schedules emit no Events**: Only Live (`Schedule approved`) Schedules announce; Draft Schedules awaiting approval exist only in Entities' DB.
- **Access, Service, Inbox, Settings**: Access emits no Events (it reads Auth0 Management API & FGA). Inbox emits no Events (state lives in Novu Cloud / local Novu). Service emits no Events.

---

## 3. Complete Inventory of HTTP & Assistant Tool Endpoints

Sources: `packages/chrome/src/apps.ts`, `packages/tools/src/*`, `docs/adr/0091-*`, `docs/adr/0092-*`, `packages/assistant/src/server/*`, and each App's `app/routes.ts` and `app/tools/tools.json`.

### Apps with Tool Endpoints (`GET /tools`, `POST /tools/<name>`)

Six Apps set `tools: true` in `packages/chrome/src/apps.ts`: **Worker**, **Account**, **Holidays**, **Entities**, **Time**, and **Track**. All six expose `GET /tools` and `POST /tools/<name>` via `@poc/tools/react-router.server`.

| App | Type | Tool Name | Kind | Key Inputs | Key Returned Signals / Output | Access Gate & Scope |
| --- | --- | --- | --- | --- | --- | --- |
| **Worker** | Platform | `find_workers` | `reads` | `query`, `account` (id or `"unallocated"`), `country`, `status`, `eor`, `archived`, `count_by` (`country`/`status`/`account`), `page` | `total`, paged Workers (25/page) with `id` and `link`, or exact `counts` breakdown via `count_by`. | `app:worker#can_use_tools`; filtered by FGA `ListObjects(can_view, worker)` (unfiltered for Admins). |
| **Worker** | Platform | `get_worker` | `reads` | `id` | Role, status, location, Country, email, `startDate`, `serviceDate`, `leavingDate`, Account, Pay group + Legal Entity, `employerOfRecord`, links. | Same as above + `worker:<id>#can_view`. |
| **Account** | Platform | `find_accounts` | `reads` | `query`, `country`, `status`, `archived`, `page` | `total`, paged Accounts (25/page) with `id` and `link`. | `app:account#can_use_tools`; filtered by FGA `ListObjects(can_view, account)`. |
| **Account** | Platform | `get_account` | `reads` | `id`, `year` | Owner email, Country/Region, plan, status, seats, `customerSince`, `members` (with roles), `closures`, `workedHolidays` (carries Holidays). | Same as above + `account:<id>#can_view`. |
| **Holidays** | External | `find_holidays` | `reads` | `country`, `from`, `to?`, `region?`, `page` | Upcoming Holidays (`name`, `date`, `observed`, `nationwide`, `regions`, `regionCount`), `yearsHeld`, `total`. Carries Holidays (licence purge applies, ADR 0093). | `app:holidays#can_use_tools` — **every User** via fixed wildcard tuple `user:*` (ADR 0093), though only Admins get `link` (`can_view`). |
| **Entities** | External | `find_legal_entities` | `reads` | `query`, `account` (id or `"internal"`), `country`, `archived`, `page` | `total`, paged Legal Entities (25/page) with `id`, `account`, `link`. | `app:entities#can_use_tools`; filtered by Account `can_view_legal_entities`. |
| **Entities** | External | `get_legal_entity` | `reads` | `id` | Legal name, Country/Region, registration number, Account, `payGroups` (with frequency, `total`, `archivedTotal`). | Same as above. |
| **Entities** | External | `find_paid_workers` | `reads` | Exactly one of `account`, `legalEntity`, `payGroup`; `page` | `total`, paged Workers in a Pay group (excludes Workers with no Pay group). | Same as above. |
| **Entities** | External | `find_pay_dates` | `reads` | Exactly one of `account`, `legalEntity`, `payGroup`; `from` (ISO date), `page` | Coming Pay dates from **Live Schedules only** (soonest first, 25/page), `total`, `cycle` (Regular/Supplementary/Off-cycle), `moved` (e.g. moved for Holiday). Carries Holidays. | Same as above. |
| **Time** | External | `get_my_time_off` | `reads` | `year?`, `today?` | **User's own** Leave years, Types, Balances (`entitlement`, `left`, `unit`, `accrual: { earned, next }`, `noneYet`, `service`, `window` for parental, `dated` for occasions, `within` rolling span, `scheduling` requirements/limits), and `timeOff` (25/page, all states). | `app:time#can_use_tools`; refuses Users with no Worker of their own. |
| **Time** | External | `get_my_working_days` | `reads` | `from`, `to` (≤366 days), `today?`, `page` | Day-by-day calendar (`working_day`, `off`, Holiday, Legal Entity Closure, non-working day), `counts`. Carries Holidays. | Same as above. |
| **Time** | External | `find_team_leave` | `reads` | `from`, `to` (≤366 days), `page` | Who's on **Leave** (Requested/Approved/Recorded — **never Absence or parental leave**) among Workers the User is an Approver of; `total`, `workers` count. | `app:time#can_use_tools`; refuses Users who are nobody's Approver. |
| **Time** | External | `find_leave_requests` | `reads` | `page` | Pending Leave requests waiting for the User to decide, oldest/first-day first; `total`, `link` to decide in Time. **Leave only** (excludes Absence/parental). | Same as above. |
| **Time** | External | `get_worker_leave` | `reads` | `worker` (id), `year?`, `today?` | One Worker's Leave Balances (incl. `accrual`, `scheduling`, `service`, `noneYet`, `within`) and Leave items. **Leave only**. | Same as above; only for Workers the User is an Approver of. |
| **Time** | External | `request_leave` | `acts` | `typeId`, `firstDay`, `lastDay`, `startsAfternoon?`, `endsMorning?` | Mutation proposal/execution (out of scope for read-only Home). | Requires Shell credential with `sid`. |
| **Track** | External | `find_pay_runs` | `reads` | `account`, `legalEntity`, `payGroup`, `operationsTeam`, `payrollProvider`, `cycle`, `view` (`active`/`historical`), `status`, `overdue`, `payDateFrom`, `payDateTo`, `page` | `total`, paged Pay runs (10/page, active soonest-first) with names, effective Operations team & Payroll provider, `status`, `overdue` flag, next open Milestone, `link`. | `app:track#can_use_tools`; same visibility as Entities (`viewers_of`). |
| **Track** | External | `get_pay_run` | `reads` | `id` | Full Pay run status, Pay date/period, `scheduleVersion`, `superseded`, up to 30 Milestones with planned date, state, `overdue` flag, `link`. | Same as above. |

### Apps Without Tool Endpoints & Other HTTP Surfaces

| App | Type | HTTP / Data Surface | Notes |
| --- | --- | --- | --- |
| **Access** | Platform (Next.js) | `GET /api/users` (`?administrators=1&q=&page=&size=`) | Session-authenticated (not `@poc/tools`), Administrators only (`forAdministrators`). Queries Auth0 Management API + FGA `platform:poc#administrator` tuples. No tool endpoints. |
| **Service** | Platform | No API/tool endpoints; UI routes `/trails`, `/trails/:sid` | Stores Page views (`pageViews`) and `sessionEnds` in `ServiceDatabase`; computes live/signed-out/expired Session status on read (`packages/service/app/data/service.server.ts`). **Does not own Maintenance** — Maintenance lives in SSM (`/poc/<stage>/platform/maintenance`, ADR 0048), which Home already has IAM permission to read via `@poc/auth/maintenance`! |
| **Inbox** | Platform (Next.js) | No backend API/tool endpoints; UI reads Novu directly from browser via `@poc/notifications` | **Important**: `NotificationsClient` (`packages/notifications/src/client.ts`) already supports `unreadCount()`, `unreadCounts(apps)`, `latest()`, and live WebSocket `onUnreadCount` / `onReceived` — directly from the browser using HMAC settings minted by `notificationsSettingsFor(email)` (`packages/notifications/src/server.ts`). Currently the Shell, Inbox, and Settings receive the `Novu` link (`infra/novu.ts`), **not** Home (adding `...novuLink` to `infra/home.ts` is an `infra/` link change, no new AWS resources). |
| **Settings** | Platform | No API/tool endpoints; UI routes `/info`, `/password`, `/notifications`, `/connections` | Owns pending Email changes (stored in `SettingsDatabase`), Notification preferences (in Novu), and External agent connections (in Auth0 via `@poc/gateway/connections`). |
| **Shell** | Platform | `/assistant/*`, `/page-views`, `/planned-maintenance`; built-in Assistant tool `open_page` | Holds the ECDSA P-256 private signing key for tool credentials (ADR 0091) and `toolGatherer` (`@poc/tools/gather`). |

---

## 4. Computed / Read-Time Data & Signal Gaps Across Apps

Comparing what each App computes at read time against what is currently exposed via Events or Tools:

1. **Time (`external/time`)**:
   - **Exposed via Tools**: Worker's own Leave Balances, Accrual (`earned`/`next`), Waiting period (`noneYet`), Length-of-service steps, Scheduling requirements (`notYetBooked`), upcoming/pending Time off (`get_my_time_off`); Approver's pending Leave requests (`find_leave_requests`) and team Leave calendar (`find_team_leave`).
   - **NOT exposed via any Tool today**:
     - **Missing Timesheet days** (computed on read by `createTimesheetData` / `missingDays` in `external/time/app/data/timesheet.server.ts` for Workers whose Effective Policy requires Timesheets; only a one-shot daily reminder Event `Timesheet missing` exists).
     - **Expiring Carry-over balances** (daily job `TimeCarryOverJob` emits `Carry-over expiring` once; `get_my_time_off` returns overall `left` per Leave year, not an explicit "expiring soon" breakdown).
     - **Team Absences / Open Absences / Pending Timesheet reviews** (Time's team tools intentionally exclude Absence and parental leave for privacy/policy reasons).
     - **Business-wide / Admin aggregates** (e.g. total pending Leave requests across all Workers — `find_leave_requests` only returns requests for Workers the User is an Approver of, and Administrators are Approvers via `can_manage_time`, wait: `can_decide_time = can_manage_time but not owner`, so an Admin *can* call `find_leave_requests` and get all pending requests except their own!).
2. **Track (`external/track`)**:
   - **Exposed via Tools**: Active/historical Pay runs, `status` (`not-started`, `in-progress`, `blocked`, `completed`, `cancelled`), `overdue` flag (computed on read against UTC `today`: any open Milestone with `plannedDate < today`), next open Milestone, filtered by Account/Legal Entity/Pay group/Operations team/Payroll provider (`find_pay_runs`), and full Milestone list (`get_pay_run`).
   - **NOT exposed via Events**: Track's Events carry only `payRunId`.
3. **Entities (`external/entities`)**:
   - **Exposed via Tools**: Legal Entities count/list (`find_legal_entities`), Pay groups (`get_legal_entity`), Paid Workers (`find_paid_workers`), and upcoming Pay dates from **Live Schedules** (`find_pay_dates`).
   - **NOT exposed via Tools or Events**: **Draft Schedules** awaiting approval, Pay groups with **no Live Schedule** for upcoming periods, and Operations teams / Payroll providers directory counts (though Operations teams & Payroll providers *are* announced as full record Events on `poc.entities`).
4. **Worker (`packages/worker`) & Account (`packages/account`)**:
   - **Exposed via BOTH full record Events and Tools**: Workers (incl. `startDate`, `leavingDate`, `accountId`, `payGroupId`, `status`, `country`, `email`) and Accounts (incl. `ownerEmail`, `status`, `plan`, `seats`, `members`, `closures`, `workedHolidays`).
   - **Computed signals possible from Worker/Account data**: Upcoming starters (`startDate > today`), upcoming leavers (`leavingDate` in near future), Unallocated Workers (`accountId IS NULL`), Workers without a Pay group (`payGroupId IS NULL`), Trial / Active / Churned Account counts.
5. **Holidays (`external/holidays`)**:
   - **Exposed via Tools**: Upcoming Holidays by Country/Region (`find_holidays`, accessible to all Users via `tool_user` wildcard).
   - **NOT exposed via Tools**: **Sync health & Licence error** (`licenceError()`, `running` / `stuck` Sync, `lastSynced(year)` in `external/holidays/app/data/syncs.server.ts`). However, `Sync finished` Events on `poc.holidays` *do* carry `outcome`, `reason` (`licence` \| `key-refused` \| `other`), and `countries.failed`!
6. **Inbox (`packages/inbox`)**:
   - **Unread Notifications**: Not in any database or Event — lives in Novu. Readable directly in the browser via `@poc/notifications` (`unreadCounts(apps)`, `latest()`) if Home receives the `Novu` link (already wired into Shell, Inbox, and Settings).
7. **Service (`packages/service`) & Maintenance (`@poc/auth/maintenance`)**:
   - **Maintenance & Planned Maintenance**: Stored in SSM (`/poc/<stage>/platform/maintenance`, ADR 0048 & 0054). Home **already has** `maintenanceServer.permissions` and `maintenanceServer.environment` in `infra/home.ts`, so Home can call `maintenanceReader().apps()` and `maintenanceReader().planned()` directly (30 s in-memory cache, fail-open) with zero cross-App calls!
   - **Active/Recent Sessions (Trails)**: Lives only in `ServiceDatabase` (`pageViews`, `sessionEnds`); no Tool or Event exposes counts back out.
8. **Access (`packages/access`) & Settings (`packages/settings`)**:
   - **Access**: Administrator list (FGA `platform:poc#administrator`), Auth0 User counts/invites — no Tool or Event.
   - **Settings**: Pending Email change for the current User (`SettingsDatabase`), Connected External agents (Auth0) — no Tool or Event.

---

## 5. FGA Model & Hat Detection (`packages/fga/model/model.fga`)

Home can determine a User's hats cheaply via a single live `BatchCheck` (`fgaContext.checkEach(...)`, max 50 checks, ~7 ms, accepting FGA's ~20 s lag):

| Perspective / Hat | FGA Relation Check | Caveat / Detail |
| --- | --- | --- |
| **Administrator** | `platform:poc#administrator` | Exact. Sees dedicated Administrator view. |
| **Account Owner** | `app:account#member` | Exact: kept per-User while the User owns ≥1 Account (Archived included). |
| **Workforce manager** | `app:worker#workforce_manager` | Exact: kept per-User while the User is a Workforce manager of ≥1 Account. |
| **Payroll manager** | `app:entities#payroll_manager` | Exact: kept per-User while the User is a Payroll manager of ≥1 Account. |
| **Plain Account member** | `app:account#account_member` | True for any Account member; combined with `!owner && !workforce_manager && !payroll_manager` detects a member with no role. |
| **Worker (self)** | **No direct app-level relation!** | `app:worker#member` is `[user] or member from account_app`, so it is true for Account Owners too. To know if a User *is* a Worker themselves, Home must either call `ListObjects(owner, worker)` (cached per ADR 0035), query a Worker Copy by lowercased `email`, or call Time's `get_my_time_off` (which refuses non-Workers). |
| **App visibility** | `visibleApps()` (`can_view` on each gated App) | Note: `app:time` inherits `viewers_of` from `app:worker`; `app:track` inherits `viewers_of` from `app:entities`. |

---

## 6. Architectural Constraints for Reading Cross-App Data from Home

These constraints from `docs/adr/` directly govern ticket [#1254](https://github.com/recipher/poc/issues/1254) (_Decide how Home gets cross-App data_):

### 6.1 Database Ownership & Copies (ADRs 0010, 0014, 0045)
- **No direct cross-App DB reads** (ADR 0010): Home may only read `HomeDatabase`.
- **Copies are eventually consistent (~1–2 s lag)** and tolerate duplicates/reordering via monotonic `version` (ADR 0014). Outbox sweeps run daily on pausable stages (every minute when `minCapacity > 0`), so a failed post-commit drain can lag until the next write or sweep.
- **Refilling new Copies** requires `npm run announce` (ADR 0045) on each owning App whose records Home starts copying.
- **HolidayAPI licence constraint (ADR 0030, 0093)**: Any Copy or cache in Home that stores HolidayAPI data (e.g. from `Holidays changed` or `carriesHolidays: true` tools) must be covered by the lapsed-licence purge runbook.

### 6.2 Calling Other Apps' HTTP / Tool Endpoints (ADRs 0091, 0092, 0101)
- **Home cannot call existing `/tools` endpoints today**: Per ADR 0091, `/tools` endpoints accept **only** a signed assertion from the **Shell** (holding the ECDSA P-256 private key and the Shell's Auth0 ID token) or the **MCP gateway** (ADR 0101, holding an Auth0 access token). Home has neither the signing key nor the Shell's ID token — its own Auth0 ID token is explicitly rejected by Apps ("an App's ID token, which any App's server holds, is worth nothing here", ADR 0091).
- **Enabling HTTP fan-out from Home requires an ADR / auth design**: Either:
  1. **New credential issuer / key pair for Home** (or giving Home its own assertion key + accepting Home's ID token in `@poc/auth`), which is an **additive change to the Shell–App contract** (new SSM public key parameter + External Apps must re-vendor `@poc/auth` and deploy before Home can call them, ADR 0024/0025); or
  2. **Shell-mediated aggregation / BFF** (the Shell already holds the signing key and `httpAppTools` client, though Home is a framed React Router App at its own origin, ADR 0001).
- **Tools are outside the Shell–App contract** (ADR 0092): Only the HTTP envelope (`GET /tools`, `POST /tools/<name>`) is in the contract; individual tool names and output schemas are designed for an LLM and may be renamed or changed by an App's own deploy without a contract floor guard. Coupling Home's UI to an LLM tool's response shape without a contract creates deploy-skew risk (especially for External Apps).

### 6.3 Aurora Pausing & Latency (ADR 0011, 0026)
- Off production (and on production until go-live), **every App with a database has its own Aurora Serverless v2 cluster that pauses after 30 minutes idle** (`minCapacity: 0 ACU`), taking **15–22 seconds to resume** (ADR 0011).
- **Fan-out amplification**: If Home synchronously calls 3–5 Apps over HTTP on page load, visiting Home wakes up 3–5 paused Aurora clusters simultaneously, stalling the loader for 15–22+ seconds (and risking Home's 30 s Lambda timeout) or forcing aggressive timeouts (like the Assistant's 3 s listing timeout) that show degraded/empty cards on cold starts.
- **Copies avoid cold-start fan-out**: Reading from `HomeDatabase` wakes only Home's own cluster (already awake to serve Home) and keeps page loads fast and predictable.
- **Streaming / deferred loading**: If Home uses HTTP fan-out (or hybrid) for live computed data (like Time balances or Track pay runs), React Router deferred/streaming loaders or client-side progressive sections with per-App timeouts prevent one paused External App from blocking the whole Home page.

### 6.4 Maintenance & Partial Failure (ADRs 0048, 0054)
- **Single-App Maintenance**: Any App under Maintenance answers every request (including `/tools/*` with `503 { error: "maintenance", maintenance: true }`) before sign-in (ADR 0048).
- **Buffered Subscribers pause during Maintenance**: While an App is under Maintenance, its outbox sweep stands down and its buffered subscribers pause behind SQS (up to 14 days). Home's own Copies remain readable while another App is under Maintenance (showing last-known state, and Home can read `maintenanceReader().apps()` directly from SSM to badge that an App is in Maintenance!).
- **HTTP fan-out during Maintenance**: Must handle `503 maintenance` and timeouts per-App gracefully (partial degradation, never failing the whole Home page).

### 6.5 FGA Filtering & Rate Limits (ADRs 0033, 0035, 0036)
- **Check vs. ListObjects budgets**: Auth0 FGA Free Trial allows **20 Checks/s** (~7 ms each) but only **10 ListObjects/minute** per store (ADR 0035).
- **If Home reads Copies for non-Administrators**: Home **must** filter Copy queries using FGA `ListObjects` cached in `HomeDatabase` (`@poc/fga/server` `ListCache`, 5-minute TTL, cleared by `HomeSubscriber` on ownership/member changes — ADR 0035). Administrators skip `ListObjects` via one `platform:poc#administrator` Check.
- **If Home calls other Apps over HTTP**: Each owning App already applies its own FGA gate, `ListObjects` cache, and visibility rules on behalf of the User — Home does not duplicate FGA filtering for those reads.
- **FgaUnavailable must fail closed** (ADR 0036): Never show unfiltered Copies or assume "no"; serve stale cached `ListObjects` if present, or show an unavailable/retry state.

### 6.6 Nudges & Live Updates (ADR 0016, `packages/nudge`)
- **Nudges carry `{ kind, id }` only** (no data) on each App's own IoT Core topic (`poc/<stage>/<app>`).
- **Home's topic (`poc/<stage>/home`)** is currently nudged by `HomeSubscriber` only when `worker_copies` or `account_copies` changes.
- `nudgeKinds` currently supports `"worker" | "account" | "legal-entity" | "pay-group" | "pay-run"`. Extending Home to nudge on other Copies (e.g. `legal-entity`, `pay-group`, `pay-run`) works with the existing Nudge infrastructure; however, if Home reads another App via HTTP (no Copy), Home has no subscriber to nudge `poc/<stage>/home` unless a forwarder nudges Home or those panels load on visit / refresh on reconnect.

### 6.7 External App Isolation & Contract Level (ADRs 0023–0028, 0095)
- **Independent deploys & vendored `@poc/*`**: External Apps (`holidays`, `entities`, `time`, `track`) live outside npm workspaces with vendored `@poc/*` tarballs. Any change to `@poc/auth` (e.g. new credential issuer for Home) or `@poc/events` (e.g. richer Track Events) requires External Apps to re-vendor (`npm run vendor`) and redeploy.
- **Additive vs. breaking**: Adding new Event fields, new SSM parameters, or new `@poc/chrome/record-pages` entries is **additive** and does not bump the **Contract level** or **Contract floor** (ADR 0024).
- **Cross-App deep links (`@poc/chrome/record-pages`, ADR 0095)**: Home should link into owning Apps via `ShellLink` using `record-pages` helpers (currently covering Worker, Account, Entities, Track; Time and Holidays deep links like `/my-time-off`, `/my-timesheet`, `/team/:workerId`, `/sync` can be added additively to `record-pages` and pinned by each App's route test).

---

## 7. Summary Comparison for Architecture Decision (#1254)

| Data Category | Available in Events today? | Available via `/tools` today? | Best-fit Read Pattern |
| --- | --- | --- | --- |
| **Workers & Accounts** (counts, starters/leavers, unallocated, own Worker/Accounts) | **Yes** (full records, Home already subscribes) | Yes (`find_workers`, `find_accounts`) | **Copies in Home** (expand existing `worker_copies` / `account_copies` + add FGA `ListCache` for non-Admins) |
| **Entities** (Legal Entities, Pay groups, Live Schedules, Ops teams, Payroll providers) | **Yes** (full records + `Schedule approved`, except Draft Schedules) | Yes (`find_legal_entities`, `find_pay_dates`, etc.) | **Copies** (for counts/Live Pay dates) or **HTTP** (if Draft Schedules needed) |
| **Track** (Active/Overdue/Blocked Pay runs & Milestones) | **No** (ID-only Events) | **Yes** (`find_pay_runs`, `get_pay_run`) | **HTTP** (or expand Track Events to carry Pay run summary into a Copy) |
| **Time** (Balances, Accrual, Pending Leave requests, Team Leave, Missing Timesheets) | **Partial** (`Time off` record Events exist, but Balances/Accrual/Missing Timesheets are computed on read) | **Yes** for Leave (`get_my_time_off`, `find_leave_requests`, `find_team_leave`); **No** for Missing Timesheets | **HTTP** (for read-time computed Leave/Timesheet signals; avoids re-implementing Time's Policy engine in Home) |
| **Holidays** (Upcoming Holidays; Sync health / Licence errors) | **Yes** (`Sync finished` + Country-year snapshots) | **Yes** for upcoming Holidays (`find_holidays`); **No** for Sync health | **Copy** of `Sync finished` for Admin health; **HTTP** (or Time/Account) for upcoming Holidays (mind HolidayAPI purge rule, ADR 0093) |
| **Inbox** (Unread notifications / recent items) | No (lives in Novu) | No | **Direct browser Novu client** via `@poc/notifications` (link `Novu` to Home) |
| **Maintenance & Planned Maintenance** | No (lives in SSM) | No | **Direct SSM read** via `@poc/auth/maintenance` (Home already has IAM access) |
