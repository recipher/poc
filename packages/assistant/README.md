# @poc/assistant

The **Assistant**: the panel a User talks to from the Shell, and the server side behind the Shell’s `/assistant/*` routes ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)). The Shell keeps only thin route modules (`packages/shell/app/routes/assistant-*.ts`) wired in `packages/shell/app/lib/assistant.server.ts`, and places the panel in its layout. Vocabulary is the Assistant glossary’s (`docs/glossary/assistant.md`): “Claude” appears only in code that talks to the model.

## Code

`package.json`’s `exports` name the entry points. `@poc/assistant/infra` imports nothing so `infra/` can import it, and its `AssistantEnvironment` (`src/infra.ts`) is the one place each `ASSISTANT_*` variable and its default are documented.

The Shell header’s button is `@poc/chrome`’s `AssistantButton`, so an Isolated App’s Shell header draws it inert without depending on this package.

## The table

One DynamoDB table (`src/infra.ts`, `src/server/store.ts`), keyed as ADR 0040 sets out:

- **Partitioning and transactions**: Conversations live under `USER#<sub>`; messages, tool calls and Proposals all live under `CONV#<id>` so deleting or expiring a Conversation removes everything with it. Writes to a Conversation check that its row still exists in a transaction, so a reply racing a delete keeps nothing more, ends `failed`, and leaves no orphans.
- **Ordering and indexing**: only Conversations have `updated`, so the `byUpdated` GSI lists a User’s Conversations and nothing else. Messages use monotonic ULIDs from the route’s clock so they read back in order even under a fixed clock.
- **90-day retention** ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)): the store treats a Conversation older than 90 days since `updated` as gone immediately (routes answer 404, panel clears to a new Conversation). The daily `AssistantExpiry` job (`src/server/expiry.ts`, `infra/assistant.ts`) deletes it at least an hour past 90 days after re-reading it to confirm it wasn’t used since; it skips under Maintenance and doesn’t run under `sst dev`.
- **Lazy TTL**: DynamoDB’s TTL deletes expired items late, so the store treats an in-flight marker (`REPLYING`) past `expiresAt` as gone itself. Daily limit counters (`DAY#<YYYY-MM-DD>`, UTC) expire by TTL a day after the day ends.
- **Impersonation**: the owner is always the effective User’s `sub` (the Impersonated User during an Impersonation); the Impersonator’s `sub` is recorded on User messages and Proposals they send.

## The reply route

