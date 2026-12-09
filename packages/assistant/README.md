# @poc/assistant

The **Assistant**: the panel a User talks to it from, in the Shell, and the server side behind the Shell's `/assistant/*` routes ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)). The Shell keeps only thin route modules (`packages/shell/app/routes/assistant-*.ts`), which call this package's factories with real dependencies (`packages/shell/app/lib/assistant.server.ts`), and places the panel in its layout. Words are the Assistant glossary's (`docs/glossary/assistant.md`): "Claude" appears only in code that talks to the model.

## Entry points

`package.json`'s `exports`:

- **`@poc/assistant`** (`src/index.ts`): what the panel and the server share, browser-safe. The routes' paths, the message limit and title length, the request and refusal shapes, and the SSE encoding (`src/sse.ts`).
- **`@poc/assistant/server`** (`src/server/`): for the Shell's server.
- **`@poc/assistant/panel`** (`src/panel/`): for the Shell's layout.
- **`@poc/assistant/testing`** (`src/testing/`): for this package's route tests, and any other test that needs a table.
- **`@poc/assistant/infra`** (`src/infra.ts`): the table's definition, free of dependencies, for `infra/assistant.ts`.

## Modules

### Server (`src/server/`)

| Module             | What it holds                                                                                                                                                                                                                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `table.ts`         | `assistantTable`, the table's keys, GSI (`byUpdated`) and TTL in `sst.aws.Dynamo`'s shape, so infra and the local table share one definition; `createLocalTable` makes it in DynamoDB Local.                                                          |
| `client.ts`        | `dynamoClient(endpoint?)`: DynamoDB Local at `endpoint` with dummy credentials, or DynamoDB with the environment's.                                                                                                                                   |
| `store.ts`         | The `ConversationStore` interface and its DynamoDB adapter: Conversations, owned by a `userSub`, and their messages, User or Assistant.                                                                                                               |
| `bedrock-model.ts` | `bedrockModel()`, the `Model` on a stage: Claude through the stage's application inference profile, streamed with ConverseStream, cache points after the system prompt and at the end of the history, no extended thinking, at most 4,096 tokens out. |
| `model.ts`         | The `Model` interface: given the system prompt and the turns, it streams text deltas and ends with `usage`, or throws. It honours an abort signal.                                                                                                    |
| `fake-model.ts`    | `fakeModel()`, which streams canned text a word at a time with made-up usage. Tests can `hold()`/`release()` it, `fail()` it, `slow()` it and read its `requests`. It's also what e2e runs.                                                           |
| `prompt.ts`        | The fixed `systemPrompt`, and `contextLine`, the `[In Worker at /worker/jobs/42, "Job 42"]` put before each User turn.                                                                                                                                |
| `origin.ts`        | `fromShell`, the `Origin` check every non-GET route makes.                                                                                                                                                                                            |
| `limits.ts`        | The `Limits` (Daily limit and Conversation cap) and their defaults, the per-model price table (`prices`, `costOf`), and `dailyLimitOf`, the Daily limit's percentage used and reset time for a User.                                                  |
| `replies.ts`       | `repliesAction`, `POST /assistant/replies`'s handler factory.                                                                                                                                                                                         |
| `stop.ts`          | `stopAction`, `POST /assistant/replies/stop`'s: sets the stop flag on the User's in-flight marker.                                                                                                                                                    |
| `conversations.ts` | `conversationsLoader`, `conversationLoader` and `conversationAction`, the handler factories for `GET /assistant/conversations`, `GET /assistant/conversations/:id` (with whether a reply is in flight for it) and `DELETE` on it.                     |

### Panel (`src/panel/`)

