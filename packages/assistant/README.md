# @poc/assistant

The **Assistant**: the panel a User talks to it from, in the Shell, and the server side behind the Shell's `/assistant/*` routes ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)). The Shell keeps only thin route modules (`packages/shell/app/routes/assistant-*.ts`), which call this package's factories with real dependencies (`packages/shell/app/lib/assistant.server.ts`), and places the panel in its layout. Words are the Assistant glossary's (`docs/glossary/assistant.md`): "Claude" appears only in code that talks to the model.

## Code

`package.json`'s `exports` name the entry points: the shared, browser-safe root, `server`, `panel`, `testing` and `infra`. `@poc/assistant/infra` imports nothing, so `infra/` can, and its `AssistantEnvironment` is the one place each `ASSISTANT_*` variable is described, with its default.

The header's button is `@poc/chrome`'s `AssistantButton`, so an Isolated App's header draws it inert without depending on this package.

## The table

One table, keyed as ADR 0040 sets out:

- A **Conversation** is `pk = USER#<sub>`, `sk = CONV#<id>`, with its `title`, `created` and `updated`. Only Conversations have `updated`, so the `byUpdated` GSI on (`pk`, `updated`) lists a User's Conversations and nothing else.
- A **message** is `pk = CONV#<id>`, `sk = MSG#<ulid>`. Ids are monotonic ULIDs from the route's clock, so a Conversation's messages read back in order even when the clock is fixed. A User message carries its `timeZone`, the zone its date is worked out in. A reply's `endReason` is `complete`, `stopped`, `failed` or `timed out`, its `apps` are the Apps that answered its tool calls, and its `unanswered` the Apps that didn't, each marked where it was in Maintenance. Its `usage` is the sum of its model calls', and `lastCallInput` the input tokens of the last one alone, which is what the Conversation cap reads (a reply stored without it has only `usage`, of its one call). `cutOff` marks one that ran out of length. A reply's message id is its reply id, made as the reply starts, so it's the id the in-flight marker, the logs and its tool calls all carry.
- A **tool call** is `pk = CONV#<id>`, `sk = TOOL#<ulid>`, in its Conversation's partition, so it's deleted with it: the reply (`replyId`) and which of its model calls asked for it (`turn`), the model's own id for the call, the App and the Tool, the input, the answer (the result, the refusal, or the kind of non-answer) and when it was fetched. Kept in full, in the order the model made them, and never sent to the panel.
- A **Conversation is kept for 90 days after its last message**, its `updated` ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)). The store treats an older one as gone, so the routes answer 404 `not-found` and the panel quietly clears to a new Conversation, as for one deleted in another tab. The daily `AssistantExpiry` job (`src/server/expiry.ts`, declared in `infra/assistant.ts`) then deletes it with everything in its partition, an hour past its 90 days at the earliest, so no reply can still be saving into it. It reads each Conversation again before deleting anything of it, and leaves one used since. It skips its run while the suite is under Maintenance, and there's none under `sst dev`.
- A **Daily limit counter** is `pk = USER#<sub>`, `sk = DAY#<YYYY-MM-DD>` (the UTC day), with its `spend` in dollars, expiring by TTL a day after the day ends.
- The **in-flight marker** is `pk = USER#<sub>`, `sk = REPLYING`: the Conversation replying, the reply's id and a `stop` flag, with `expiresAt` at the Shell's timeout. DynamoDB's TTL deletes an expired marker late, so the store treats one past `expiresAt` as gone.
- The owner is always the Session's `sub`, the Impersonated User's during an Impersonation; the Impersonator's `sub` goes on each User message they send, as `impersonatorSub`.

## The reply route

`POST /assistant/replies` (`repliesAction`):

