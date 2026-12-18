# @poc/assistant

The **Assistant**: the panel a User talks to it from, in the Shell, and the server side behind the Shell's `/assistant/*` routes ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)). The Shell keeps only thin route modules (`packages/shell/app/routes/assistant-*.ts`), which call this package's factories with real dependencies (`packages/shell/app/lib/assistant.server.ts`), and places the panel in its layout. Words are the Assistant glossary's (`docs/glossary/assistant.md`): "Claude" appears only in code that talks to the model.

## Code

`package.json`'s `exports` name the entry points: the shared, browser-safe root, `server`, `panel`, `testing` and `infra`. `@poc/assistant/infra` imports nothing, so `infra/` can, and its `AssistantEnvironment` is the one place each `ASSISTANT_*` variable is described, with its default.

The header's button is `@poc/chrome`'s `AssistantButton`, so an Isolated App's header draws it inert without depending on this package.

## The table

One table, keyed as ADR 0040 sets out:

- A **Conversation** is `pk = USER#<sub>`, `sk = CONV#<id>`, with its `title`, `created` and `updated`. Only Conversations have `updated`, so the `byUpdated` GSI on (`pk`, `updated`) lists a User's Conversations and nothing else.
- A **message** is `pk = CONV#<id>`, `sk = MSG#<ulid>`. Ids are monotonic ULIDs from the route's clock, so a Conversation's messages read back in order even when the clock is fixed. A reply's `endReason` is `complete`, `stopped`, `failed` or `timed out`, and its `apps` are the Apps its tool calls belonged to. A reply's message id is its reply id, made as the reply starts, so it's the id the in-flight marker, the logs and its tool calls all carry.
- A **tool call** is `pk = CONV#<id>`, `sk = TOOL#<ulid>`, in its Conversation's partition, so it's deleted with it: the reply (`replyId`) and which of its model calls asked for it (`turn`), the model's own id for the call, the App and the Tool, the input, the answer (the result, the refusal, or the kind of non-answer) and when it was fetched. Kept in full, in the order the model made them, and never sent to the panel.
- A **Conversation is kept for 90 days after its last message**, its `updated` (`conversationDays`). The store treats an older one as gone (`keptSince`): it isn't found or listed, and no message is added to it, so the routes answer 404 `not-found` and the panel quietly clears to a new Conversation, as for one deleted in another tab. The daily `AssistantExpiry` job (`src/server/expiry.ts`, declared in `infra/assistant.ts`) then deletes it with everything in its partition, an hour past its 90 days at the earliest, so no reply can still be saving into it. It finds them by scanning `byUpdated`, and deletes a Conversation's items before the Conversation, so a run that fails part-way is finished by the next. Its role may only scan that index, and query and delete in the table. It skips its run while the suite is under Maintenance, and there's none under `sst dev`.
- A **Daily limit counter** is `pk = USER#<sub>`, `sk = DAY#<YYYY-MM-DD>` (the UTC day), with its `spend` in dollars, expiring by TTL a day after the day ends.
- The **in-flight marker** is `pk = USER#<sub>`, `sk = REPLYING`: the Conversation replying, the reply's id and a `stop` flag, with `expiresAt` at the Shell's timeout. DynamoDB's TTL deletes an expired marker late, so the store treats one past `expiresAt` as gone.
- The owner is always the Session's `sub`, the Impersonated User's during an Impersonation; the Impersonator's `sub` goes on each User message they send, as `impersonatorSub`.

## The reply route

`POST /assistant/replies` (`repliesAction`):