| Module                     | What it holds                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `use-assistant-panel.tsx`  | `useAssistantPanel(current, userId)`, the entry point: the header button's state (`@poc/chrome`'s `LiveAssistant`, with `onSignOut`) and the panel to render over the page, kept across a full page load.                                                                                                                           |
| `stored-panel.ts`          | The panel kept in `sessionStorage` per tab and per User: open, minimised or closed, the Conversation and the draft. `forgetConversation` drops one Conversation; `forgetAssistant` every User's, at sign-out.                                                                                                                       |
| `use-conversation.ts`      | The Conversation on screen; `send`, which posts to the reply route and reads the stream in, and keeps any refusal; `stop`; `tryAgain`; `open`, which loads an earlier one, polling it every 2 s while its reply is in flight; `startNew`; and `remove`, which deletes one, clearing the panel through `startNew` if it's on screen. |
| `use-conversation-list.ts` | `useConversationList()`, the User's Conversations, fetched when the Conversations view opens.                                                                                                                                                                                                                                       |
| `conversation-list.tsx`    | The Conversations view: newest first, with how long ago each was used, and a trash icon per row that asks to confirm.                                                                                                                                                                                                               |
| `where.ts`                 | Where the User is (App, Location, page title), read from the window, and its label, `Worker · /jobs/42`.                                                                                                                                                                                                                            |
| `assistant-panel.tsx`      | The floating window: title bar, and its two views, the chat (transcript, location chip, any limit notice and composer) and the Conversations. Full screen, with no Minimise, below `sm`.                                                                                                                                            |
| `pill.tsx`                 | The minimised panel: a pill with the Conversation's title, or "Replying…", that restores it.                                                                                                                                                                                                                                        |
| `use-narrow.ts`            | Whether the screen is below Tailwind's `sm`, from `matchMedia`.                                                                                                                                                                                                                                                                     |
| `transcript.tsx`           | The messages: the empty state, User messages labelled with where they were sent from, and replies with dots, then their Markdown and the cursor, then "Stopped" or an alert with Try again.                                                                                                                                         |
| `composer.tsx`             | The text box, Send (Stop while a reply streams), and the counter; `locked` disables both once the Daily limit is spent.                                                                                                                                                                                                             |
| `use-daily-limit.ts`       | The Daily limit's percentage used and reset time, read from the Conversations list, fetched on opening and after each send.                                                                                                                                                                                                         |
| `limit-notice.tsx`         | The notice above the composer: 80% of the Daily limit used, the Daily limit spent (with its reset in local time), or the Conversation full. (The panel shows "replying in another tab" beside it.)                                                                                                                                  |
| `reply-text.tsx`           | `ReplyText`, a reply's text, re-rendered at most once an animation frame; and `loadMarkdown`, which the panel's first opening calls.                                                                                                                                                                                                |
| `markdown.tsx`             | The Markdown renderer, lazy-loaded: the safe subset a reply renders, its code blocks with Copy, and its links, in place on the Shell or in a new tab.                                                                                                                                                                               |

The header's button itself is `@poc/chrome`'s `AssistantButton`, so an Isolated App's header draws it inert without depending on this package.

## The table

One table, keyed as ADR 0040 and the spec (#406) set out:

- A **Conversation** is `pk = USER#<sub>`, `sk = CONV#<id>`, with its `title`, `created` and `updated`. Only Conversations have `updated`, so the `byUpdated` GSI on (`pk`, `updated`) lists a User's Conversations and nothing else.
- A **message** is `pk = CONV#<id>`, `sk = MSG#<ulid>`. Ids are monotonic ULIDs from the route's clock, so a Conversation's messages read back in order even when the clock is fixed. A reply's `endReason` is `complete`, `stopped`, `failed` or `timed out`.
- A **Daily limit counter** is `pk = USER#<sub>`, `sk = DAY#<YYYY-MM-DD>` (the UTC day), with its `spend` in dollars, expiring by TTL a day after the day ends.
- The **in-flight marker** is `pk = USER#<sub>`, `sk = REPLYING`: the Conversation replying, the reply's id and a `stop` flag, with `expiresAt` at the Shell's timeout. DynamoDB's TTL deletes an expired marker late, so the store treats one past `expiresAt` as gone.
- The owner is always the Session's `sub`, the Impersonated User's during an Impersonation; the Impersonator's `sub` goes on each User message they send, as `impersonatorSub`.

## The reply route

`repliesAction({ store, model, now, shellUrl, pingEveryMs, limits, timeoutMs, stopCheckEveryMs })` returns a React Router action:

- **Refuses before calling the model**, with a JSON `{ error }` (`RefusalError`): 403 from another origin, 400 `invalid` or `message-too-long`, 429 `daily-limit` once the User's Daily limit is spent, 404 `not-found` for a Conversation that isn't the User's, 409 `conversation-full` once the Conversation's last reply used the Conversation cap's input tokens (cached ones included) or more, and 409 `replying` while the User has a reply in flight, in any tab.
- **One reply in flight per User**: it claims the in-flight marker with a conditional write before saving anything, and clears it once the reply is saved, however it ended.
- **How a reply ends**: `complete`; `stopped`, when the marker's stop flag is set (checked every `stopCheckEveryMs`, 1 s); `timed out`, at 90% of `timeoutMs` (the Shell's timeout, 120 s), leaving time to save before the server gives up; or `failed`, when the model throws. Each is saved with whatever text streamed, and sent in the stream's `end`. The route stops waiting on the model as soon as it's aborted, even if the model is slow to honour the signal.
- **Try again**: `retry: true` replies again to the Conversation's last User message, when its last reply failed or timed out, without saving the message again. The model's history leaves out failed, timed-out and empty replies, joining the User turns either side.
- **Saves the User's message first**, then streams SSE: `conversation` (id and title), `text` deltas, a `: ping` comment every 15 s, and `end` with the end reason. The reply is saved once, at the end, with its model id and usage, and its usage, priced by its model, is then added to the User's Daily limit, whatever the end reason. So a User can go over by at most the one reply already running.
- **Ignores a client disconnect.** The model runs in a promise the response doesn't own, and writing to a cancelled stream is dropped, so the reply runs on and is saved. SST's Lambda gives the request no abort signal anyway (#406).

## The Conversations routes

`conversationsLoader({ store, now, limits })` and `conversationLoader({ store, now })` return React Router loaders, and `conversationAction({ store, now, shellUrl })` an action, for the Session's User (the Impersonated User's during an Impersonation):

