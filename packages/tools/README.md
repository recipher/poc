# @poc/tools

What an App offers the Assistant and External agents: its Tools, each one thing they can look up or do as the User, and the two endpoints the Shell’s server and the MCP gateway ([`@poc/gateway`](../gateway/README.md)) reach them by. Worker is the model (`packages/worker/app/tools/`), and Account serves its own the same way. It depends on Zod, `@poc/auth` (the credential, [ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)) and `@poc/fga` (the asker), and never on Bedrock: an App knows nothing of the model. Only `@poc/tools/keys` needs Kysely.

## A Tool

`defineTool` (`src/tool.ts`) takes a plain object in MCP’s shape, which knows nothing of how it’s reached: `kind: "reads"` runs via `run`, while `kind: "acts"` requires `propose`, `do`, `done` and an `action` heading.

- **One file each**, together in the App’s `app/tools/`, beside its routes, with its test beside it. `app/tools/index.ts` lists them.
- **A Tool that acts runs one `step` a call**, and is refused without one. `propose` runs every check `do` would and writes nothing: it returns a `summary`, a `fingerprint` of what the summary was worked out from, and an optional `link` (the Shell path where the User would see it once done, offered on the card when nobody can tell whether it was). `do` does it and returns the Tool’s `output`. A refusal from `propose` reaches the model. The Shell only ever asks a model’s call to `propose`, and asks for `do` only on the User’s Confirm ([ADR 0094](../../docs/adr/0094-an-action-is-proposed-by-its-app-held-by-the-shell-and-done-once-on-the-users-confirm.md)).
- **`do` runs what was shown, once** (`callTool`). Its call carries a `key` and the `fingerprint` the User confirmed, and is refused without them. A key that has done something already answers what it did then, from `done`, and nothing more happens. Otherwise `propose` runs afresh, behind the tool gate asked afresh: its refusal is passed on, and a fingerprint that differs answers the new `proposal` with nothing done. Only then does `do` run, handed that fingerprint: a `do` whose records can change between that fresh look and its write works out what it’s about to do again where it writes, and returns `outOfDate(…)` with nothing written where it differs, which is answered as a new `proposal` too. Before it answers that nothing was done (a refusal, or a changed proposal), it asks `done` once more: a first call still running may have finished meanwhile, after which a fresh look would refuse or differ. See [the keys table](#the-keys-table).
- **The ordering is `callTool`‘s; the key is the Tool’s.** Nothing checks that `do` stored its key: a `do` that writes without `storeKey` in the same transaction runs again on Try again, and a `done` that doesn’t filter by the User answers one User what another did.
- **Once `do` has begun, nobody can say nothing was done.** Whatever it throws, FGA’s silence included, is thrown on as a `DoFailed`, so the endpoint answers 500 and never its 503 `unavailable`, which is the App’s word that it ran nothing. The Shell then says it couldn’t tell, and Try again asks `done`.
- **`context` is whatever the App hands its Tools**, typed by the second parameter of `run`: its data, read as the request’s User, and their asker, the same two a loader takes from the request’s context.
- **A Tool has no permission or validation rule of its own.** It calls the same data functions and FGA lists as the App’s loaders, so it can’t see more than the pages. A rule that sits in a loader moves into the App’s data layer, and both use it.
- **Anything `run` returns beyond `output` is removed** before it leaves the App, so a column added later can’t reach the model by accident. A result that doesn’t fit `output` throws, and nothing is sent.
- **Its words suit the Assistant and an External agent alike**: no name, description, `note` or schema mentions the Assistant or its card, which only the Assistant’s prompt does. Speak to the model as “you”. `@poc/assistant`‘s `src/checks/apps.test.ts` holds every App’s committed files to it.
- **`note`** is the one optional field at the top of a result, for a sentence that depends on what the call found: declare it first, `z.object({ note, … })`. The Shell never reads it.
- **Refusals** are returned, not thrown: `notFound("Worker")` for a record that doesn’t exist or that the User may not see, in one wording for both, so the answer never says which; `refuse("…")` for anything else, in words the model can pass on, and that a User can read: of a Tool that acts, they’re shown on the card when `do` is refused. `@poc/tools`‘ own refusals of a call it can’t run as made (no `step`, `do` without its key and fingerprint, or [the gateway’s credential](#the-endpoints) asking for more than a read) have the reason `invalid_call`, and are never shown. Input that doesn’t fit the Tool’s `input` is refused before `run`, as `invalid_input`: the message says which fields and why, then ends with one sentence on what to send instead (`invalidInput`), where an id comes from if a field said the value sent wasn’t one, and otherwise to check the Tool’s description.
- **An id is taken as `recordId`**, which refuses a name as `invalid_input` for the model to correct: only a `find_` Tool matches a name, and FGA can’t be asked about one.
- **A list holds at most `listSize` rows a page, with its exact total.** Use `src/tool.ts`’s paging helpers (`searchText`, `pageNumber`, `pageFields`) for `find_` Tools.
- **A link is a Shell path under a key named `link`**, or one ending in `Link` or `_link` (`listLink`), for each record the User may open and none where they may not: `shellPath` from `@poc/frame/shell`. The Assistant’s panel makes a link in a reply clickable only if a Tool returned its address under such a key ([`@poc/assistant`](../assistant/README.md#tools)), and the gateway makes only those full addresses, so an address put anywhere else in a result shows as text.
- **`carriesHolidays`** says its results carry Holidays’ data, which a lapsed HolidayAPI licence has to purge.

## The endpoints

`toolEndpoints`, from `@poc/tools/react-router.server`, gives a React Router App both, as the envelope (`src/envelope.ts`) says. The envelope is part of the Shell–App contract ([`@poc/frame`’s README](../frame/README.md#the-contract)): change it additively. The Tools aren’t: an App adds, renames or drops one by itself.

| Request              | Answers                                                                                                                                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /tools`         | 200 `{ tools }`: each Tool’s `name`, `description`, `input` (JSON Schema), `kind`, `carriesHolidays` and its Contract level 2 alias `holidays`                                                                                                             |
| `POST /tools/<name>` | 200 `{ result }`, or 200 `{ refusal: { reason, message } }` for the model to correct or explain; at a Tool that acts’ `propose` step, 200 `{ proposal }` (`Proposed`), and at its `do` step too where that’s no longer what the call’s `fingerprint` is of |
| either               | 401 `{ error: "credential" }`: no credential, a refused one, or a signed-out User                                                                                                                                                                          |
|                      | 403 `{ error: "not_permitted" }`: the User may not use the App’s Tools                                                                                                                                                                                     |
|                      | 404 `{ error: "no_such_tool" }`                                                                                                                                                                                                                            |
|                      | 503 `{ error: "maintenance", maintenance: true }` under Maintenance, with `Retry-After`                                                                                                                                                                    |
|                      | 503 `{ error: "unavailable" }`: FGA, or a record the credential’s check reads, didn’t answer, and nothing ran: never answered once a `do` has begun                                                                                                        |

- **The credential is the Shell’s or the MCP gateway’s**, for the Assistant or an **External agent** ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)). The App’s check tells them apart, and the gateway’s has no `sid` and no Impersonation.
- **The gateway’s credential only reads.** With it a Tool runs only if its `kind` is `reads`. One that acts or doesn’t say, and any call with a `propose` or `do` step, is refused as `invalid_call` before anything of the Tool runs, its input’s check included. `toolEndpoints` decides it from what the credential’s check found, never from the call: only a credential with a `sid`, which only the Shell’s check gives, and no `from` may act. So a stand-in for the Shell’s credential in a test needs a `sid`.
- **The credential travels in `X-Poc-Credential`** (`credentialHeader`), never `Authorization`, which a CDN may replace on its way to the App’s server. The body of a run is `{ "input": … }`, with the `step` of a Tool that acts (`propose` or `do`), `do`‘s `key` and `fingerprint`, and an optional `asked: { conversation, reply }`, the ids of the Conversation and reply the call is for, which the App only logs.
- **Each call that reaches a Tool is logged** as one line of JSON (`logToolCall`, replaceable via `logCall`): tool, App, User’s `sub`, valid Conversation/reply ids, duration, outcome and row count — never the input or the result.
- **Only the credential is accepted.** A Session cookie is never read there, and nothing redirects to sign in. There’s no dev-only bypass: use [the script](#running-a-tool-by-hand). It holds twice over: the wrapped middleware reads the path as the router matches it, in any case and percent-decoded (`/Tools`, `/%74ools`), and each route answers 401 itself unless the credential was checked for the request, so a path the middleware took for a page’s can’t reach a Tool by a Session.
- **The credential is accepted nowhere else.** A tool endpoint’s path is exactly `/tools` or `/tools/<name>`, with or without a trailing slash. Every other path under `/tools/` is a page’s, with the App’s own sign-in and App gate: a deeper one (`/tools/a/b`), and one ending `.data`, which React Router answers with the root loader’s data. So the tool gate, which may let by Users the App gate doesn’t, opens nothing but the Tools.
- **The root’s middleware stays**, with three entries wrapped (`tools.maintenance(…)`, `tools.signIn(…)`, `tools.gate(…)`: Worker’s `app/root.tsx`), so a tool endpoint gets Maintenance as the marked 503, the credential’s check in place of sign-in, and the tool gate in place of the App gate. Everything between runs as it does for a page, since the credential’s User, `sid` and Impersonation are put in context as sign-in puts a Session’s.
- **Two resource routes**: `route("tools", …)` exporting `tools.list.loader`, and `route("tools/:name", …)` exporting `tools.run.action`.
- **An App that can’t check a credential** (no public key or stage, or a record it couldn’t read) answers 503, not 401: the User needn’t sign in again. The refusal’s reason is logged, never the credential.
- **Each App adds two route tests**: one with the gateway’s credential, accepted, refused, and refused a step (Worker’s `app/routes/tools.gateway.test.ts`), and one (Worker’s `app/routes/tools.test.ts`) showing both endpoints refuse a request without the credential, and that a credential gets nothing of the root’s loader at another path under `/tools/`. `appServer`, from `@poc/tools/react-router.testing`, serves the App’s root and endpoints for it as the built server does.

## What Home reads

[Home](../home)’s server reads what it shows a User of an App from that App’s `GET /home`, with a credential of its own ([ADR 0107](../../docs/adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)). `homeEndpoint`, from `@poc/tools/react-router.server`, gives an App that endpoint. Time, Entities and Files are the ones that have it.

- **It’s not a Tool.** It shares the Tools’ header, their errors but for `no_such_tool`, and the code that checks a credential in place of sign-in (`src/endpoint.server.ts`), and nothing else: it isn’t in the envelope, the listing or the tool gate.
- **Neither takes the other’s credential.** Each has its own check and its own mark on the request that one was checked, which only its own routes accept. So give `checkHomeCredential` to `homeEndpoint` alone, and `checkCredential` to `toolEndpoints` alone ([why](../auth/README.md#homes-credential)).
- **It wraps the root’s same three entries, around the Tools’**: `home.maintenance(tools.maintenance(…))`, `home.signIn(tools.signIn(…))` and `home.gate(tools.gate(…))`, at `/home` as the router matches it and nowhere else. `route("home", …)` exports `home.loader`, which answers 401 itself to a request that came any other way, `/home.data` included.
- **What Time answers is a shape here**, `timeSummary` in `@poc/tools/time-home`: Time’s types and its test of `GET /home` are by it, Home checks each answer by it, and Home’s sample answers, which the e2e stand-in gives too, are typed by it. So one that no longer fits the others fails a check. Time runs the shape it last vendored, and a deploy apart from Home’s, so change it by expand and contract (`src/time-home.ts` says how), and re-vendor Time.
- **What Files answers is one too**, `filesSummary` in `@poc/tools/files-home`, used and changed the same way: numbers alone, never a title, a File kind or a name ([ADR 0108](../../docs/adr/0108-home-reads-copies-first-and-streams-only-what-another-app-must-work-out.md)).

## The keys table

A Tool that acts does it once for a key, however often it’s asked: a double click, a second tab or a retry after no answer all send the same one. `@poc/tools/keys` gives an App with a database the table and the two functions that keep it:

- **`toolKeysMigration`** creates `tool_keys`, for the App’s own migrations list under a name of its own. Rows are kept for good: the App’s database role may add one and never change or delete it ([`@poc/db`](../db/README.md)).
- **`do` calls `storeKey` in the same transaction as what it writes**, with the id of the record it made, so a rollback loses both. A key already stored fails the insert and so the whole write: of two calls racing with one key, one does it and the other throws, and asking again answers what the first did.
- **`done` calls `recordIdOfKey`** and builds the Tool’s output from the record it names, or answers nothing where there’s none. A key another User stored isn’t theirs to read, and can’t be stored again: `do`, which runs only once `done` finds nothing, refuses a key already stored (Time’s `request_leave` does), and the table’s primary key backs that up.

## The tool gate

Every tool endpoint asks `can_use_tools` on `app:<slug>` through `mayUseTools`, the one gate, which `toolEndpoints`, the test helper and the script all go through. The model gives it to whoever holds `can_view` on the App, and to a `tool_user`, a relation that accepts every User ([`@poc/fga`‘s README](../fga/README.md#the-model)). A “no” is a 403 and FGA’s silence a 503.

## Testing a Tool

`toolsAs`, from `@poc/tools/testing`, runs a Tool as a given User, through the gate, the input’s check and the output’s stripping, with no HTTP. An App wraps it once for its own context (Worker’s `app/test/tools.ts`), over its real test database and `fakeAsker` grants.

Each Tool’s test asserts a full page, with 26-character ids and long names, is under `resultLimitBytes`, the most the Shell hands the model: a larger result is refused to the model as too much and isn’t kept.

## What an App commits for the live checks

The Assistant’s live checks hand the real models each App’s Tools without running the App ([`@poc/assistant`‘s README](../assistant/README.md#live-checks)), so an App commits two files beside its Tools, and one test file holds them true (Worker’s `app/tools/committed.test.ts` is the one to copy):

- **`tools.json`**, what its listing endpoint gives, as a file snapshot: after adding a Tool or changing a description, run the test with `-u` (`npx vitest run app/tools/committed.test.ts -u`) and commit what it writes. Prettier leaves it alone.
- **`examples.json`**, a few example results for each Tool, each under a name a case can ask for: `{ "find_workers": { "nobody-found": { … } } }`. `exampleProblems(tools, examples)`, from `@poc/tools/testing`, lists what’s wrong with them: a Tool with no example, an example that isn’t its Tool’s declared output or has a field the Tool would strip, or one over 16 KB. Take them from the Tool itself, run over the seed data (`npm run tool`).

## The caller’s side

`@poc/tools/client` is how the Shell’s server and the MCP gateway reach the Apps’ Tools ([ADR 0092](../../docs/adr/0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md)): `AppTools` and `httpAppTools`, speaking the envelope at each App’s own address. Neither method throws; every failure returns a typed `Unanswered` outcome (`ranNothing` is true only for a 503 in the envelope’s own words).

- **The sentences for what gave no answer** live here too, so the Assistant and the gateway say the same.
- **It never follows a redirect**, so an App that doesn’t serve the endpoints, and answers with its sign-in, reads as not answering.
- **An App at a hostname under `localhost`** (`sst dev`, e2e) is asked at `localhost` itself, on its port: a browser resolves `worker.poc.localhost`, but Node may not.
- **`fakeAppTools`**, from `@poc/tools/testing`, is the same interface in memory, for the Shell’s and the gateway’s tests and the [gateway run locally](../gateway/README.md#running-it-locally): no HTTP, credential check or tool gate, but the input’s check, output stripping and `do`’s key and fingerprint, with hooks to simulate unanswered Apps or malformed listings.

### Gathering the lists

`toolGatherer`, from `@poc/tools/gather`, gathers the Apps’ lists over that client for whoever offers them on, and knows nothing of who that is.

- **Asked at once, waited for briefly**: every App with a stale cache entry is asked with a credential of the User’s and waited for briefly. An App that doesn’t answer in time keeps its last known list, or is left out if there is none. A 404 is an App that serves no Tools: it offers none.
- **One list for every User**, kept in the server’s memory. So a 403, which refuses one User alone, changes nothing kept and is cached for nobody: it’s reported only to the gathering whose credential asked, if that’s still waiting. Another User’s gathering waiting on the same request goes without the App that once. A caller that offers every User one list (`offersRefused`) keeps the App’s known Tools in it and is still told of the refusal.
- **What’s offered**: each Tool is named `<slug>_<name>`, preserving App and Tool order. Malformed, duplicate, caller-reserved or over-length names are dropped and logged, and the rest kept.
- **A list that comes after the wait** is kept all the same. The request runs on up to the limit (well inside the credential’s minute), and each App has at most one in-flight request at a time so concurrent gatherings share it. A request that fails or hits the limit keeps nothing and the next gathering asks afresh.
- **A server frozen mid-request**, as Lambda’s may be, gives the request up once it’s older than the limit by the clock: its answer is dropped and the next gathering asks afresh.
- **Each list that doesn’t come is logged once**, as a warning line of JSON (`"log":"tool-list"`). Successful lists, Maintenance and Apps without Tools log nothing.

## Running a Tool by hand

`runToolScript`, from `@poc/tools/script`, runs one Tool as a given User and prints what the Shell would get and its size in bytes. A Tool that acts takes `--step propose` or `--step do`: `do` proposes first, prints what it would do, then really does it, under a key of its own making. Each App has a thin script, run through `toolScript`, which takes the process’s own arguments, sets its exit code and closes the database either way, that gives it the local database and the local OpenFGA’s `dev` store ([docs/development/local.md](../../docs/development/local.md#running-a-tool-by-hand)).
