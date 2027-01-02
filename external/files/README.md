# Files

Files is the fifth **External App**: a React Router App the Shell frames at `/files`, built, checked and deployed on its own ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). It’s where **Operations teams** exchange files with **Payroll providers**, **Accounts** and **Workers** ([the glossary](../../docs/glossary/files.md), ADRs 0109 to 0118). It offers two read-only [Tools](#tools), updates open pages via [Nudges](#copies-events-and-nudges-and-people), feeds Notifications to the Inbox, and runs an hourly job for [reminders](#reminders) and [retention](#when-things-end).

What every External App shares — setup, running it, database, outbox, checks and vendored `@poc/*` — is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Files’ own.

**Incident or operational request?** See [Files’ runbooks](../../docs/development/files-runbooks.md) (Misdelivery, erasure, Overseas basis, leavers) and [the `qa` release checklist](../../docs/development/files-qa-release.md).

## Code layout

Routes live in `app/routes.ts`, data access behind `createFilesData` (`app/data/files.server.ts`, invoked via `askFiles`), browser/server file inspection in `app/lib/file-check/`, local RustFS storage in `storage/`, and the local GuardDuty stand-in in `scanner/`.

## Access and visibility invariants

- **App gate**: `appGate` checks `can_view` on `app:files` via `FilesFga` (`app/lib/fga.server.ts`). Those who hold it are Administrators; every Worker and Account Owner, by one fixed tuple the platform’s deploy writes (`app:files#viewer_app@app:worker`); Payroll managers (`payroll_manager`, written by Account); and Operations team members (`operations_member`) and Payroll provider members (`payroll_provider_member`), both written by Entities. A Workforce manager, HR manager or HR team member isn’t let in for being one. It gives nobody a file: what each may see and send is a permission on the record ([ADR 0111](../../docs/adr/0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md)). When FGA doesn’t answer, Files returns 503, never Not permitted.
- **Staff vs Administrators** ([ADR 0109](../../docs/adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)): a Transfer is visible to members of the Operations team currently operating its Legal Entity and to Administrators, but reading its message, downloading files, sending, and managing File requests require `can_exchange_files` on that team — an Administrator doesn’t have it unless they’re a team member. Because a Legal Entity can switch teams mid-action, writes re-check team ownership under row lock (`asTeamsMove` / `checkTeam`). A Counterparty-sent Transfer is hidden from the team while Checking (visible to Administrators); a Refused one is visible.
- **Counterparties** ([ADR 0111](../../docs/adr/0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md)): `listOwnCounterparties` re-checks each Counterparty live against FGA (`can_exchange_files`, never `can_view`, so an Account Owner never sees their Workers’ files), revoking access on the next request after removal. Counterparties never see staff names, reasons, team changes, Transfers that never became Available (`available_at`), or that a Transfer is a Misdelivery (Recalled, Misdelivery and Erased Transfers expose only File kinds). Someone on both sides chooses a side per action, recorded on History and Downloads.
- **Hidden records and search**: `entriesOf` strips titles (`isHiddenFrom`) and unseen Transfers (`isSeenBy`) before searching, counting, or building filter options; keep SQL helpers `hiddenFrom`/`seenBy` in sync with `isHiddenFrom`/`isSeenBy`. Search terms are POSTed, never in the URL ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)), and file names are never searched.
- **Page titles**: always generic (“Transfer”, “Send files”) because the Shell forwards them.

## What Home reads