- **`GET /assistant/conversations`** lists their Conversations, newest first, through the `byUpdated` GSI, with how much of their Daily limit is used, as a `ConversationList`: `{ conversations: [{ id, title, updated }], dailyLimit: { percentUsed, resetsAt }, deletable, replyingId? }`. The panel reads its Daily limit from here, so it has no route of its own. `deletable` is false during an Impersonation, and `replyingId` names the Conversation with a reply in flight, so the panel hides or disables its trash icons.
- **`GET /assistant/conversations/:id`** returns one Conversation and its messages, oldest first, as a `ConversationDetail`: `{ id, title, messages, replying }`, `replying` saying whether the User has a reply in flight for it. Messages carry only what the panel shows: never the Impersonator, the model or the usage. Another User's Conversation, or a missing one, is a 404 with `{ error: "not-found" }`.
- **`DELETE /assistant/conversations/:id`** deletes the Conversation and every message in it, for good, with a 204. The Conversation goes before its messages, and a User message is saved only in a transaction that needs the Conversation, so a reply racing the delete gets 404 `not-found` rather than writing into it. It's refused with 403 during an Impersonation or from another origin, 404 `not-found` for another User's Conversation or a missing one, and 409 `replying` while a reply is in flight for it. Deleting frees no Daily limit. A tab still showing a deleted Conversation gets a 404 on opening it or sending to it, and the panel quietly clears to a new Conversation.
- Both bodies are objects, not bare lists, so more about the User's use of the Assistant, or the Conversation, can sit beside them.
- The GETs make no `Origin` check: a cross-origin page can't read the response.

## Limits

The same for every User, set per stage: the Shell reads `ASSISTANT_DAILY_LIMIT_USD` (the Daily limit, in dollars a day) and `ASSISTANT_CONVERSATION_CAP_TOKENS`, and falls back to `defaultLimits`, $0.25 and 100,000, where they're unset. The panel only ever sees the percentage used and its reset time, from `GET /assistant/conversations`'s `dailyLimit`; never money.

A model is priced by the family its id names (`sonnet`, `haiku`, or `fake`, priced as Haiku). An id naming none is priced as Sonnet, the dearest.

## Testing

- **Route tests** (`src/server/*.test.ts`, the `server` Vitest project, under Node) call the factories with a `Request` and a `RouterContextProvider` holding the Session, as the Shell's Page views tests do. Each file calls `localTable()` at the top level for a fresh table in DynamoDB Local (deleted after the file), with `fakeModel()` and a fixed clock. The global setup brings the local containers up (`@poc/db/local`'s `up()`), so `npm test` needs Docker.
- **Panel tests** (`src/panel/*.test.tsx`, the `panel` project, under jsdom) render `useAssistantPanel` with chrome's `AssistantButton`, with `fetch` stubbed by a stream the test feeds with `encodeReplyEvent`.
- **e2e** (`packages/e2e/tests/assistant.spec.ts`) runs the Shell on DynamoDB Local and the fake model, slowed to a word every 150 ms.
- Nothing calls Bedrock. `bedrock-model.ts` has no test beyond the typecheck: it's checked by hand on a personal stage.

## Running locally

DynamoDB Local is a service in `@poc/db`'s Compose file, on port 8100 (`DYNAMODB_PORT`), started by `npm run db:up` with Postgres. In e2e the Shell gets `infra/local-assistant.ts`'s environment: a table name, DynamoDB Local's endpoint and the fake model. The Shell makes the table on first use. Without `ASSISTANT_TABLE`, the Shell's Assistant routes answer 503.