- **Refuses before calling the model**, with a JSON `{ error }` (`RefusalError`): 403 from another origin, 400 `invalid` or `message-too-long`, 429 `daily-limit` once the User's Daily limit is spent, 404 `not-found` for a Conversation that isn't the User's, 409 `conversation-full` once the Conversation's last reply used the Conversation cap's input tokens (cached ones included) or more, and 409 `replying` while the User has a reply in flight, in any tab.
- **One reply in flight per User**: it claims the in-flight marker with a conditional write before saving anything, and clears it once the reply is saved, however it ended.
- **Looks things up**, where it's given the Apps' Tools (see [Tools](#tools)): the reply is a loop of model calls, each either asking for Tools or answering in text.
- **How a reply ends**: `complete`; `stopped`, when the marker's stop flag is set (checked every second); `timed out`, at 90% of `timeoutMs` (the Shell's timeout, 120 s), leaving time to save before the server gives up; or `failed`, when the model throws. Each is saved with whatever text streamed, and sent in the stream's `end`. The route stops waiting on the model as soon as it's aborted, even if the model is slow to honour the signal.
- **Try again**: `retry: true` replies again to the Conversation's last User message, when its last reply failed or timed out, without saving the message again. The model's history leaves out failed, timed-out and empty replies, joining the User turns either side.
- **Saves the User's message first**, then streams SSE: `conversation` (id and title), `lookup` (the Apps being looked in) as each turn's tool calls start, `text` deltas, a `: ping` comment every 15 s, and `end` with the end reason and the reply's Apps. The reply is saved once, at the end, with its model id and usage, the sum of its model calls', and its usage, priced by its model, is then added to the User's Daily limit, whatever the end reason. So a User can go over by at most the one reply already running.
- **Ignores a client disconnect.** The model runs in a promise the response doesn't own, and writing to a cancelled stream is dropped, so the reply runs on and is saved. SST's Lambda gives the request no abort signal anyway.

## Tools

The Assistant answers from the Apps' records through **Tools**, which each App offers from two endpoints and the Shell's server calls as the signed-in User ([ADR 0092](../../docs/adr/0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md), [`@poc/tools`](../tools/README.md)). The Shell gives `repliesAction` its `tools`: the Apps flagged `tools: true` in `@poc/chrome`'s `apps` list (`toolApps`) and `@poc/tools/client`'s `httpAppTools` over each App's address. Without `tools`, a reply looks nothing up.

- **Gathering** (`src/server/tools.ts`): at the start of a reply every flagged App whose list is over 5 minutes old is asked at once, with a credential of the reply's User, and waited for 3 seconds at most. An App that doesn't answer keeps its last known list; with none, it's left out. A 404 is an App that serves no Tools yet: it offers none. The lists are kept in the server's memory, one for every User.
- **What the model is offered**: each Tool named `<slug>_<name>`, the Apps in `apps` order and each App's in its own, the same for every model call of a reply. A malformed Tool, a second of the same name, or one over 64 characters with its prefix is dropped and logged. A Tool that acts isn't offered, and one that doesn't say whether it reads counts as one that acts. Bedrock's strict mode is off.
- **The loop** (`repliesAction`'s `reply`): call the model; if it asks for Tools, send `lookup`, run that turn's calls together, and call it again with the Assistant's turn (its text and calls) and a User turn holding each result; repeat until a model call asks for none. Text after a lookup starts a new paragraph.
- **A tool call** (`src/server/tool-calls.ts`): a credential is signed for that call alone (`@poc/auth`'s `credentialFor`), the App is asked, and the call is logged, then stored. The model is told, in a tool-result block, as JSON, `{ result }`, `{ refusal }` or `{ error }`, the last a fixed sentence of the Shell's (`sentenceFor`) where the App gave neither, never the App's own error. A Tool that has gone (a 404) has its App asked again for the next reply.
- **A Session with no ID token**, one that began before the Shell kept them, can't be proved to any App ([ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)): its whole reply is `signInAgainReply`, with no model or App called and nothing spent. Where the Shell has no signing key at all, a reply runs without Tools.
- **Logs**: one line of JSON per tool call (`@poc/tools`' `ToolCallLog`): the Tool, the App, the User's `sub`, the Conversation and reply ids, how long it took, the outcome and, for a result, its row count. Never the input or the result. The App logs the same for its side, from the ids the call carries.
- **In Isolation** the panel is disabled, so no reply is asked for and no tool endpoint called.

## The Conversations routes

For the Session's User (the Impersonated User's during an Impersonation), in `conversations.ts`:

- **`GET /assistant/conversations`** lists their Conversations, newest first, through the `byUpdated` GSI, with how much of their Daily limit is used. The panel reads its Daily limit from here, so it has no route of its own. `deletable` is false during an Impersonation, and `replyingId` names the Conversation with a reply in flight, so the panel hides or disables its trash icons.
- **`GET /assistant/conversations/:id`** returns one Conversation and its messages, oldest first, with whether a reply is in flight for it and whether it has reached the Conversation cap. Messages carry only what the panel shows: never the Impersonator, the model, the usage, or anything of a reply's tool calls but their Apps. Another User's Conversation, or a missing one, is a 404 with `{ error: "not-found" }`.
- **`DELETE /assistant/conversations/:id`** deletes the Conversation and everything in its partition, every message and tool call, for good, with a 204. The Conversation goes before its messages, and a User message is saved only in a transaction that needs the Conversation, so a reply racing the delete gets 404 `not-found` rather than writing into it. It's refused with 403 during an Impersonation or from another origin, 404 `not-found` for another User's Conversation or a missing one, and 409 `replying` while a reply is in flight for it. Deleting frees no Daily limit. A tab still showing a deleted Conversation gets a 404 on opening it or sending to it, and the panel quietly clears to a new Conversation.
- Both bodies are objects, not bare lists, so more about the User's use of the Assistant, or the Conversation, can sit beside them.
- The GETs make no `Origin` check: a cross-origin page can't read the response.

## Limits

The same for every User, set per stage through the Shell's environment. The panel only ever sees the percentage used and its reset time, from `GET /assistant/conversations`'s `dailyLimit`; never money.

## Testing

- **Route tests** (`src/server/*.test.ts`, the `server` Vitest project, under Node) call the factories with a `Request` and a `RouterContextProvider` holding the Session, as the Shell's Page views tests do. Each file calls `localTable()` at the top level for a fresh table in DynamoDB Local (deleted after the file), with `fakeModel()` and a fixed clock. Its store keeps every Conversation, whatever its age, unless the file gives `localTable({ now })` a clock, as `expiry.test.ts` does.
- **The fake model's reply is text or a list of steps**, one for each model call of a reply: text, tool calls, text then calls, or a function of the results so far that returns one of those. It keeps nothing between calls, reading which step it's at from the request's turns. Past its last step it streams the canned reply.
- **A reply that looks things up** (`src/server/lookups.test.ts`) gets its Tools from `@poc/tools/testing`'s `fakeAppTools`, the Apps' Tools in memory with no HTTP, and its credentials from a `credentialContext` the test sets.
- **With no `reply` given**, as in e2e, the fake reads a directive from the User's message: each line `call <tool> <input as JSON>` is a tool call, and its reply then reports what each found, with a link for each record that has one ([`packages/e2e/README.md`](../e2e/README.md#the-assistant)). The global setup brings the local containers up (`@poc/db/local`'s `up()`), so `npm test` needs Docker.
- **Panel tests** (`src/panel/*.test.tsx`, the `panel` project, under jsdom) render `useAssistantPanel` with chrome's `AssistantButton`, with `fetch` stubbed by a stream the test feeds with `encodeReplyEvent`.
- **e2e** (`packages/e2e/tests/assistant.spec.ts`) runs the Shell on DynamoDB Local and the fake model, slowed to a word every 150 ms, and looks Workers up in the real Worker with the real credential.
- Nothing calls Bedrock. `bedrock-model.ts` has no test beyond the typecheck: it's checked by hand on a personal stage, its Tools included.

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

When a User asks to be erased, `npm run erase` deletes everything the Assistant holds of theirs, for good (`eraseUser` in `src/server/erase.ts`, run by `scripts/erase.ts`):

- **What they own**: every Conversation, with its messages and tool calls, their Daily limit counters and their in-flight marker.
- **What they sent as an Impersonator**, in other Users' Conversations: each message with their `sub` as its `impersonatorSub`, every reply to it (the failed one too, where it was tried again) and those replies' tool calls. The rest of the Conversation stays, with no placeholder.
- **A Conversation they began as an Impersonator** was titled from their message, so it's titled again from the first message left. One left with no message is deleted whole.

Their messages as an Impersonator are found by scanning the whole table, as no index runs from an Impersonator to their messages. The Shell may not scan, so the script runs with your own AWS credentials, which must allow `dynamodb:Scan`, `Query`, `GetItem`, `UpdateItem` and `BatchWriteItem` on the table. It reads every item once: fine by hand, on request.

A stored item carrying a deleted reply's id as its `replyId` goes with that reply, so whatever a reply keeps beside it must carry it, as a tool call does.

Run it from the repository's root, once for each stage the User has used:

1. **Find the User's `sub`** in Auth0, as `user_id` (`auth0|64f0c1…`): the table is keyed by it, never by an email ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)), and the script refuses anything that isn't one. Take it before the User is deleted from Auth0. A User who signs in more than one way has a `sub` for each: erase each.
2. **Check they can no longer sign in**, blocked or deleted in Auth0, so no message of theirs arrives after it runs.
3. **Find the stage's table**, the Shell's `ASSISTANT_TABLE`. Its name holds the stage and `AssistantTable`:
   ```sh
   aws dynamodb list-tables --region eu-west-2 \
     --query "TableNames[?contains(@, '-<stage>-AssistantTable')]"
   ```
4. **Erase**, with credentials for that stage's account, quoting the `sub` for its `|`:
   ```sh
   AWS_REGION=eu-west-2 npm run erase -w @poc/assistant -- '<sub>' --table <table>
   ```
   It names the User and the table and asks you to type `erase` first (`--yes` doesn't), then says how many Conversations, Daily limit counters, Impersonator messages, replies and tool calls it deleted.
5. **Run it again** and see every count at 0. It's safe to: it deletes whatever a stopped run, or a reply that was still running, left.
6. **Tell whoever asked when the backups run out.** On `qa` and production, point-in-time recovery keeps deleted items for up to 35 days more, restorable only as a new table: nothing can take them out sooner, and nobody restores them. The erasure is complete 35 days after the run. A personal stage has no point-in-time recovery, so there it's complete at once.

Locally, against DynamoDB Local, add `--endpoint http://localhost:8100`.

## Things the code won't tell you

- **While it looks things up** the panel shows one status line in the reply, "Looking in Worker…", set by each `lookup` event in place of the last and gone at the first text; the pill reads the same, then "Replying…". One polite live region, outside the panel so it speaks while minimised too, announces each lookup, and focus never moves. Under a finished reply a muted line names its Apps in alphabetical order: "From Account and Worker".
- **The panel lives in the Shell's layout**, which stays mounted as the User moves between Apps, so it stays open and its stream keeps reading.
- **A full page load gives the panel back** from `sessionStorage`, keyed by the User's id (the Impersonated User's during an Impersonation), once hydrated, so the server's render (closed) still matches. The draft lives in `useAssistantPanel`, not the composer, so it outlives closing the panel too. A Conversation whose reply was running when the page went away comes back with "Replying…", fetched every 2 s until the reply, which the server ran on and saved, lands. Sign-out clears every User's entry through `LiveAssistant.onSignOut`, which the header's sign-out form calls as it submits; signing out elsewhere doesn't, but the next User in the tab reads only their own key.
- **Minimising hides the panel rather than unmounting it**, so its draft and scroll are there when the pill restores it. The header's button counts a minimised panel as not open: it isn't pressed, clicking it restores the panel, and it shows the replying dot.
- **Where the User is comes from the window**, not the router: the Shell mirrors its App's Location and title with `history.replaceState` and `document.title` behind React Router's back, so the panel reads it afresh on each send.