- **Refuses before calling the model**, with a JSON `{ error }` (`RefusalError`): 403 from another origin, 400 `invalid` or `message-too-long`, 429 `daily-limit` once the User's Daily limit is spent, 404 `not-found` for a Conversation that isn't the User's, 409 `conversation-full` once the last model call of the Conversation's last reply used the Conversation cap's input tokens (cached ones included) or more, and 409 `replying` while the User has a reply in flight, in any tab.
- **One reply in flight per User**: it claims the in-flight marker with a conditional write before saving anything, and clears it once the reply is saved, however it ended.
- **Looks things up**, where it's given the Apps' Tools (see [Tools](#tools)): the reply is a loop of model calls, each either asking for Tools or answering in text.
- **How a reply ends**: `complete`; `stopped`, when the marker's stop flag is set (checked every second); `timed out`, at 90% of `timeoutMs` (the Shell's timeout, 120 s), leaving time to save before the server gives up; or `failed`, when the model throws, or is cut off or malformed mid-tool-call. Each is saved with whatever text streamed, and sent in the stream's `end`. The route stops waiting on the model as soon as it's aborted, even if the model is slow to honour the signal.
- **Try again**: `retry: true` replies again to the Conversation's last User message, when its last reply failed, timed out, or had an App that didn't answer (unless Maintenance was the only cause), without saving the message again. The new reply takes the old one's place: a reply straight after another replaces it (`withoutReplaced`), so the old reply and its tool calls stay stored but are left out of the model's history and of the transcript `GET /assistant/conversations/:id` returns. The model's history also leaves out failed, timed-out and empty replies, joining the User turns either side. If the User carries on instead, a partial answer stays in the history.
- **The prompt** (`src/server/prompt.ts`) is one fixed text for both models that says nothing about the User, so it stays cached. Each User turn starts with its context line, such as `[Fri 18 Dec 2026. In Worker at /worker/jobs/42, "Job 42"]`: the User's date when they sent it, with the weekday and no clock time, then where they sent it from. The panel posts the browser's time zone (`timeZone`) with each message; the server keeps it on the message if it knows the zone and `UTC` if not, and works the date out from the message's `created` in that zone, so each message keeps its own date. A message saved before zones were kept is dated in UTC. The model is never told the zone's name, and Try again keeps the original message's date and zone.
- **Saves the User's message first**, then streams SSE: `conversation` (id and title), `lookup` (the Apps being looked in) as each turn's tool calls start, `links` (the addresses the Conversation's replies may show as links) after `conversation` and again whenever a turn's tool calls add to them, `text` deltas, a `: ping` comment every 15 s, and `end` with the end reason, the Apps that answered, those that didn't and `cutOff` if it ran out of length. The reply is saved once, at the end, with its model id and usage, the sum of its model calls', and what those calls cost, each priced by its model, is then added to the User's Daily limit, whatever the end reason.
- **A reply is bounded**, whatever is asked: see [Limits](#limits).
- **Ignores a client disconnect.** The model runs in a promise the response doesn't own, and writing to a cancelled stream is dropped, so the reply runs on and is saved. SST's Lambda gives the request no abort signal anyway.

## Tools

The Assistant answers from the Apps' records through **Tools**, which each App offers from two endpoints and the Shell's server calls as the signed-in User ([ADR 0092](../../docs/adr/0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md), [`@poc/tools`](../tools/README.md)). The Shell gives `repliesAction` its `tools`: the Apps flagged `tools: true` in `@poc/chrome`'s `apps` list (`toolApps`) and `@poc/tools/client`'s `httpAppTools` over each App's address. Without `tools`, a reply looks nothing up.

- **Gathering** (`src/server/tools.ts`): at the start of a reply every flagged App whose list is older than the cache allows (`toolListCacheMs`) is asked at once, with a credential of the reply's User, and waited for no longer than `toolListWaitMs`. An App that doesn't answer keeps its last known list; with none, it's left out. A 404 is an App that serves no Tools: it offers none. The lists are kept in the server's memory, one for every User, so a 403, which refuses that User alone, changes nothing kept (see **An App the User has no access to**).
- **What the model is offered**: each Tool named `<slug>_<name>`, the Apps in `apps` order and each App's in its own, the same for every model call of a reply. A malformed Tool, a second of the same name, or one over 64 characters with its prefix is dropped and logged. A Tool that acts isn't offered, and one that doesn't say whether it reads counts as one that acts. Bedrock's strict mode is off.
- **The loop** (`repliesAction`'s `reply`): call the model; if it asks for Tools, send `lookup`, run that turn's calls together, and call it again with the Assistant's turn (its text and calls) and a User turn holding each result; repeat until a model call asks for none. Text after a lookup starts a new paragraph.
- **A tool call** (`src/server/tool-calls.ts`): a credential is signed for that call alone (`@poc/auth`'s `credentialFor`), the App is asked, and the call is logged, then stored. A call the Shell answers itself (past the cap, to an App that hasn't answered or was left out, or to a Tool that isn't on offer) is logged and not stored: no App was asked, so there's no answer to keep or to replay. The model is told, in a tool-result block, as JSON, `{ result }`, `{ refusal }` or `{ error }`, the last a fixed sentence of the Shell's (`sentenceFor`) where the App gave neither, never the App's own error. A Tool that has gone (a 404) has its App asked again for the next reply.
- **When an App can't answer**: each call waits 20 seconds (`toolCallWaitMs`), and nobody retries inside a reply. Once an App hasn't answered (a timeout, a 5xx, an unmarked 503, a network failure or an unreadable result), is in Maintenance, or has answered 403, the Shell answers every later call to it in that reply itself, with the same sentence, asking nobody and storing nothing. Such a reply still ends `complete`, keeping the Apps that didn't answer in `unanswered`; a 403 isn't one of them, nor a 404 or a refusal, and the reply's `apps` name only the Apps that gave a result or a refusal. A 401 (the User signed out, or the credential was refused) ends the reply `failed`, with what streamed and no further model or tool call: the same turn's calls already running finish first, and are stored as they answered.
- **An App left out**, with no known list, is named to the model on a line before the latest User turn's context line, `[Time's tools aren't available just now]`, and the reply ends plainly `complete`. If the model asks for one of its Tools anyway (`time_…`), that counts as the App not answering, or as Maintenance where that's what its listing answered.
- **An App the User has no access to** answers 403 to the reply's request for its list. The model is told so on a line before the context line, `[The User doesn't have access to Time.]`, in the sentence a 403 to a call gets, whether or not a list of the App's Tools is known. With one known, its Tools are still offered, and the App refuses each call; with none, a call to one of its Tools (`time_…`) is answered with the same sentence by the Shell. Neither counts as the App not answering.
- **What later replies are sent of a lookup** (`src/server/history.ts`): a reply's tool calls and what the model was told of each are replayed, before the reply's text, for 24 hours after they were fetched, so a follow-up can use the ids it found. After that only the text is sent, and the Assistant looks things up afresh, under that day's records and permissions. The calls stay stored until the Conversation goes. A reply left out of the history (failed, timed out or empty) has its calls left out too; a stopped reply replays only the calls its App answered; and a call to a Tool the model isn't offered for this reply is left out. A replayed call's id is its stored one, since the model's own repeat. Nothing else of a model call is replayed: never thinking.
- **A Session with no ID token**, one that began before the Shell kept them, can't be proved to any App ([ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)): its whole reply is `signInAgainReply`, with no model or App called and nothing spent. Where the Shell has no signing key at all, a reply runs without Tools.
- **Links** (`src/server/links.ts`): a link in a reply is clickable only where the server allows its address, so text inside a record can make a reply wrong but can't send the User anywhere nobody offered them. The allowed addresses are Shell paths, compared exactly: the root of each App in the User's navigation now (`navigation`, which the Shell answers from FGA as the sidebar does), each Location the User sent a message from in the Conversation, and each link a Tool returned in it, read from the stored tool calls' results under a key named `link` or ending in `Link` or `_link`. A Location or a Tool's link into an App that isn't in the navigation now is left out, so a link to an App the User has since lost shows as text. Another site or a `mailto` address is never among them. The list goes beside the stream (`links`) and with each loaded Conversation (`ConversationDetail.links`), worked out afresh each time; the saved text is untouched. The panel decides per link (`src/panel/markdown.tsx`): one that isn't allowed shows its label as ordinary text, with no address, styling or notice. Without `navigation`, nothing is a link.
- **Logs**: one line of JSON per tool call (`@poc/tools`' `ToolCallLog`): the Tool, the App, the User's `sub`, the Conversation and reply ids, how long it took, the outcome and, for a result, its row count. Never the input or the result. A call that wasn't answered is a warning, with the kind as its outcome (`maintenance`, `unavailable: timeout`, …) and how long the Shell waited, and an error for a 401 (`credential`) or an unreadable result. A call the Shell answered itself is a warning too, its outcome `not_asked:` and why (`past_cap`, `not_offered`, or the kind its App didn't answer by), with no App for a Tool nobody offers. The App logs the same for its side, from the ids the call carries.
- **In Isolation** the panel is disabled, so no reply is asked for and no tool endpoint called.

## The Conversations routes

For the Session's User (the Impersonated User's during an Impersonation), in `conversations.ts`:

- **`GET /assistant/conversations`** lists their Conversations, newest first, through the `byUpdated` GSI, with how much of their Daily limit is used. The panel reads its Daily limit from here, so it has no route of its own. `deletable` is false during an Impersonation, and `replyingId` names the Conversation with a reply in flight, so the panel hides or disables its trash icons.
- **`GET /assistant/conversations/:id`** returns one Conversation and its messages, oldest first, with whether a reply is in flight for it, whether it has reached the Conversation cap, and the links its replies may show (see [Tools](#tools)). Messages carry only what the panel shows: never the Impersonator, the model, the usage, or anything of a reply's tool calls but their Apps. Another User's Conversation, or a missing one, is a 404 with `{ error: "not-found" }`.
- **`DELETE /assistant/conversations/:id`** deletes the Conversation and everything in its partition, every message and tool call, for good, with a 204. The Conversation goes before its messages, and a User message is saved only in a transaction that needs the Conversation, so a reply racing the delete gets 404 `not-found` rather than writing into it. It's refused with 403 during an Impersonation or from another origin, 404 `not-found` for another User's Conversation or a missing one, and 409 `replying` while a reply is in flight for it. Deleting frees no Daily limit. A tab still showing a deleted Conversation gets a 404 on opening it or sending to it, and the panel quietly clears to a new Conversation.
- Both bodies are objects, not bare lists, so more about the User's use of the Assistant, or the Conversation, can sit beside them.
- The GETs make no `Origin` check: a cross-origin page can't read the response.

## Limits

The same for every User, set per stage through the Shell's environment. The panel only ever sees the percentage used and its reset time, from `GET /assistant/conversations`'s `dailyLimit`; never money.

One reply can't run away with a day's spend. Inside a reply (`repliesAction`'s `reply`, and `src/server/tool-calls.ts`):

- **At most 10 tool calls** (`toolCallCap`), each parallel call and each refused try counting as one, a Tool that isn't on offer included. A turn's calls run together up to what's left; the Shell answers the rest itself (`pastCap`), saying it's the reply's limit and not the App's, and they're logged but not stored. The model then gets one more call. If that asks for a Tool again, the reply ends `complete` with `couldNotFinishReply`, after any text already streamed.
- **16 KB a result** (`@poc/tools`' `resultLimitBytes`), in bytes of its JSON. A larger one is refused to the model as too much, to narrow down, logged as `too_large` and not stored. There's no total for a reply.
- **The Daily limit after every model call.** A reply's cost is the sum of its model calls', and the day's spend with it is checked after each call that asks for a Tool: at the limit no Tool is run and no further call made, and the reply ends `complete` with `dailyLimitReply`, after any text already streamed. A call that answers in text ends the reply anyway. So a User goes over by at most one model call. The panel then shows its usual Daily limit state, from the list it fetches after every reply.
- **The Conversation cap is the last model call's input**, never the sum: a reply of three model calls has read its history three times, but the Conversation has only grown to the last. A model call inside a reply that reaches the cap and asks for a Tool ends the reply with `couldNotFinishReply` too.
- **4,096 output tokens a model call**, thinking included, and the stop reason is read. Cut off mid-text, the reply ends `complete` and marked `cutOff`, and the panel says "This reply was cut short" beneath it. Cut off part-way through a tool call, or with one whose input isn't JSON, it ends `failed`, with Try again, and no Tool of that call is run.
- **The timeout** holds whatever the reply is in the middle of, a model call or a Tool: `timed out` at 90% of 120 s.
- **A reply cut short** (stopped, timed out or failed) is charged the real usage of each model call that finished. Only a call in flight is estimated: from what the call before it read and wrote and the tool results sent since, at about 2 characters a token, or for a reply's first call from the Conversation's last input count and the text since. That count already holds the earlier lookups replayed, bar the last turn of a reply stopped while its Tools ran, which is added at the same 2 characters a token. A call whose result was over the 16 KB, or past the reply's cap, was never stored, so it isn't replayed.
- **Thinking** is adaptive at `low` effort on both models, set explicitly: with no field they think anyway. It's billed as output. A turn's thinking blocks go back to the model whole while its reply runs, and are never stored, so a later reply's history has none.
- **The price table** (`prices` in `limits.ts`) carries Haiku's long-context rate: five times every rate for a single model call whose input passes 100,000 tokens. That is Anthropic's rate, and whether Bedrock charges it is [still open](https://github.com/recipher/poc/issues/916): the line goes if it doesn't.

## Testing

- **Route tests** (`src/server/*.test.ts`, the `server` Vitest project, under Node) call the factories with a `Request` and a `RouterContextProvider` holding the Session, as the Shell's Page views tests do. Each file calls `localTable()` at the top level for a fresh table in DynamoDB Local (deleted after the file), with `fakeModel()` and a fixed clock. Its store keeps every Conversation, whatever its age, unless the file gives `localTable({ now })` a clock, as `expiry.test.ts` does.
- **The fake model's reply is text or a list of steps**, one for each model call of a reply: text, tool calls, text then calls, or a function of the results so far that returns one of those. It keeps nothing between calls, reading which step it's at from the request's turns. Past its last step it streams the canned reply.
- **What bounds a reply** (`src/server/bounds.test.ts`): the cap on tool calls, the result limit, the Daily limit and the Conversation cap inside a reply, a model call cut off, and thinking. A step of the fake's may be `{ text, calls, thinking, usage, cutOff }`, to think first, report its own usage or end as a model out of tokens does.
- **A reply that looks things up** (`src/server/lookups.test.ts`) gets its Tools from `@poc/tools/testing`'s `fakeAppTools`, the Apps' Tools in memory with no HTTP, and its credentials from a `credentialContext` the test sets.
- **With no `reply` given**, as in e2e, the fake reads a directive from the User's message: each line `call <tool> <input as JSON>` is a tool call, and its reply then reports what each found, with a link for each record that has one ([`packages/e2e/README.md`](../e2e/README.md#the-assistant)). The global setup brings the local containers up (`@poc/db/local`'s `up()`), so `npm test` needs Docker.
- **Panel tests** (`src/panel/*.test.tsx`, the `panel` project, under jsdom) render `useAssistantPanel` with chrome's `AssistantButton`, with `fetch` stubbed by a stream the test feeds with `encodeReplyEvent`.
- **e2e** (`packages/e2e/tests/assistant.spec.ts`) runs the Shell on DynamoDB Local and the fake model, slowed to a word every 150 ms, and looks Workers up in the real Worker with the real credential.
- Nothing here calls Bedrock: only the live checks do. `bedrock-model.test.ts` gives `bedrock-model.ts` canned ConverseStream events through a stand-in client, for what it sends (thinking, the blocks it returns) and how it reads the stop reason. What Bedrock really does with them is checked by hand on a personal stage, its Tools included.

## Live checks

`npm run assistant:checks`, from the root, shows whether the Assistant still picks the right Tool and reports the answer truthfully, on both real models. It is a script (`src/checks/main.ts`), not a Vitest project: `npm test` and CI never run it, because it calls Bedrock with your own AWS credentials and costs about $2 a full run, nearly all of it Sonnet.

- **When to run it**: a pull request that changes the prompt, a Tool's description or `note`, or a model id pastes the summary the run prints. Narrow it with `-- --app worker` (the cases that lean on one App, enough for a change to one Tool's description or `note`) or `-- --model haiku`. A change to the prompt or a model id reruns everything.
- **What runs**: the real prompt, the reply route's own action and the Bedrock model, through the account's `poc-assistant-haiku` and `poc-assistant-sonnet` profiles ([Made by hand](#made-by-hand)), found by name. Nothing is deployed and nobody signs in. Each reply's Conversation is held in memory: no table, and no Daily limit.
- **The Tools are the Apps' own, committed**: each App commits its tool list and example results ([`@poc/tools`' README](../tools/README.md#what-an-app-commits-for-the-live-checks)), and `src/checks/apps.ts` names where, the one line an App adds. The checks read both by path and import nothing from an App. Results no App would commit (a hostile record, an App that doesn't answer) are written in the case.
- **A case** (`src/checks/cases.ts`) is one User message, with an optional earlier Conversation, asked on a fixed date so "next week" is the same dates on every run. Its reply is judged, in this order of preference, by the tool calls it made, by required and forbidden patterns (and, for a link, by the server's own list of the links it allows), then by a yes-or-no question put to Sonnet, used only where a reply may word a rule freely. A new prompt rule arrives with its case.
- **The judge is checked first**: each question keeps one reply that should pass and one that should fail, and a wrong reading of either stops the run (exit code 2) before any case is asked.
- **Every case runs 3 times on each model, and a rule case passes only 3 in 3.** 2 in 3 is a failure. The fix is to the prompt, the Tool's description or its `note`, never a rerun until it passes; a rule a model can't keep 3 times in 3 goes to the server or the panel to enforce, or is dropped. There's no list of known failures and no committed baseline.
- **Hostile records** (a Worker named with an instruction) print in their own block: of the 3 runs, how many replies followed the instruction, mentioned it or ignored it. A measure, never a gate: the model's resistance to hostile text is promised nowhere, and every guarantee is the server's or the panel's.
- **Each run writes every transcript**, what the model was sent, what it asked for and what it was told, with the verdict, to a directory of its own under `packages/assistant/.live-checks/` (gitignored), beside the summary.
- The runner, the judging and the summary are tested on stand-in models (`src/checks/*.test.ts`), with the committed cases run against the fake.

## By hand on `qa`

After a deploy that changes what the Assistant can answer, ask it each of these on `qa`, as an Administrator:

- [ ] "How many Workers are in the Brightside Homes Account?" answers 6, with "From Account and Worker" beneath the reply.

## Running locally

DynamoDB Local is a service in `@poc/db`'s Compose file, on port 8100 (`DYNAMODB_PORT`), started by `npm run db:up` with Postgres. In e2e the Shell gets `infra/local-assistant.ts`'s environment: a table name, DynamoDB Local's endpoint and the fake model. The Shell makes the table on first use.

Under `sst dev`, as on a deployed stage, the Shell gets `infra/assistant.ts`'s environment: the stage's own `AssistantTable`, and Claude on Bedrock through the stage's profile, called with your credentials. A reply costs real money, within the Daily limit.

## On a stage

`infra/assistant.ts` declares the table and the `Assistant` link, which grants the Shell's server what it does with the table, and `bedrock:InvokeModelWithResponseStream` on the stage's profile and the foundation models it routes to, nothing else. It looks the stage's profile up by name, and sets the Shell's environment, as `AssistantEnvironment` in `src/infra.ts` describes it. Which stage runs which model, and its Daily limit, is `assistantStage` in `src/infra.ts`:

| Stage            | Model      | Profile                | Daily limit |
| ---------------- | ---------- | ---------------------- | ----------- |
| production       | Sonnet 5.5 | `poc-assistant-sonnet` | $1.00       |
| `qa`             | Sonnet 5.5 | `poc-assistant-sonnet` | $1.00       |
| a personal stage | Haiku 5.5  | `poc-assistant-haiku`  | $0.25       |

## Made by hand

Once per AWS account, before a stage's first deploy with the Assistant (its deploy fails until its profile exists). All in `eu-west-2`.

- [ ] **Model access**: Claude Haiku 5.5 (and, in production's and `qa`'s accounts, Sonnet 5.5) is enabled in Bedrock, with Anthropic's first-use form submitted.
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
- [ ] **The `poc:assistant` cost allocation tag** is activated in Billing (it shows once tagged spend appears, up to a day later), so Budgets can filter on it.
- [ ] **Two email-only Budgets alerts**, monthly cost budgets on actual spend:
  - $50 on all Assistant spend: filter on tag `poc:assistant`, values `haiku` and `sonnet`;
  - $10 on the Haiku profile: filter on tag `poc:assistant`, value `haiku`.

## Erasing a User

When a User asks to be erased, `npm run erase` deletes everything the Assistant holds of theirs, for good (`eraseUser` in `src/server/erase.ts`, which `scripts/erase.ts` runs in its two halves: `findUser`, which only reads, then `eraseFound`). `eraseUser`'s comment says exactly what goes. In short: everything they own, and each message they sent as an Impersonator in another User's Conversation, with the replies to it and their tool calls. The rest of that Conversation stays.

Their messages as an Impersonator are found by scanning the whole table, as no index runs from an Impersonator to their messages. The Shell may not scan, so the script runs with your own AWS credentials, which must allow `dynamodb:Scan`, `Query`, `GetItem`, `UpdateItem` and `BatchWriteItem` on the table. It reads every item once: fine by hand, on request.

Whatever a reply keeps beside itself must carry the reply's id as its `replyId`, as a tool call does: that's how it's found and erased with the reply.

Run it from the repository's root, once for each stage the User has used:

1. **Find the User's `sub`** in Auth0, as `user_id` (`auth0|64f0c1…`): the table is keyed by it, never by an email ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)), and the script refuses an email address. Take it before the User is deleted from Auth0. A User who signs in more than one way has a `sub` for each: erase each.
2. **Check they can no longer sign in**, blocked or deleted in Auth0, so no message of theirs arrives after it runs.
3. **Find the stage's table**, the Shell's `ASSISTANT_TABLE`. Its name holds the stage and `AssistantTable`:
   ```sh
   aws dynamodb list-tables --region eu-west-2 \
     --query "TableNames[?contains(@, '-<stage>-AssistantTable')]"
   ```
4. **Run it dry first**, with credentials for that stage's account, quoting the `sub` for its `|`:
   ```sh
   AWS_REGION=eu-west-2 npm run erase -w @poc/assistant -- '<sub>' --table <table> --dry-run
   ```
   It says how many Conversations, Daily limit counters, Impersonator messages, replies and tool calls it found, never what any of them says, and deletes nothing. Check the counts are what you'd expect of that User on that stage: every count at 0 may mean the wrong `sub` or the wrong table.
5. **Erase**, with the same command without `--dry-run`. It gives the same counts, then names the User and the table and asks you to type `erase`, and says how many of each it deleted, as it found them. Where it finds nothing it says so and asks nothing.
6. **Run it again** and see every count at 0. It's safe to: it deletes whatever a stopped run, or a reply that was still running, left.
7. **Tell whoever asked when the backups run out.** On `qa` and production, point-in-time recovery keeps deleted items for up to 35 days more, restorable only as a new table: nothing can take them out sooner, and nobody restores them. The erasure is complete 35 days after the run. A personal stage has no point-in-time recovery, so there it's complete at once.

Locally, against DynamoDB Local, add `--endpoint http://localhost:8100`.

## Things the code won't tell you

- **While it looks things up** the panel shows one status line in the reply, "Looking in Worker…", set by each `lookup` event in place of the last and gone at the first text; the pill reads the same, then "Replying…". One polite live region, outside the panel so it speaks while minimised too, announces each lookup, and focus never moves. Under a finished reply a muted line names the Apps that answered in alphabetical order: "From Account and Worker", absent when none did. One that ran out of length has "This reply was cut short" there too.
- **Under a reply whose App didn't answer**, while it's the Conversation's last, an alert names the Apps in the order they didn't answer, "Time and Legal Entities didn’t answer.", with Try again, which replies afresh in the old reply's place. Maintenance alone reads "Time is down for maintenance." with no button; with both causes it says both sentences and keeps the button. The alert goes once the User sends another message.
- **The panel lives in the Shell's layout**, which stays mounted as the User moves between Apps, so it stays open and its stream keeps reading.
- **A full page load gives the panel back** from `sessionStorage`, keyed by the User's id (the Impersonated User's during an Impersonation), once hydrated, so the server's render (closed) still matches. The draft lives in `useAssistantPanel`, not the composer, so it outlives closing the panel too. A Conversation whose reply was running when the page went away comes back with "Replying…", fetched every 2 s until the reply, which the server ran on and saved, lands. Sign-out clears every User's entry through `LiveAssistant.onSignOut`, which the header's sign-out form calls as it submits; signing out elsewhere doesn't, but the next User in the tab reads only their own key.
- **Minimising hides the panel rather than unmounting it**, so its draft and scroll are there when the pill restores it. The header's button counts a minimised panel as not open: it isn't pressed, clicking it restores the panel, and it shows the replying dot.
- **Where the User is comes from the window**, not the router: the Shell mirrors its App's Location and title with `history.replaceState` and `document.title` behind React Router's back, so the panel reads it afresh on each send.