Home calls `GET /home` with [Home’s credential](../../packages/auth/README.md#homes-credential) via [`homeEndpoint`](../../packages/tools/README.md#what-home-reads) ([ADR 0108](../../docs/adr/0108-home-reads-copies-first-and-streams-only-what-another-app-must-work-out.md)). It returns **counts only** (`@poc/tools/files-home`, `app/data/home-counts.server.ts`), never titles, File kinds or names, matching the exact rules of To do and `/your-files`, and does not record callers in [`people`](#copies-events-and-nudges-and-people). It returns 503 if `HomeCredential` is empty: redeploy Files after the platform first publishes it.

## Sending and Overseas basis

- **Direct-to-S3 upload** ([ADR 0112](../../docs/adr/0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md)): `POST /transfers/uploads` validates sender/recipient/file first, returns a 15-minute PUT URL pinned to size, type and SHA-256 under a random key, plus a 12-hour **receipt** sealed with a key derived from the sign-in secret for that User alone. On Send, Files re-checks everything and verifies object presence via bucket **ListObjects** (not HeadObject, because the bucket policy denies Get/Head until tagged clean — which is why receipts carry type and checksum), then creates the Transfer as Checking in one transaction.
- **Limits & defaults**: 20 files per Transfer, 100 MB per file (`app/lib/file-formats.ts`); expiry date set on send from File kinds (`app/lib/file-kinds.ts`) in UK time; History never stores the message (since non-member Administrators read History); every non-production stage banners not to send real files.
- **Three-step staff review** ([ADR 0115](../../docs/adr/0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)): nothing pre-selected; `POST /transfers/review` lists FGA openers and warns (never blocks) on first send or a filename containing another Worker’s full name on the same Legal Entity.
- **Unassigned Counterparties**: a Counterparty Connected to no Legal Entity sends with no team; an Administrator assigns or moves its team (`giveTeam`). Transfers with a Legal Entity always follow whichever team operates it now.
- **Overseas basis** ([ADR 0118](../../docs/adr/0118-files-go-to-a-payroll-provider-outside-the-uk-only-while-its-overseas-basis-is-in-force.md)): non-UK Payroll providers (Internal or External) can be sent files and download what we sent only while an Overseas basis is in force (through the end of its review date in UK time, for the Country it was judged for). Checked live on send and download (`lacksOverseasBasis`), since nothing is announced when a review date passes. Not checked for Counterparty-to-us Transfers or Accounts/Workers abroad.

## Checking

`scanResultsHandler` (`app/data/scan-results.server.ts`) consumes GuardDuty answers and delayed checks from one queue (`FilesScanResults`). Messages may arrive twice, late or out of order, so each records its fact (`file_scans` keyed by S3 key, since scans start on upload before Send) and recomputes Transfer state under a row lock.

| GuardDuty answer                        | Outcome                             |
| --------------------------------------- | ----------------------------------- |
| `NO_THREATS_FOUND`                      | Clean                               |
| `THREATS_FOUND`                         | Refused, keeping the malware’s name |
| `UNSUPPORTED`, for `PASSWORD_PROTECTED` | Refused: password-protected         |
| `UNSUPPORTED`, for anything else        | Refused: couldn’t look inside it    |
| `FAILED` or `ACCESS_DENIED`             | No answer; scanned once more        |

- **Timings (`deployedTimes`, not configurable on deployed stages)**: Checking lasts at least 2 minutes; failed/unanswered files re-scan at 15 minutes; still-Checking Transfers are Refused at 30 minutes (later answers ignored). The first delayed check is scheduled in the Transfer’s creation transaction.
- **Becoming Available**: requires FGA to snapshot `transfer_openers`; FGA outages retry until 30 minutes.
- **Becoming Refused**: clears message, deletes all files (clean ones too), with delayed-check and [hourly job](#when-things-end) fallback.
- **Queue / DLQ gotcha**: GuardDuty publishes to the AWS account’s **default bus** (shared across stages), so each stage’s rule filters to its own bucket. Messages failing 5 times go to `FilesFailedScanResults` (kept 14 days). **Nothing raises an alarm when one does**: a Transfer whose last delayed check lands there stays Checking until redriven.

### Files’ own check

Once GuardDuty tags every file clean (so storage permits reading), `checkContents` (`app/lib/file-check/`) inspects headers for encrypted files (`password`), extension/content mismatches (`mismatch`), executables/scripts/macro files inside ZIPs (`program`), or malformed/oversized structures (`unreadable`). The send form runs the same check in the browser before upload.

- **Hostile-file limits**: reads at most 1 MB at a time, 128 MB total per file, at most 10,000 entries in a ZIP or old Office file, unpacks only `docx`/`xlsx` part lists up to 1 MB in memory. Reads over 2 minutes (`ownCheckLimit`) or read errors throw and retry until 30 minutes (never treated as a pass).
- **Quirks**: a PDF that opens without a password but restricts printing/editing is encrypted and refused. Nested ZIPs and legacy `xls`/`doc` macros are left to GuardDuty; CSV/text/XML over 2 MB is sampled in eight chunks.

### The stand-in scanner

Off deployed stages, `scanner/run.ts` runs beside the dev server (dev, Isolation, e2e), tagging files and calling the real handler. Triggers by content (never filename): [EICAR](https://www.eicar.org) → infected; first line `Scan: can't scan` → `UNSUPPORTED`; `Scan: failed` → `FAILED`; `Scan: no answer` → none; `Scan: failed then clean` → per-scan sequence; anything else → clean. Timings (`scanner/scanner.ts`): dev 10 s / 30 s / 60 s; e2e 2 s / 5 s / 10 s.

## Downloading

Downloads use a 60-second signed S3 link issued only **after** the `downloads` row commits ([ADR 0112](../../docs/adr/0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md), [ADR 0114](../../docs/adr/0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)): `downloadFile` checks FGA live, locks the Transfer against recall, checks `downloadRefusal` (including UK-time expiry regardless of stored status), inserts the Download, and signs the link on commit.

- The link works for anyone holding it, so it’s never shown, logged or stored; the page opens it in a hidden frame (`app/lib/use-download.ts`).
- `downloads` is insert-only for `files_app`; viewer IP (from CloudFront, absent locally) and browser are visible to Administrators only and cleared after 1 year. Refusals are server-logged only (`logsRefusedDownloads` runs before `appGate` to log gate refusals).
- **Looking someone up** (`/downloads`, Administrator-only): searches `people.known_emails` and historical `downloads` emails, then queries by Auth0 id. Emails are POSTed, never in the URL (since the Shell shares URLs with the Assistant and Trails, [ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)).

## Recalling, Mistakes and Misdeliveries

- **Recalling** ([ADR 0111](../../docs/adr/0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md), [ADR 0115](../../docs/adr/0115-a-misdelivery-hides-the-transfer-from-whoever-got-it-and-files-supplies-only-the-evidence-of-a-breach.md)): sending side (or Administrator for staff-sent) recalls Checking/Available Transfers under row lock, clearing the message, snapshotting openers, scheduling a 1-minute delayed-check fallback, and deleting files after commit (failure falls back to the delayed check and hourly job). Recall reason/note stay on the Transfer, never in History. A Reported Transfer cannot be recalled as no longer needed — the sender answers whether it was a mistake instead.
- **Mistakes and Misdeliveries**: receiving side reports (“This isn’t for us”), blocking its downloads (`reported_at` on Transfer so downloads lock it); sending side answers right or marks a Misdelivery (recalling if still open). A Transfer that ever became Available and is recalled for a mistake reason or marked later is a **Misdelivery** (`misdelivery_at`), hidden from its receiving side and excluded from File request answer counts.
- **Copy deletion tracking**: worked out from `downloads` by Auth0 id (survives email changes). `reachable` checks FGA live for leavers so Administrators can settle unreachable copies outside Files. All reports, answers, confirmations, settlements and `transfer_openers` snapshots are retained as evidence (requiring FGA to write).
- **Misdelivery timeline** (`/misdeliveries/:transferId/timeline`, Administrator-only): omits viewer IP/browser (which expire after 1 year and a saved file would outlast), sanitizes untrusted titles/filenames/notes so they can’t forge Files’ own lines, and makes no breach-reporting assessment.

## Erasing

An **Administrator** alone may Erase a Transfer (any side, any status) or a Completed/Cancelled File request’s title ([ADR 0113](../../docs/adr/0113-files-expire-in-30-or-90-days-an-administrator-may-erase-sooner-and-their-history-ends-after-six-years.md)).

- **Goes (including from History)**: title, message, filenames, all notes (recall, report, answer, Misdelivery, cannot-confirm, settlement), each file’s **SHA-256** (because it could prove a copy matches), and the files themselves.
- **Stays**: sides, sender, File kinds, sizes, formats, dates, Change authors, Downloads, openers, report/answer/confirmation/settlement actors, refusal reasons, **malware names** (scanner’s own), and `erase_reason` (staff-only, never in History).
- **`files_erasure` role** (`db/erasure-role.ts`, `FilesErasureDatabase`): connected only for Erase; the only role allowed to update History (`before`/`after` only), cannot delete or read messages/filenames/people (`db/roles.test.ts`). Any new column or History field that could hold personal data must be added to `erase`/`cleared`, granted to `files_erasure`, and covered by `erasing.test.ts`.
- Erased Transfers stay visible as Erased only to sides that had seen them (`isSeenBy`, via `erased_from`), can still be marked a Misdelivery, and no longer count as File request answers. A File request and its answering Transfers are erased separately.

## When things end

`FilesHourlyJob` (`db/hourly-job.ts`, `infra/hourly-job.ts`) runs at `:05` every hour on deployed stages ([ADR 0113](../../docs/adr/0113-files-expire-in-30-or-90-days-an-administrator-may-erase-sooner-and-their-history-ends-after-six-years.md)):

1. Sends due [reminders](#reminders) (as `files_app`).
2. Expires Available Transfers past their expiry date in UK time (System Change, clears message; downloads already stopped at midnight UK time).
3. Deletes files left on any ended Transfer (`Expired`, or `Refused`/`Recalled`/`Erased` whose immediate delete failed).
4. Deletes orphaned uploads over 24 hours old (receipts last 12 hours), touching only `isFileKey` keys so GuardDuty objects stay untouched.
5. Clears Download IP and browser after 1 year (UK time).
6. Deletes Transfer records (and all child rows + History) 6 years after send, and Completed/Cancelled File requests 6 years after close (Open ones never expire).
7. Drains the outbox (as `files_app`).

- **Idempotent & isolated**: each record is processed individually under lock; one failure doesn’t block others, and the run fails at the end so it’s visible. Files always delete before their DB record.
- **`files_retention` role** (`db/retention-role.ts`, `FilesRetentionDatabase`): the only role that may delete records, never linked to the web server, cannot read titles/messages/filenames/people or update History (`db/roles.test.ts`). Any new table referencing Transfers or File requests must be added to `deleteTransferRecords`/`deleteFileRequestRecords` and granted to `files_retention`.
- **By hand**: `npm run hourly-job` (or `npm run hourly-job -- 2033-01-05`) runs locally against the local DB/bucket (`sst dev` never runs it). Requires `npm run db:migrate` and `npm run fga:dev`.

## Reminders

`FilesHourlyJob` announces five reminders, each once, marking the record in the same transaction (no Change, [ADR 0116](../../docs/adr/0116-files-tells-each-person-by-email-unless-they-turn-it-off-never-a-title-and-a-possible-breach-always.md), [ADR 0074](../../docs/adr/0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)):

| Event                        | Window                                                          | Mark                                  |
| ---------------------------- | --------------------------------------------------------------- | ------------------------------------- |
| `File request due soon`      | 2 days before due date until due date (unanswered, not moved)   | `file_requests.due_soon_reminded_for` |
| `File request overdue`       | Day after due date until 7 days late (Open)                     | `file_requests.overdue_reminded_for`  |
| `Transfer expiring`          | 7 days before last day until last day (uncollected, unreported) | `transfers.expiry_reminded_at`        |
| `Transfer report unanswered` | 24 hours after Reported until 7 days late                       | `transfer_reports.reminded_at`        |
| `Copies unanswered`          | 2 days after asked until 7 days late (reachable non-responders) | `transfers.copies_reminded_at`        |

File request marks store the due date so moving the due date re-arms them. `cannotConfirm`, settled, and unreachable leavers aren’t reminded; if FGA is unavailable, that Misdelivery waits for the next run.

## File requests

Asking, editing (Open only), completing and cancelling require Operations team membership (`can_exchange_files`), never Administrator alone. Overseas basis isn’t checked when asking (only when sending). Answering (`/your-files/send?request=…`) takes Counterparty/Legal Entity/File kinds from the request under row lock, allows Archived Counterparties/Legal Entities or former Payroll providers to still answer ([ADR 0111](../../docs/adr/0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md)), and never auto-completes the request.

## Tools

Two read-only Tools (`app/tools/`, [ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md), [The Assistant’s Tools](../../docs/external-apps.md#the-assistants-tools)): `find_transfers` and `find_file_requests`.

- **Strict redaction**: never return titles, messages, filenames, reasons, notes, actors, download links, or whether a Transfer is a Misdelivery. To prevent leaking Misdeliveries indirectly, `find_transfers` omits Legal Entity on Recalled/Expired/Erased Counterparty-received Transfers, and `find_file_requests`’s `answersLeft` counts by status alone (so an Expired Transfer later marked a Misdelivery still counts). Any new field or filter must pass `find-transfers.test.ts`’s before/after Misdelivery comparison.
- After changing a Tool, run `npx vitest run app/tools/committed.test.ts -u` and update `app/tools/examples.json`. Run by hand with `npm run tool -- find_transfers '{"direction":"received"}' --as alice@example.com`.

## Storage

Local dev, Isolation, `npm test` and e2e use [RustFS](https://rustfs.com) (`storage/compose.yaml`, Compose project `poc-files-storage`, port 9186; started by `npm run dev`’s `Storage` pane, or `npm run storage:up` / `npm run storage:down`). Buckets: `files` (dev/Isolation), `files-e2e` (e2e), `files-test-…` (per-test-file, dropped after). `storage/bucket.ts` denies reading untagged objects except by the stand-in scanner’s user agent; re-run `npm run storage:up` if the scanner gets Access Denied on an old bucket.

### On a deployed stage

`infra/storage.ts` creates a private S3 bucket (`FilesBucket`), KMS key (`FilesKey`), and GuardDuty malware plan ([ADR 0112](../../docs/adr/0112-files-go-straight-to-s3-are-scanned-by-guardduty-and-refused-when-they-cant-be-read.md)). Personal stages have none of these.

- **Policy (`deployedBucketPolicy`)**: denies non-HTTPS, denies reading any object GuardDuty hasn’t tagged clean, and denies tagging by anyone except GuardDuty’s role. No versioning, Object Lock or backups; a 95-day lifecycle rule cleans up anything missed. `FilesStorage` grants nothing — each Lambda gets minimal permissions in `infra/storage-access.ts`.
- **Kill switch**: disabling `FilesKey` cuts off all file access immediately; re-enabling restores it.
- **`FILES_SCANNER=off`** in `.env.<stage>` omits only the GuardDuty plan (useful when deploying without `iam:PassRole` to `malware-protection-plan.guardduty.amazonaws.com`). Objects are never tagged clean and all Transfers are Refused after 30 minutes. Production refuses to deploy with it.
- **Production**: retains `FilesBucket` and `FilesKey` on stage removal (non-prod deletes them with all files — never put real files on non-prod), and adds `FilesTrail` (`infra/trail.ts`), CloudTrail data events in a bucket with a **1-year Object Lock** that nobody can empty or delete early ([ADR 0114](../../docs/adr/0114-every-download-is-recorded-apart-from-history-or-refused-and-cloudtrail-watches-the-bucket.md)).

### Checking a deployed stage’s storage

`npx sst shell --stage qa -- npm run storage:check` (`storage/check.ts`, `qa` only — refuses production) tests real S3 signed uploads, GuardDuty scans (including 100 MB, EICAR, and `strong` passwords — GuardDuty tries common passwords so `protected` fixtures may pass), re-scans, bucket policy, KMS and event routing. Run before initial release and after any change to `infra/storage.ts`, `infra/scan-results.ts`, `storage/bucket.ts`, signing, formats/limits, or the AWS provider. Files must not be under Maintenance; warn whoever monitors account-wide GuardDuty findings before running EICAR. Because it signs/reads as your IAM user, follow up with a browser send/download test to verify Lambda IAM roles.

## Copies, Events and Nudges, and People

- **Copies**: `FilesSubscriber` hears `poc.worker`, `poc.account`, `poc.entities` and `poc.settings` into six foreign-key-free Copy tables (see `db/types.ts`), highest `version` wins. Emails are kept only to clear `list_cache` (FGA alone decides access); `announced` Events clear nothing. An Event omitting `overseasBasis` stores none (fail-closed).
- **An Operations team’s Team kind** decides whether it can send, ask or be given a Transfer: only a Payroll team can ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)). An Event without one never overwrites a kind held; a team never announced with one counts as Payroll, so run Entities’ `npm run announce` after deploying to a stage that already held teams.
- **Events and Nudges** ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md), [ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)): outboxed Events (`app/data/files-events.server.ts`, shapes in [`@poc/events`](../../packages/events/README.md#files-events)) never carry titles, messages, filenames, File kinds, reasons or notes (`files-events.test.ts` and `reminders.test.ts` enforce this). Only `Transfer became a Misdelivery` (Administrators) and `Copies to delete` imply a Misdelivery. `Transfer erased` reads metadata as `files_app` before `files_erasure` writes it. Open pages subscribe to `{ kind: "transfer" | "file-request", id }` Nudges (except `/downloads`, and the forms that send, ask and edit a File request).
- **`people`**: tracks each User who passes `appGate` (not Tool calls, since External agent credentials omit names) by Auth0 id with `known_emails`. Settings’ `Email changed` updates existing rows by confirmation timestamp and clears both emails’ `list_cache`; stale Sessions carrying the previous email never roll it back.

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with slug `files`, SST app `poc-files`, deploy client `poc-files-deploy`, FGA client `files` (`FgaFilesClientId`, `FgaFilesClientSecret`), and dev port 5186.

Beyond the shared resources, Files deploys `FilesSubscriber`, `FilesOutboxSweep`, `FilesHourlyJob`, `FilesScanResultsSubscriber` (all four listed in the platform’s `infra/writers.ts`), and [storage](#on-a-deployed-stage). Everything that drains the outbox links `platformBus()` (`events:PutEvents` only; `FilesSubscriber` does not); the site also links `platformLinks({ nudges: true })`.

## Running it

[Shell mode](../../docs/external-apps.md#shell-mode) and [Isolation](../../docs/external-apps.md#isolation) (`npm run dev:isolated`, `http://files.poc.localhost:5186`) run as for every External App. After Docker restarts, run `npm run storage:up` as well as `npm run db:up`. To send in dev/Isolation, add yourself to an Operations team in Entities; To see a Counterparty’s page, sign in as a seeded Worker, Account Owner or Payroll manager (`paulagrant@recipher.co.uk`): the `dev` store shows Files to them once `npm run fga:dev` and `npm run db:migrate` have run in the platform’s checkout since Files was opened to them.

## Per stage

1. Create `poc-files-deploy` and the `files` FGA client and set their five secrets.
2. Deploy the platform (with Files’ Admission and the S3 VPC endpoint in `infra/vpc.ts`), then Files. The platform’s deploy shows Files to Workers, Account Owners and Payroll managers at once, so on a new stage it won’t load for them until Files is up.
3. Once all of Files’ Lambdas are up, run Account’s, Worker’s and Entities’ `npm run announce` to fill Copies.
4. On `qa`, run [`npm run storage:check`](#checking-a-deployed-stages-storage) and follow [the `qa` release checklist](../../docs/development/files-qa-release.md).

**Removing a stage**: remove Files before the platform (cluster sits in platform subnets).

## The database

Laid out as [every External App’s](../../docs/external-apps.md#the-database) (see `db/types.ts`). Three roles: `files_app` (deletes only from `outbox`; insert-only on History and breach evidence), `files_retention` ([When things end](#when-things-end)), and `files_erasure` ([Erasing](#erasing)) — all pinned by `db/roles.test.ts`. Rotate `files_retention` or `files_erasure` passwords by bumping `rotation` in `infra/database.ts`.

Locally (`localSeed`), the seed writes Copies at `version` 0 (so any Event overwrites them) plus sample Transfers and File requests in every status; tests use `testSeed` (Copies only). Deployed stages seed nothing. Seeded non-UK Overseas bases are Files’ own (Entities seeds none), so once Entities’ Events arrive you must record a basis in Entities.

## Maintenance

Honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): pages return 503, `FilesOutboxSweep` and `FilesHourlyJob` skip, and `FilesSubscriber` and `FilesScanResultsSubscriber` pause. Transfers sent during or just before Maintenance stay Checking and may be Refused if Maintenance exceeds 30 minutes.

## Checks

Run [every External App’s checks](../../docs/external-apps.md#checks) from `external/files/`. Send tests require real or `app/test/made-up.ts` files matching their extensions (see `app/test/files/README.md`).

### e2e

Runs as [every External App’s](../../docs/external-apps.md#e2e) does, taking `poc-e2e.lock` (one run per machine):

- **Servers**: stub at `https://localhost:5389`, Files at `http://files.poc.localhost:5388`.
- **Database, bucket, FGA**: `files_e2e` (`localSeed`), `files-e2e` bucket and FGA store (`e2e/fga.ts` grants access to `oliver`, `paula`, `pat`), local MQTT broker on the stub for Nudges.
- **Users** (`e2e/config.ts`): `alice` (Admin, no team, default), `olivia` (UK & NL Payroll Teams), `oliver` (Worker), `paula` (Payroll manager), `pat` (Liffey Payroll Bureau member), `will` (refused). Only `send.spec.ts` sends to a Worker (`e2e/send.ts`), keeping Oliver Bennett’s first-send warning deterministic.
