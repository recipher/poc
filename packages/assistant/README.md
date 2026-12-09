# @poc/assistant

The **Assistant**: the panel a User talks to it from, in the Shell, and the server side behind the Shell's `/assistant/*` routes ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)). The Shell keeps only thin route modules (`packages/shell/app/routes/assistant-*.ts`), which call this package's factories with real dependencies (`packages/shell/app/lib/assistant.server.ts`), and places the panel in its layout. Words are the Assistant glossary's (`docs/glossary/assistant.md`): "Claude" appears only in code that talks to the model.

## Entry points

`package.json`'s `exports`:

- **`@poc/assistant`** (`src/index.ts`): what the panel and the server share, browser-safe. The routes' paths, the message limit and title length, the request and refusal shapes, and the SSE encoding (`src/sse.ts`).
- **`@poc/assistant/server`** (`src/server/`): for the Shell's server.
- **`@poc/assistant/panel`** (`src/panel/`): for the Shell's layout.
- **`@poc/assistant/testing`** (`src/testing/`): for this package's route tests, and any other test that needs a table.

## Modules

### Server (`src/server/`)

| Module            | What it holds                                                                                                                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `table.ts`        | `assistantTable`, the table's keys, GSI (`byUpdated`) and TTL in `sst.aws.Dynamo`'s shape, so infra and the local table share one definition; `createLocalTable` makes it in DynamoDB Local.             |
| `client.ts`       | `dynamoClient(endpoint?)`: DynamoDB Local at `endpoint` with dummy credentials, or DynamoDB with the environment's.                                                                                      |
| `store.ts`        | The `ConversationStore` interface and its DynamoDB adapter: Conversations, owned by a `userSub`, and their messages, User or Assistant.                                                                  |
| `model.ts`        | The `Model` interface: given the system prompt and the turns, it streams text deltas and ends with `usage`, or throws. It honours an abort signal.                                                       |
| `fake-model.ts`   | `fakeModel()`, which streams canned text a word at a time with made-up usage. Tests can `hold()`/`release()` it, `fail()` it, `slow()` it and read its `requests`. It's also what `sst dev` and e2e run. |
| `prompt.ts`       | The fixed `systemPrompt`, and `contextLine`, the `[In Worker at /worker/jobs/42, "Job 42"]` put before each User turn.                                                                                   |
| `origin.ts`       | `fromShell`, the `Origin` check every non-GET route makes.                                                                                                                                               |
| `replies.ts`      | `repliesAction`, `POST /assistant/replies`'s handler factory.                                                                                                                                            |
| `stop.ts`         | `stopAction`, `POST /assistant/replies/stop`'s: sets the stop flag on the User's in-flight marker.                                                                                                       |
| `conversation.ts` | `conversationLoader`, `GET /assistant/conversations/:id`'s: one Conversation's messages, and whether a reply is in flight for it.                                                                        |

### Panel (`src/panel/`)

| Module                    | What it holds                                                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `use-assistant-panel.tsx` | `useAssistantPanel(current)`, the entry point: the header button's state (`@poc/chrome`'s `LiveAssistant`) and the panel to render over the page.                        |
| `use-conversation.ts`     | The Conversation on screen, `send`, which posts to the reply route and reads the stream in, `stop` and `tryAgain`.                                                       |
| `where.ts`                | Where the User is (App, Location, page title), read from the window, and its label, `Worker · /jobs/42`.                                                                 |
| `assistant-panel.tsx`     | The floating window: title bar, transcript, location chip and composer. Full screen, with no Minimise, below `sm`.                                                       |
| `pill.tsx`                | The minimised panel: a pill with the Conversation's title, or "Replying…", that restores it.                                                                             |
| `use-narrow.ts`           | Whether the screen is below Tailwind's `sm`, from `matchMedia`.                                                                                                          |
| `transcript.tsx`          | The messages: the empty state, User messages labelled with where they were sent from, and replies with dots, then the cursor, then "Stopped" or an alert with Try again. |
| `composer.tsx`            | The text box, Send (Stop while a reply streams), and the counter.                                                                                                        |

The header's button itself is `@poc/chrome`'s `AssistantButton`, so an Isolated App's header draws it inert without depending on this package.

## The table