From another origin, a signed-in POST or DELETE to any of the Assistant’s endpoints is refused first by the Shell’s sign-in, with its own 403 page ([Sessions](../auth/README.md#sessions)). Each endpoint’s own 403 for it, a JSON `{ error }`, is a second defence.

`POST /assistant/replies` (`src/server/replies.ts`):

- **Refuses before calling the model** (origin, invalid/too-long input, Daily limit, missing Conversation, Conversation cap, or another reply in flight). One reply in flight per User is enforced by a conditional write on the in-flight marker, cleared when the reply is saved however it ended.
- **How a reply ends**: `complete`; `stopped` (stop flag checked every second); `timed out` at 90% of `timeoutMs` (120 s), leaving time to save before Lambda gives up; or `failed` (model error, or cut off / malformed mid-tool-call). The route stops waiting on the model as soon as it’s aborted, even if the model is slow to honour the signal.
- **Try again** (`retry: true`) replies again to the last User message without saving it again, when the last reply failed, timed out, or had an App that didn’t answer (unless Maintenance was the only cause). The new reply replaces the old one in model history and transcripts while keeping the old one stored. Failed, timed-out and empty replies are also omitted from model history.
- **Prompt caching and dates**: `src/server/prompt.ts` is one fixed text for both models with nothing User-specific so it stays cached. Each User turn is prefixed with the User’s date (computed from `created` in the browser’s `timeZone`, falling back to `UTC`, never naming the zone to the model) and Location.
- **Saves the User’s message first**, streams SSE (`src/sse.ts`), and saves the reply once at the end with its model id and summed usage, adding its per-call cost to the User’s Daily limit whatever the end reason.
- **Ignores a client disconnect.** The model runs in a promise the response doesn’t own and writes to a cancelled stream are dropped, so the reply runs on and is saved. SST’s Lambda gives the request no abort signal anyway.

## Tools

The Assistant answers from Apps’ records through **Tools**, called over HTTP by the Shell’s server as the signed-in User ([ADR 0092](../../docs/adr/0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md), [`@poc/tools`](../tools/README.md)). The Shell passes Apps flagged `tools: true` in `@poc/chrome`’s `apps` list; without `tools`, a reply looks nothing up.

- **Gathering** (`src/server/tools.ts`): each reply gathers lists via `@poc/tools/gather` ([Gathering the lists](../tools/README.md#gathering-the-lists)). No App’s Tool may take the name of the Shell’s own `open_page`. A Tool that doesn’t declare whether it reads counts as one that acts (propose-only). Bedrock’s strict mode is off. A list that arrives after the gather wait is kept for the next reply (on Lambda, only while the invocation is still alive).
- **Execution** (`src/server/reply-loop.ts`, `src/server/tool-calls.ts`): each call gets a per-call signed credential (`@poc/auth`’s `credentialFor`). Calls the Shell answers itself (past cap, App unavailable/omitted, unknown Tool) are logged and not stored. A 404 forces re-listing that App on the next reply.
- **When an App can’t answer**: each call waits `toolCallWaitMs` (20 s) with no retry inside a reply. Once an App fails, is in Maintenance, or answers 403, the Shell short-circuits every later call to it in that reply without calling it or storing anything. The reply still ends `complete` with failing Apps recorded in `unanswered` (403, 404 and refusals are not `unanswered`). A 401 ends the reply `failed` after the current turn’s in-flight calls finish and are stored.
- **Access revoked / unavailable lists**: an App answering 403 to listing has none of its Tools offered (even if cached for another User) and the model is told the User has no access. Within the 5-minute list cache, newly revoked access surfaces on the first call’s 403.
- **Replay window** (`src/server/history.ts`): tool calls replay to the model for 24 hours after they were fetched (under their stored ids, since model ids repeat) so follow-ups can use returned ids; afterwards only text replays so lookups run afresh under current records and permissions. Calls to Tools not offered in the current reply are omitted (Bedrock rejects tool blocks without the Tool), except 403 refusals and Proposals, which are summarised in text lines in the Shell’s words alone. Thinking is never replayed.
- **Legacy Sessions with no ID token** can’t be proved to any App ([ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)) and receive a canned sign-in-again reply with no model or App called and nothing spent. Where the Shell has no signing key at all, replies run without Tools.
- **Links allow-list** (`src/server/links.ts`): a link in a reply is clickable only if its exact Shell path is in the server’s allowed list — recomputed per load from the User’s current `navigation`, Conversation Locations, and links returned by Tools or confirmed Proposals (filtered to Apps still in `navigation`). Unallowed links render as plain text, and bare or inline-code allowed paths auto-link (never in fenced code blocks or at the trailing edge of a streaming reply).
- **`open_page`** (`src/server/open-page.ts`): the Shell’s own read-only Tool, offered whenever `navigation` is provided, limited to one allowed navigation per reply (App roots or Tool-returned links, never Locations). It isn’t logged, stored, replayed, or listed in the reply’s Apps. Only the tab whose stream is attached navigates (never on reload, on a Bridged Shell, or after switching Conversations).
- **Logs**: one line of JSON per tool call (`ToolCallLog`), never logging inputs or results.
- **In Isolation** the panel is disabled, so no reply is asked for and no tool endpoint called.

## Proposals

The Assistant never acts on its own ([ADR 0094](../../docs/adr/0094-an-action-is-proposed-by-its-app-held-by-the-shell-and-done-once-on-the-users-confirm.md)). A Tool that acts has `propose` and `do` halves ([`@poc/tools`](../tools/README.md#a-tool)), and **nothing in a reply ever asks an App to `do`**: every model call to an acting Tool sends `step: "propose"`. Only the User’s [Confirm](#confirm) asks for `do`.

- **Proposing**: the App validates without writing and returns its `action`, summary and fingerprint. The Shell stores the Proposal (`to confirm`), streams a `proposal` event, and tells the model only that a card waits — never the App’s summary. A reply makes at most one Proposal; a second acting call is answered by the Shell without calling an App unless the first produced no Proposal.
- **Validity** (`src/server/proposals.ts`): a Proposal waits only while its reply is the Conversation’s last `complete` message, within `proposalMinutes`, in the same Session (`sid`) and Impersonator context. The next message or Try again also marks waiting Proposals `out of date` via conditional write.
- **Cancel** (`POST /assistant/proposals/cancel`) conditionally moves a still-confirmable Proposal to `cancelled` (same Session, never by an Impersonator of its User) without calling the App.
- **Replay**: later replies are told what became of a Proposal (cancelled, out of date, or Confirm’s outcome with the Tool’s result), never the App’s summary.

### Confirm

`POST /assistant/proposals/confirm` is the only path by which the Shell asks an App to `do` anything.

- **No model call**: costs nothing, doesn’t count against the Daily limit, and works after the limit is reached. Only a Proposal that still waits for the request’s Session is executed.
- **Done once, by two guards**: the Shell conditionally moves the Proposal to `asking` (preventing double-click or two-tab races) and sends the Proposal’s id as the idempotency `key`, which the App stores with its write ([`@poc/tools`](../tools/README.md#the-keys-table)).
- **What runs is what was shown**: the App receives the stored input and fingerprint; if what it would do has changed, it does nothing and the card becomes `out of date` (`changed`).
- **Timeouts and `unknown`**: Confirm waits `toolCallWaitMs`; a Proposal `asking` longer than `askingSeconds` reads `unknown` (server died or answer lost). Late answers after a newer Confirm change nothing.
- **“Not done” is never guessed**: only the App’s own structured refusal or pre-execution error (Maintenance, FGA silence, 403, 404, 401, or its own `unavailable` 503 envelope — which `@poc/tools` never sends once `do` begins) becomes `not done`. Anything else (including an upstream 503) is `unknown`. Once `unknown`, a Try again rejected before the App checks its key stays `unknown`; an App’s own refusal or `changed` comes after checking the key and stands.
- **Only the Tool’s own `refuse("…")` text is shown** on the card; other refusals show a generic unavailability message.
- **Try again** resends the same Confirm (same `key`), offered only when retrying could help and the Proposal would still wait. A reply whose Proposal Confirm has attempted (`asking`, `done` or `unknown`) can’t have its reply retried.
- **Logged, not stored as a tool call**: Confirm logs a `ToolCallLog` and records its outcome on the Proposal; links in its result join the Conversation’s allowed links.

## The Conversations routes

For the effective User (`src/server/conversations.ts`):

- **`GET /assistant/conversations`** returns the list (via `byUpdated`) plus `dailyLimit`, `deletable` (false during Impersonation) and `replyingId`; the panel reads Daily limit from here rather than a separate route.
- **`GET /assistant/conversations/:id`** returns messages oldest first with only panel-safe fields (never Impersonator, model, usage or raw tool calls). GETs skip `Origin` checks because CORS prevents cross-origin reads.
- **`DELETE /assistant/conversations/:id`** deletes the Conversation row before its partition items so a racing reply gets 404 rather than writing into it. Refused during Impersonation, from another origin, or while a reply is in flight; deleting frees no Daily limit.

## Limits

Set per stage via the Shell’s environment; the panel only ever sees percentage used and reset time, never money. Inside a reply (`src/server/bounds.ts`, `src/server/tool-calls.ts`):

- **At most 10 tool calls per reply** (each parallel call and refused try counts; excess calls in a turn are answered by the Shell as past-cap, logged and not stored, and the model gets one final call to answer in text).
- **16 KB per tool result** (`@poc/tools`’ `resultLimitBytes`, UTF-8 bytes of JSON); oversized results are refused to the model, logged as `too_large` and not stored.
- **Daily limit checked after every model call that asks for a Tool**: at the limit no Tool runs and the reply ends `complete`, so a User overshoots by at most one model call.
- **Conversation cap is the last model call’s input** (cached tokens included), never the sum across calls in a reply.
- **4,096 output tokens per model call** (thinking included): cut off mid-text ends `complete` with `cutOff`; cut off mid-tool-call or with invalid JSON ends `failed` with no Tool run.
- **Timeout**: 90% of 120 s across both model calls and tool calls.
- **Interrupted replies** charge real usage for finished model calls and estimate any in-flight call (`src/server/usage.ts`) at ~2 characters per token.
- **Thinking**: adaptive at `low` effort on both models, set explicitly (without the field they think anyway), billed as output, passed back within a reply and never stored.
- **Price table**: `src/server/limits.ts` (including Haiku’s long-context rate).

## Testing

- **Server tests** (`src/server/*.test.ts`, Node) call route factories directly against DynamoDB Local (`localTable()` creates a fresh table per file, deleted after; `npm test` needs Docker), with `fakeModel()` (text, step lists, or e2e `call <tool> <json>` directives) and `@poc/tools/testing`’s `fakeAppTools`.
- **Panel tests** (`src/panel/*.test.tsx`, jsdom) render `useAssistantPanel` with `AssistantButton` and a stubbed SSE `fetch`.
- **e2e** (`packages/e2e/tests/assistant.spec.ts`) runs the Shell on DynamoDB Local and the slowed fake model against real Worker and Account endpoints ([`packages/e2e/README.md`](../e2e/README.md#the-assistant)).
- **Nothing in `npm test` calls Bedrock**: `bedrock-model.test.ts` feeds canned ConverseStream events; real Bedrock behaviour is checked via `npm run assistant:checks` and on a personal stage.

## Live checks

`npm run assistant:checks`, from the root, verifies that both real models still pick the right Tool and report answers truthfully. It is a script (`src/checks/main.ts`), not a Vitest project: `npm test` and CI never run it, because it calls Bedrock with your AWS credentials and costs about $2 a full run (mostly Sonnet).

- **When to run it**: any PR changing the prompt, a Tool’s description or `note`, or a model id pastes the printed summary. Narrow with `-- --app worker` (enough for a single Tool’s description or `note`) or `-- --model haiku`; prompt or model id changes rerun everything.
- **What runs**: the real prompt, reply action and Bedrock models via the account’s `poc-assistant-haiku` and `poc-assistant-sonnet` profiles ([Made by hand](#made-by-hand)), in memory with no table or Daily limit.
- **Committed Tool fixtures**: each App commits `tools.json` and `examples.json` ([`@poc/tools`’ README](../tools/README.md#what-an-app-commits-for-the-live-checks)), registered in `src/checks/apps.ts`. The checks import nothing from Apps, validate tool inputs against the committed schemas, and answer acting Tools with a stand-in Proposal unless the case writes a refusal.
- **Cases and judging** (`src/checks/cases.ts`): run on fixed dates, judged in order of preference by tool calls, required/forbidden patterns (and allowed-links checks), then a yes/no Sonnet judge (verified first against a known-pass and known-fail reply; exit code 2 if the judge misreads either). A new prompt rule arrives with its case.
- **3-in-3 pass rule**: every case runs 3 times on each model; 2 in 3 is a failure. Fix the prompt, Tool description or `note` — never rerun until it passes; a rule a model can’t keep 3/3 belongs in the server or panel, or is dropped. No committed baseline or known-failures list.
- **Hostile records** print in their own block as a measure, never a gate: every security guarantee is enforced by the server or panel.
- **Transcripts** are written per run under `packages/assistant/.live-checks/` (gitignored).

## By hand on `qa`

After a deploy that changes what the Assistant can answer, ask it each of these on `qa`:

- [ ] As an Administrator, “How many Workers are in the Brightside Homes Account?” answers 6, with “From Account and Worker” beneath the reply.
- [ ] As an Administrator, “What does Kenji Watanabe do?” answers Electrician, with a link to his page; “How many Workers are in each Country?” gives a count for each Country, the United Kingdom’s 6 first; “Who runs Brightside Homes?” names its Owner, tomhughes@recipher.co.uk.
- [ ] As an Administrator, “When is the next public holiday in Colombia?” answers a real Colombian Holiday, the next one from today, with “From Holidays” beneath the reply and a link to the Holiday. It needs Colombia’s year Synced on `qa`. Asked again as a User who isn’t an Administrator, it answers the same with no link, while `/holidays` stays Not found for them.
- [ ] As an Administrator, “Which Legal Entities does Brightside Homes have?” answers Brightside Homes, Inc., with “Legal Entities” among the Apps beneath the reply, and a link that opens it.
- [ ] As a User who owns a Worker under their own email (set up once: an Administrator adds a Worker with that User’s email in Worker), “How much annual leave do I have left?” answers what their Balance in My time off says, with “From Time” beneath the reply, and “Which days am I working next week?” gives next week’s dates and their Working days. As an Administrator who owns no Worker, the first says they have no Worker of their own.
- [ ] As an Account Owner or a Workforce manager with Workers on their Account, “Who in my team is off next week?” and “What’s waiting for me to decide?” answer what Team shows of Leave, each saying it covers Leave only, with “From Time” beneath the reply; a Worker’s sickness or parental leave that Team shows is in neither. “How much annual leave does <a Worker of theirs> have left?” answers their Balance in Team. “Approve <that Worker>’s request” is answered with the request’s link into Team, and nothing is decided. As a User who is nobody’s Approver, the first says so.
- [ ] As an Administrator, “Have any files arrived from Northgate Payroll Services?” answers what Everything in Files shows as received from it, by File kind and date, each linked to its page, with “From Files” beneath the reply. “What are they called?” is answered that it can’t see titles. “Which files are people late in sending us?” names the overdue File requests.
- [ ] As the User who owns a Worker, “I would like to request 2 days of annual leave next week” looks up what’s left and next week’s Working days, then either asks which two days or, where only two are free, puts a card under the reply, “Request Leave · Time”, with Time’s summary of the Type, the days and what they leave, and says nothing was requested yet. Confirm turns it to Requested, “See it in Time” opens the request in My time off, and it’s there as Requested by them, with their Approver told as for the form. “Did that go through?” is then answered yes; asked before Confirm, no. A request for more than is left is still proposed, with a warning on the card; one over days already off gets no card and Time’s reason. Asking for parental leave gets a link to My time off, and no card.

## Running locally

DynamoDB Local is a service in `@poc/db`’s Compose file on port 8100 (`DYNAMODB_PORT`), started by `npm run db:up`. In e2e the Shell gets `infra/local-assistant.ts`’s environment (DynamoDB Local + fake model) and creates the table on first use.

Under `sst dev`, as on a deployed stage, the Shell gets `infra/assistant.ts`’s environment: the stage’s `AssistantTable` and Claude on Bedrock through the stage’s profile, called with your credentials (real spend, within the Daily limit).

## On a stage

`infra/assistant.ts` declares the table and the `Assistant` link (table permissions + `bedrock:InvokeModelWithResponseStream` on the stage’s profile and its foundation models). Stage models and limits come from `assistantStage` in `src/infra.ts`:

| Stage            | Model      | Profile                | Daily limit |
| ---------------- | ---------- | ---------------------- | ----------- |
| production       | Sonnet 5.5 | `poc-assistant-sonnet` | $1.00       |
| `qa`             | Sonnet 5.5 | `poc-assistant-sonnet` | $1.00       |
| a personal stage | Haiku 5.5  | `poc-assistant-haiku`  | $0.25       |

## Made by hand

Once per AWS account, before a stage’s first deploy with the Assistant (its deploy fails until its profile exists). All in `eu-west-2`.

- [ ] **Model access**: Claude Haiku 5.5 (and, in production’s and `qa`’s accounts, Sonnet 5.5) is enabled in Bedrock, with Anthropic’s first-use form submitted.
- [ ] **`poc-assistant-haiku`** (for personal stages), copied from the `eu.` system profile:
  ```sh
  aws bedrock list-inference-profiles --region eu-west-2 --type-equals SYSTEM_DEFINED \
    --query "inferenceProfileSummaries[?starts_with(inferenceProfileId, 'eu.anthropic.claude-haiku-5-5')].inferenceProfileArn"
  aws bedrock create-inference-profile --region eu-west-2 \
    --inference-profile-name poc-assistant-haiku \
    --model-source copyFrom=<the eu. Haiku profile's ARN> \
    --tags key=poc:assistant,value=haiku
  ```
- [ ] **`poc-assistant-sonnet`** (for production and `qa`), the same from the `eu.` Sonnet 5.5 profile, tagged `key=poc:assistant,value=sonnet`.
- [ ] **The `poc:assistant` cost allocation tag** is activated in Billing (shows up to a day after tagged spend appears), so Budgets can filter on it.
- [ ] **Two email-only Budgets alerts**, monthly cost budgets on actual spend:
  - $50 on all Assistant spend: filter on tag `poc:assistant`, values `haiku` and `sonnet`;
  - $10 on the Haiku profile: filter on tag `poc:assistant`, value `haiku`.

## Erasing a User

When a User asks to be erased, `npm run erase` deletes everything they own and every message they sent as an Impersonator in another User’s Conversation, along with replies to those messages, their tool calls and any Proposal (`src/server/erase.ts`, `scripts/erase.ts`). The rest of that Conversation stays.

Impersonator messages are found by scanning the table (no index runs from Impersonator to messages). The Shell may not scan, so the script runs with your AWS credentials (`dynamodb:Scan`, `Query`, `GetItem`, `UpdateItem`, `BatchWriteItem`). **Invariant**: anything a reply stores beside itself must carry `replyId` so erasure finds and deletes it with the reply.

Run from the repository root, once per stage the User used:

1. **Find the User’s `sub`** in Auth0 (`user_id`, e.g. `auth0|64f0c1…`) before deleting them from Auth0 — the table is keyed by `sub`, never email ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)), and the script refuses emails. A User with multiple sign-in methods has a `sub` for each: erase each.
2. **Confirm they can no longer sign in** (blocked or deleted in Auth0) so no new message arrives after erasure.
3. **Find the stage’s table** (`ASSISTANT_TABLE`):
   ```sh
   aws dynamodb list-tables --region eu-west-2 \
     --query "TableNames[?contains(@, '-<stage>-AssistantTable')]"
   ```
4. **Dry run** (quote `sub` for its `|`):
   ```sh
   AWS_REGION=eu-west-2 npm run erase -w @poc/assistant -- '<sub>' --table <table> --dry-run
   ```
   Verify counts match expectations (all zeros may mean the wrong `sub` or table).
5. **Erase** (same command without `--dry-run`; prompts you to type `erase`).
6. **Run again** until every count is 0 (catches anything a stopped run or in-flight reply left).
7. **Note backup expiry**: on `qa` and production, PITR keeps deleted items for up to 35 days (restorable only as a new table); erasure is complete 35 days after the run. Personal stages have no PITR, so erasure is immediate.

Locally, against DynamoDB Local, add `--endpoint http://localhost:8100`.

## Licence lapsed

If the HolidayAPI licence lapses, its terms require deleting everything taken from it — including Conversations that hold Holidays data in replies, tool calls or Proposals ([ADR 0093](../../docs/adr/0093-an-administrators-only-app-answers-every-user-through-a-relation-in-fga-and-a-lapsed-licence-deletes-the-conversations-that-carried-holidays.md#the-licence)). `npm run licence-lapsed` scans the table and deletes every Conversation containing a tool call marked `carriesHolidays` (`src/server/holidays-licence.ts`, `scripts/licence-lapsed.ts`). It needs your AWS credentials (`dynamodb:Scan`, `Query`, `BatchWriteItem`) because the Shell may not scan.

**Only marked tool calls are found**: any call stored by a build before `carriesHolidays` existed won’t be matched and must be cleared another way (e.g. recreating the table on a personal stage).

This is a step of [Holidays’ “Licence lapsed” runbook](../../external/holidays/README.md#licence-lapsed). Run from the repository root, once per stage:

1. **Find the stage’s table**:
   ```sh
   aws dynamodb list-tables --region eu-west-2 \
     --query "TableNames[?contains(@, '-<stage>-AssistantTable')]"
   ```
2. **Dry run**:
   ```sh
   AWS_REGION=eu-west-2 npm run licence-lapsed -w @poc/assistant -- --table <table> --dry-run
   ```
3. **Delete** (same command without `--dry-run`; prompts you to type `delete`).
4. **Run again** until it finds 0 (catches anything left by a stopped run or in-flight reply).
5. **Note backup expiry**: 35 days on `qa` and production (PITR); immediate on personal stages.

Locally, against DynamoDB Local, add `--endpoint http://localhost:8100`.

## Things the code won’t tell you

- **The panel lives in the Shell’s layout**, which stays mounted across App navigations so the panel stays open and its stream keeps reading.
- **Full page loads restore from `sessionStorage`** keyed by the effective User’s `sub`, after hydration so SSR (closed) matches. The draft lives in `useAssistantPanel`, not the composer, so closing the panel preserves it. In-flight replies resume via polling every 2 s. Sign-out clears every User’s entry via `LiveAssistant.onSignOut` (called by the Shell header’s sign-out form).
- **Minimising hides the panel rather than unmounting it**, preserving draft and scroll; the Shell header’s button treats a minimised panel as closed. A polite live region sits outside the panel so announcements still speak while minimised.
- **Current Location and title come from `window`**, not React Router: the Shell mirrors its App’s Location and title with `history.replaceState` and `document.title` behind React Router’s back, so the panel reads them afresh on each send.
- **A signed-out Confirm does not follow the Shell’s sign-in redirect**: the panel catches it and tells the User they’re signed out without asking any App.
- **Proposal cards stay in place and never lock the composer**; polling resumes an `asking` card owned by another tab or a pre-reload Confirm until the server settles or the Conversation disappears.
