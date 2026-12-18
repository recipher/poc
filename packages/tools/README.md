# @poc/tools

What an App offers the Assistant: its Tools, each one thing the Assistant can look up or do as the signed-in User, and the two endpoints the Shell's server reaches them by. Worker is the model (`packages/worker/app/tools/`), and Account serves its own the same way. It depends on Zod, `@poc/auth` (the credential, [ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)) and `@poc/fga` (the asker), and never on Bedrock: an App knows nothing of the model. Only `@poc/tools/keys` needs Kysely.

## A Tool

`defineTool` takes a plain object in MCP's shape, which knows nothing of how it's reached: a `name`, a `description` for the model, `input` and `output` as Zod schemas, `kind`, `carriesHolidays`, and `run(input, context)` for one that reads, or `action`, `propose(input, context)`, `done(key, context)` and `do(input, context, key)` for one that acts.

- **One file each**, together in the App's `app/tools/`, beside its routes, with its test beside it. `app/tools/index.ts` lists them.
- **`kind` is `reads` or `acts`.** One that reads has `run`. One that acts can't be defined without `propose`, `do` and `done`, and has an `action`, what it does as a heading ("Request Leave").
- **A Tool that acts runs one `step` a call**, and is refused without one. `propose` runs every check `do` would and writes nothing: it returns a `summary`, one line stating everything `do` will do with this input, and a `fingerprint` of what the summary was worked out from, in a form the App chooses, and may return a `link`, the Shell path where the User would see it once done, which the card offers when nobody can tell whether it was. The call answers them with the Tool's `action` as its `proposal`. `do` does it, and returns the Tool's `output`. A refusal from `propose` reaches the model. The Shell only ever asks a model's call to `propose`, and asks for `do` only on the User's Confirm ([ADR 0094](../../docs/adr/0094-an-action-is-proposed-by-its-app-held-by-the-shell-and-done-once-on-the-users-confirm.md)).
- **`do` runs what was shown, once** (`callTool`). Its call carries a `key` and the `fingerprint` the User confirmed, and is refused without them. A key that has done something already answers what it did then, from `done`, and nothing more happens. Otherwise `propose` runs afresh, behind the tool gate asked afresh: its refusal is passed on, and a fingerprint that differs answers the new `proposal` with nothing done. Only then does `do` run. Before it answers that nothing was done (a refusal, or a changed proposal), it asks `done` once more: a first call still running may have finished meanwhile, after which a fresh look would refuse or differ. See [the keys table](#the-keys-table).
- **The ordering is `callTool`'s; the key is the Tool's.** Nothing checks that `do` stored its key: a `do` that writes without `storeKey` in the same transaction runs again on Try again, and a `done` that doesn't filter by the User answers one User what another did.
- **Once `do` has begun, nobody can say nothing was done.** Whatever it throws, FGA's silence included, is thrown on as a `DoFailed`, so the endpoint answers 500 and never its 503 `unavailable`, which is the App's word that it ran nothing. The Shell then says it couldn't tell, and Try again asks `done`.
- **`context` is whatever the App hands its Tools**, typed by the second parameter of `run`: its data, read as the request's User, and their asker, the same two a loader takes from the request's context.
- **A Tool has no permission or validation rule of its own.** It calls the same data functions and FGA lists as the App's loaders, so it can't see more than the pages. A rule that sits in a loader moves into the App's data layer, and both use it.
- **Anything `run` returns beyond `output` is removed** before it leaves the App, so a column added later can't reach the model by accident. A result that doesn't fit `output` throws, and nothing is sent.
- **`note`** is the one optional field at the top of a result, for a sentence that depends on what the call found: declare it first, `z.object({ note, … })`. The Shell never reads it.
- **Refusals** are returned, not thrown: `notFound("Worker")` for a record that doesn't exist or that the User may not see, in one wording for both, so the answer never says which; `refuse("…")` for anything else, in words the model can pass on, and that a User can read: of a Tool that acts, they're shown on the card when `do` is refused. `@poc/tools`' own refusals of a call it can't run as made (no `step`, or `do` without its key and fingerprint) have the reason `invalid_call`, and are never shown.
- **A list holds at most `listSize` rows a page, with its exact total.**
- **A link is a Shell path under a key named `link`**, or one ending in `Link` or `_link` (`listLink`), for each record the User may open and none where they may not: `shellPath` from `@poc/frame/shell`. The Assistant's panel makes a link in a reply clickable only if a Tool returned its address under such a key ([`@poc/assistant`](../assistant/README.md#tools)), so an address put anywhere else in a result shows as text.
- **`carriesHolidays`** says its results carry Holidays' data, which a lapsed HolidayAPI licence has to purge.

## The endpoints

`toolEndpoints({ slug, tools, checkCredential, context })`, from `@poc/tools/react-router.server`, gives a React Router App both, as the envelope (`src/envelope.ts`) says. The envelope is part of the Shell–App contract ([`@poc/frame`'s README](../frame/README.md#the-contract)): change it additively. The Tools aren't: an App adds, renames or drops one by itself.

| Request              | Answers                                                                                                                                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /tools`         | 200 `{ tools }`: each Tool's `name`, `description`, `input` (JSON Schema), `kind`, `holidays`                                                                                                                                                              |
| `POST /tools/<name>` | 200 `{ result }`, or 200 `{ refusal: { reason, message } }` for the model to correct or explain; at a Tool that acts' `propose` step, 200 `{ proposal }` (`Proposed`), and at its `do` step too where that's no longer what the call's `fingerprint` is of |
| either               | 401 `{ error: "credential" }`: no credential, a refused one, or a signed-out User                                                                                                                                                                          |
|                      | 403 `{ error: "not_permitted" }`: the User may not use the App's Tools                                                                                                                                                                                     |
|                      | 404 `{ error: "no_such_tool" }`                                                                                                                                                                                                                            |
|                      | 503 `{ error: "maintenance", maintenance: true }` under Maintenance, with `Retry-After`                                                                                                                                                                    |
|                      | 503 `{ error: "unavailable" }`: FGA, or a record the credential's check reads, didn't answer, and nothing ran: never answered once a `do` has begun                                                                                                        |

- **The credential travels in `X-Poc-Credential`** (`credentialHeader`), never `Authorization`, which a CDN may replace on its way to the App's server. The body of a run is `{ "input": … }`, with the `step` of a Tool that acts (`propose` or `do`), `do`'s `key` and `fingerprint`, and an optional `asked: { conversation, reply }`, the ids of the Conversation and reply the call is for, which the App only logs.
- **Each call that reaches a Tool is logged**, as one line of JSON (`ToolCallLog`, `logToolCall`): the Tool, the App, the User's `sub`, the Conversation and reply ids (only if they're fit to log), how long it took, the outcome and, for a result, its row count (`rowCount`: the length of the first list at its top, or 1). Never the input or the result. `toolEndpoints`' `logCall` replaces it.
- **Only the credential is accepted.** A Session cookie is never read there, and nothing redirects to sign in. There's no dev-only bypass: use [the script](#running-a-tool-by-hand). It holds twice over: the wrapped middleware reads the path as the router matches it, in any case and percent-decoded (`/Tools`, `/%74ools`), and each route answers 401 itself unless the credential was checked for the request, so a path the middleware took for a page's can't reach a Tool by a Session.
- **The root's middleware stays**, with three entries wrapped (`tools.maintenance(…)`, `tools.signIn(…)`, `tools.gate(…)`: Worker's `app/root.tsx`), so a tool endpoint gets Maintenance as the marked 503, the credential's check in place of sign-in, and the tool gate in place of the App gate. Everything between runs as it does for a page, since the credential's User, `sid` and Impersonation are put in context as sign-in puts a Session's.
- **Two resource routes**: `route("tools", …)` exporting `tools.list.loader`, and `route("tools/:name", …)` exporting `tools.run.action`.
- **An App that can't check a credential** (no public key or stage, or a record it couldn't read) answers 503, not 401: the User needn't sign in again. The refusal's reason is logged, never the credential.
- **Each App adds one route test** showing both endpoints refuse a request without the credential (Worker's `app/routes/tools.test.ts`).

## The keys table

A Tool that acts does it once for a key, however often it's asked: a double click, a second tab or a retry after no answer all send the same one. `@poc/tools/keys` gives an App with a database the table and the two functions that keep it:

- **`toolKeysMigration`** creates `tool_keys`, for the App's own migrations list under a name of its own. Rows are kept for good: the App's database role may add one and never change or delete it ([`@poc/db`](../db/README.md)).
- **`do` calls `storeKey` in the same transaction as what it writes**, with the id of the record it made, so a rollback loses both. A key already stored fails the insert and so the whole write: of two calls racing with one key, one does it and the other throws, and asking again answers what the first did.
- **`done` calls `recordIdOfKey`** and builds the Tool's output from the record it names, or answers nothing where there's none. A key another User stored isn't theirs to read, and can't be stored again.

## The tool gate

Every tool endpoint asks `can_use_tools` on `app:<slug>` through `mayUseTools`, the one gate, which `toolEndpoints`, the test helper and the script all go through. The model gives it to whoever holds `can_view` on the App, and to a `tool_user`, a relation that accepts every User ([`@poc/fga`'s README](../fga/README.md#the-model)). A "no" is a 403 and FGA's silence a 503.

## Testing a Tool

`toolsAs({ slug, tools, asker, context })`, from `@poc/tools/testing`, runs a Tool as a given User, through the gate, the input's check and the output's stripping, with no HTTP: `run(name, input, { step, key, fingerprint })` answers the endpoint's status and, with 200, the result and its `bytes`, the refusal, or the proposal. An App wraps it once for its own context (Worker's `app/test/tools.ts`), over its real test database and `fakeAsker` grants.

Each Tool's test asserts a full page, with 26-character ids and long names, is under `resultLimitBytes`, the most the Shell hands the model: a larger result is refused to the model as too much and isn't kept.

## What an App commits for the live checks

The Assistant's live checks hand the real models each App's Tools without running the App ([`@poc/assistant`'s README](../assistant/README.md#live-checks)), so an App commits two files beside its Tools, and one test file holds them true (Worker's `app/tools/committed.test.ts` is the one to copy):

- **`tools.json`**, what its listing endpoint gives, as a file snapshot: after adding a Tool or changing a description, run the test with `-u` (`npx vitest run app/tools/committed.test.ts -u`) and commit what it writes. Prettier leaves it alone.
- **`examples.json`**, a few example results for each Tool, each under a name a case can ask for: `{ "find_workers": { "nobody-found": { … } } }`. `exampleProblems(tools, examples)`, from `@poc/tools/testing`, lists what's wrong with them: a Tool with no example, an example that isn't its Tool's declared output or has a field the Tool would strip, or one over 16 KB. Take them from the Tool itself, run over the seed data (`npm run tool`).

## The Shell's side

`@poc/tools/client` is how the Shell's server reaches the Apps' Tools ([ADR 0092](../../docs/adr/0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md)): the `AppTools` interface, `list(app, credential)` and `run(app, { name, input, step, key, fingerprint, asked }, credential)`, and `httpAppTools({ urlOf })`, which speaks the envelope at each App's own address. Neither method throws. What an App answered is a `ToolOutcome`: its `result`, its `refusal`, its `proposal`, or why it gave none of them (`NotAnswered`: `credential` for a 401, `not-permitted` for a 403, `no-such-tool` for a 404, `maintenance` for a marked 503, and `unavailable` for anything else, with why, and `ranNothing` only for a 503 in the envelope's own words).

- **It never follows a redirect**, so an App that doesn't serve the endpoints, and answers with its sign-in, reads as not answering.
- **An App at a hostname under `localhost`** (`sst dev`, e2e) is asked at `localhost` itself, on its port: a browser resolves `worker.poc.localhost`, but Node may not.
- **`fakeAppTools({ worker: { tools, context } })`**, from `@poc/tools/testing`, is the same interface in memory, for the Shell's tests: no HTTP, credential check or tool gate, but the input's check, the output's stripping and `do`'s key and fingerprint. It records its `lists` and `calls`, `answer(app, …)` makes an App stop answering in a given way (or `"never"`, until the caller gives up), and `listing(app, tools)` has it list anything, malformed Tools included.

## Running a Tool by hand

`runToolScript`, from `@poc/tools/script`, runs one Tool as a given User and prints what the Shell would get and its size in bytes. A Tool that acts takes `--step propose` or `--step do`: `do` proposes first, prints what it would do, then really does it, under a key of its own making. Each App has a thin script that gives it the local database and the local OpenFGA's `dev` store ([docs/development.md](../../docs/development.md#running-a-tool-by-hand)).