Under `sst dev`, as on a deployed stage, the Shell gets `infra/assistant.ts`'s environment: the stage's own `AssistantTable`, and Claude on Bedrock through the stage's profile, called with your credentials. A reply costs real money, within the Daily limit.

## On a stage

`infra/assistant.ts` declares the table (on demand, AWS-owned encryption, the `byUpdated` GSI, the `expiresAt` TTL, point-in-time recovery on `qa` and production only) and the `Assistant` link, which grants the Shell's server what it does with the table, and `bedrock:InvokeModelWithResponseStream` on the stage's profile and the foundation models it routes to, nothing else. It looks the profile up by name: `poc-assistant-sonnet` on production, `poc-assistant-haiku` everywhere else. The Shell's environment:

| Variable                            | Holds                                                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `ASSISTANT_TABLE`                   | The table's name.                                                                                                                  |
| `ASSISTANT_MODEL`                   | `bedrock` (`fake` in e2e).                                                                                                         |
| `ASSISTANT_PROFILE_ARN`             | The stage's application inference profile, which is called.                                                                        |
| `ASSISTANT_MODEL_ID`                | Its foundation model's id (`anthropic.claude-haiku-…`), saved with each reply. It names the family, which the price table goes by. |
| `ASSISTANT_TIMEOUT_MS`              | The Shell's `server.timeout`, 120 s, passed to `repliesAction` as `timeoutMs`.                                                     |
| `ASSISTANT_DAILY_LIMIT_USD`         | The Daily limit in dollars of model spend: `1.00` on production, `0.25` everywhere else.                                           |
| `ASSISTANT_CONVERSATION_CAP_TOKENS` | The Conversation cap: 100,000 input tokens on every stage.                                                                         |

## Made by hand

Once per AWS account, before a stage's first deploy with the Assistant (its deploy fails until its profile exists). All in `eu-west-2`.

- [ ] **Model access**: Claude Haiku 5.5 (and, in production's account, Sonnet 5.5) is enabled in Bedrock, with Anthropic's first-use form submitted.
- [ ] **`poc-assistant-haiku`** (for `qa` and personal stages), copied from the `eu.` system profile:
  ```sh
  aws bedrock list-inference-profiles --region eu-west-2 --type-equals SYSTEM_DEFINED \
    --query "inferenceProfileSummaries[?starts_with(inferenceProfileId, 'eu.anthropic.claude-haiku-5-5')].inferenceProfileArn"
  aws bedrock create-inference-profile --region eu-west-2 \
    --inference-profile-name poc-assistant-haiku \
    --model-source copyFrom=<the eu. Haiku profile's ARN> \
    --tags key=poc:assistant,value=haiku
  ```
- [ ] **`poc-assistant-sonnet`** (for production), the same from the `eu.` Sonnet 5.5 profile, tagged `key=poc:assistant,value=sonnet`.
- [ ] **The `poc:assistant` cost allocation tag** is activated in Billing (it shows once tagged spend appears, up to a day later), so Budgets can filter on it.
- [ ] **Two email-only Budgets alerts**, monthly cost budgets on actual spend:
  - $50 on all Assistant spend: filter on tag `poc:assistant`, values `haiku` and `sonnet`;
  - $10 on the Haiku profile: filter on tag `poc:assistant`, value `haiku`.

## Things the code won't tell you

- **The Assistant's DynamoDB endpoint is its own setting**, `ASSISTANT_DYNAMODB_ENDPOINT`, never `AWS_ENDPOINT_URL_DYNAMODB`: e2e points that at its stub for the sign-out record, which would swallow the Assistant's table.
- **The panel lives in the Shell's layout**, which stays mounted as the User moves between Apps, so it stays open and its stream keeps reading.
- **A full page load gives the panel back** from `sessionStorage`, keyed by the User's id (the Impersonated User's during an Impersonation), once hydrated, so the server's render (closed) still matches. The draft lives in `useAssistantPanel`, not the composer, so it outlives closing the panel too. A Conversation whose reply was running when the page went away comes back with "Replying…", fetched every 2 s until the reply, which the server ran on and saved, lands. Sign-out clears every User's entry through `LiveAssistant.onSignOut`, which the header's sign-out form calls as it submits; signing out elsewhere doesn't, but the next User in the tab reads only their own key.
- **Minimising hides the panel rather than unmounting it**, so its draft and scroll are there when the pill restores it. The header's button counts a minimised panel as not open: it isn't pressed, clicking it restores the panel, and it shows the replying dot.
- **Where the User is comes from the window**, not the router: the Shell mirrors its App's Location and title with `history.replaceState` and `document.title` behind React Router's back, so the panel rereads it every half second while open, and afresh on each send.