One table, keyed as ADR 0040 and the spec (#406) set out:

- A **Conversation** is `pk = USER#<sub>`, `sk = CONV#<id>`, with its `title`, `created` and `updated`. Only Conversations have `updated`, so the `byUpdated` GSI on (`pk`, `updated`) lists a User's Conversations and nothing else.
- A **message** is `pk = CONV#<id>`, `sk = MSG#<ulid>`. A reply's `endReason` is `complete`, `stopped`, `failed` or `timed out`.
- The **in-flight marker** is `pk = USER#<sub>`, `sk = REPLYING`: the Conversation replying, the reply's id and a `stop` flag, with `expiresAt` at the Shell's timeout. DynamoDB's TTL deletes an expired marker late, so the store treats one past `expiresAt` as gone. Ids are monotonic ULIDs from the route's clock, so a Conversation's messages read back in order even when the clock is fixed.
- The owner is always the Session's `sub`, the Impersonated User's during an Impersonation; the Impersonator's `sub` goes on each User message they send, as `impersonatorSub`.

## The reply route

`repliesAction({ store, model, now, shellUrl, pingEveryMs, timeoutMs, stopCheckEveryMs })` returns a React Router action:

- **Refuses before calling the model**, with a JSON `{ error }` (`RefusalError`): 403 from another origin, 400 `invalid` or `message-too-long`, 404 `not-found` for a Conversation that isn't the User's, and 409 `replying` while the User has a reply in flight, in any tab.
- **One reply in flight per User**: it claims the in-flight marker with a conditional write before saving anything, and clears it once the reply is saved, however it ended.
- **How a reply ends**: `complete`; `stopped`, when the marker's stop flag is set (checked every `stopCheckEveryMs`, 1 s); `timed out`, at 90% of `timeoutMs` (the Shell's timeout, 120 s), leaving time to save before the server gives up; or `failed`, when the model throws. Each is saved with whatever text streamed, and sent in the stream's `end`. The route stops waiting on the model as soon as it's aborted, even if the model is slow to honour the signal.
- **Try again**: `retry: true` replies again to the Conversation's last User message, when its last reply failed or timed out, without saving the message again. The model's history leaves out failed, timed-out and empty replies, joining the User turns either side.
- **Saves the User's message first**, then streams SSE: `conversation` (id and title), `text` deltas, a `: ping` comment every 15 s, and `end` with the end reason. The reply is saved once, at the end, with its model id and usage.
- **Ignores a client disconnect.** The model runs in a promise the response doesn't own, and writing to a cancelled stream is dropped, so the reply runs on and is saved. SST's Lambda gives the request no abort signal anyway (#406).

## Testing

- **Route tests** (`src/server/*.test.ts`, the `server` Vitest project, under Node) call the factories with a `Request` and a `RouterContextProvider` holding the Session, as the Shell's Page views tests do. Each file calls `localTable()` at the top level for a fresh table in DynamoDB Local (deleted after the file), with `fakeModel()` and a fixed clock. The global setup brings the local containers up (`@poc/db/local`'s `up()`), so `npm test` needs Docker.
- **Panel tests** (`src/panel/*.test.tsx`, the `panel` project, under jsdom) render `useAssistantPanel` with chrome's `AssistantButton`, with `fetch` stubbed by a stream the test feeds with `encodeReplyEvent`.
- **e2e** (`packages/e2e/tests/assistant.spec.ts`) runs the Shell on DynamoDB Local and the fake model, slowed to a word every 150 ms.
- Nothing calls Bedrock.

## Running locally

DynamoDB Local is a service in `@poc/db`'s Compose file, on port 8100 (`DYNAMODB_PORT`), started by `npm run db:up` with Postgres. Under `sst dev` and e2e the Shell gets `infra/local-assistant.ts`'s environment: a table name, DynamoDB Local's endpoint and the fake model. The Shell makes the table on first use. Without `ASSISTANT_TABLE`, the Shell's Assistant routes answer 503.

## Things the code won't tell you

- **The Assistant's DynamoDB endpoint is its own setting**, `ASSISTANT_DYNAMODB_ENDPOINT`, never `AWS_ENDPOINT_URL_DYNAMODB`: e2e points that at its stub for the sign-out record, which would swallow the Assistant's table.
- **The panel lives in the Shell's layout**, which stays mounted as the User moves between Apps, so it stays open and its stream keeps reading.
- **Minimising hides the panel rather than unmounting it**, so its draft and scroll are there when the pill restores it. The header's button counts a minimised panel as not open: it isn't pressed, clicking it restores the panel, and it shows the replying dot.
- **Where the User is comes from the window**, not the router: the Shell mirrors its App's Location and title with `history.replaceState` and `document.title` behind React Router's back, so the panel rereads it every half second while open, and afresh on each send.
