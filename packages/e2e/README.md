# @poc/e2e

The Playwright suite for the Shell and Apps together. It has no `test` script, so `npm test` skips it.

```sh
npx playwright install chromium firefox webkit   # first time
npm run e2e
npm run e2e -- tests/trail.spec.ts -g "search"   # Playwright's own arguments go after --
```

**One run at a time per machine.** Two runs would share the stub, servers, Novu and OpenFGA and fail each other, so `npm run e2e` (`scripts/run.ts`) holds a lock in the OS temp directory shared across every checkout and worktree: a second run stops at once and names the checkout holding it. A dead run’s stale lock is cleared automatically.

**Flakes are retried once and named.** Failed tests retry once (`retries: 1`) and any that then pass are listed as `flaky` in the summary: fix them or open an issue. Every failed attempt keeps its trace (`test-results/<test>/trace.zip`, opened with `npx playwright show-trace`). Most flakes are clicks or keystrokes landing before hydration: open Selects, Comboboxes and menus with `open` or `forms.ts` helpers (which retry), and wait for a framed App’s title (set once it hydrates and reports its Location) before typing into it. A test that drops an App’s Session and then navigates its frame refuses it its Nudges first, as `sign-in-fallback.spec.ts` does, since a revalidation then reloads the page the frame is leaving. Known occasional flake (~1 in 6 runs): `sign-in-fallback.spec.ts`’ “an App in a Bridge…” on Firefox, whose Bridge, Shell and Worker can take more than 10 s to hydrate late in a busy run (the Shell hides its frame until the App reports its Location).

It needs Docker (Postgres, local Novu, local OpenFGA) and ports 3000, 3002 and 8025 for Novu and Mailpit, and no AWS or Auth0. `playwright.config.ts` starts every server (Shell, Apps, five in Isolation, MCP gateway and stub); ports and URLs live in `stub/config.ts`. It reuses servers already up, so it runs beside `npm run dev`.

**CI runs it nightly** (`.github/workflows/e2e.yml`, and on demand via “Run workflow”) as `npm run e2e -- --workers=2` on `ubuntu-latest` with no secrets. With `CI` set, all timeouts double (`tests/timeouts.ts`). Every run uploads `playwright-report` (HTML report + every failed attempt’s trace), as a run with a flake passes. Pull requests don’t wait for it.

**`npm run e2e` runs setup before Playwright reads its config**: it generates the stub’s self-signed certificate (trusted via `NODE_EXTRA_CA_CERTS`), sets up local Novu (writing `.novu-keys.json`; ~1 minute from cold) and local OpenFGA (writing `.fga-keys.json`). Servers read those keys on startup, so bare `npx playwright test` after `novu:down -- -v` fails on the missing file.

**Global setup** (`global-setup.ts`) then, on every run, resets the `e2e` FGA store, recreates each App’s e2e database from its seed, and deletes the stub’s Users’ Novu subscribers, so each run starts clean and never touches dev data.

**Maintenance has dedicated servers** ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md), [ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)), since each reads `POC_MAINTENANCE` on startup (`maintenanceUrls` in `stub/config.ts`). The Maintenance Shells share the Shell’s hostname, so `maintenance.spec.ts` signs in at the suite’s Shell first and they share its Session; the stub has no client for their ports.

## Users

The stub’s Users and which spec owns each are documented in `stub/config.ts` (`users`).

- **A User’s key is their `sub`** (and `user_id` in Access’s directory), so `"bob"` is a Session lookup, not a search term: search by surname, as `trail.spec.ts` does.
- **Outside its owning spec, sign in only as `alice`, `bob`, `tom`, `sanne`, `lucy`, `paula`, `wendy`, `adam` or `helen`.** `alice` is the `e2e` store’s sole Administrator (default fixture `user`); `lucy` owns nothing and no spec makes her an Owner; `bob` is made an Owner by `notifications.spec.ts`, so specs counting on seeing nothing should use `lucy`.
- **Access’s directory** (`stub/management.ts`) holds `alice`, `bob`, `carol` and `hana`, plus 60 “Member” Users and a nameless one.

## Writing a test

- Import `test` and `expect` from `tests/test.ts`. Its `user` fixture signs in as `alice`; `test.use({ user: "lucy" })` picks another, `null` signs out, and `test.use({ requireConsent: true })` makes silent sign-ins fail with `consent_required` until that client signs in at the top level. `signInAtStub` signs another context in and returns its Session’s `sid`.
- **Shared state needs your own Users.** Tests run in parallel against one stub, one directory, one Novu and one FGA store. A test that mutates a User (block, preferences, email, ownership, Administrator) adds its own User to `stub/config.ts` or uses throwaway records. Invitees’ names must contain neither `member` nor `okafor`, which `users.spec.ts` counts.
- **A Worker’s email is its Owner and unique**, so each stub User can own one Worker per run. New tests needing an Owner should use Accounts, whose Owner emails needn’t be unique.
- **Record Page views in a context of its own.** Reading a Trail records Page views into the reader’s Session, so `trail.spec.ts` records `bob`’s in one context, navigates to `about:blank` (firing `pagehide`), and reads the Trail as `alice` in another.
- **Wait for asynchronous delivery inside `toPass`**, reloading: Events, Trails, Novu messages and Mailpit email arrive a moment after the write’s page loads.
- **Filter Notifications and email by subject**: tests may notify the same User, and Mailpit keeps email across runs (including the `dev` organisation’s), so any address you change to must be unique per run.

## FGA

The real local OpenFGA, in its own `e2e` store ([ADR 0038](../../docs/adr/0038-local-openfga-keeps-its-tuples-in-the-local-postgres-in-fixed-stores-with-its-check-cache-on.md)). Global setup empties it and writes its fixed tuples (`alice` as Administrator) before recreating databases, whose seeding drains Worker’s and Account’s tuples to it. Entities doesn’t run here, so its HR and Account teams are written by hand, with `openTeam` and `archiveTeam` (`tests/operations-teams.ts`). Wiring is in `stub/fga.ts` and `playwright.config.ts`; FGA itself is in [`packages/fga/README.md`](../fga/README.md).

**Its check cache is on, at 10 s.** A spec asserting a User _lost_ access waits it out or asks past the cache (`tests/fga.ts`’ `canView`). A spec waiting for a User to _gain_ access reloads inside `toPass`.

## Databases

`global-setup.ts` brings up the local Postgres container and drops each App’s e2e database (`<app>_e2e` for each `DatabaseApp` in `infra/local-database.ts`) `WITH (FORCE)`, then creates, migrates and seeds it. Playwright starts servers first; a reused server’s connections are closed by the drop and it reconnects on the next page.

To add an App’s database: add it to `DatabaseApp` in `infra/local-database.ts`, its `LocalApp` to `global-setup.ts`, and `databaseLink` to its servers in `playwright.config.ts`.

## The stub

`stub/server.ts` (`https://localhost:5280`) is in two parts ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)):

- **[`@poc/stub`](../stub/README.md)**: OIDC provider, sign-out record, Impersonation and certificate. External Apps vendor it, so sign-in changes go there.
- **This package**: passes the suite’s clients and Users, and adds platform-only fakes — Management API (`stub/management.ts`, scoped per client), Change Password email (`stub/authentication.ts`), EventBridge (`stub/events.ts`) and Realtime (`stub/nudges.ts`), along with `/__test/*` endpoints.

The stub stands for the shared dev tenant where Email change is off; `emailChangeUsers` (`stub/config.ts`) enables it via `POC_EMAIL_CHANGE_FOR` for those throwaway Users. Confirming an Email change mutates that User’s email at the stub for the rest of the run, so those specs reset it via `POST /__test/reset-email` before and after.

## Events

The stub fakes EventBridge (`stub/events.ts`), routing `PutEvents` by `source` (and `detail-type` rules) to each subscriber’s real handler forked into its own process (`stub/subscriber.ts`), except Access doesn’t hear Worker’s and Account’s Events. Buffered subscribers receive a single-record SQS batch; Service receives the Event directly.

- **Nothing retries, and no sweep runs.** Handler errors are logged in the stub’s output and dropped; failed drains stay in the outbox.
- **Subscribers run under plain Node type stripping**, so their import chains need `.ts` extensions, `import type`, and no enums. `scripts/node-loads.test.ts` (at the root) verifies this during `npm test`.
- **External Apps don’t run here**, so specs put hand-made Events onto the stub’s `PutEvents` directly (`tests/bus.ts`).

## Nudges

The stub fakes `Realtime` (`stub/nudges.ts`) with an MQTT 3.1.1 broker (aedes) at `wss://localhost:5280/mqtt` that accepts any token and refuses browser publishes, as IoT does. After routing an Event, it publishes the corresponding Nudge on the owning App’s topic.

- **Nothing replays a Nudge sent before a page subscribed.** Open the listening page first and wait for `data-nudges="connected"` on its App’s `<html>` before writing in another page.
- **Reuse caveat**: a stub left running from before a broker change is reused (`reuseExistingServer`); stop it first.

## Notifications

The real local Novu in its own `e2e` organisation ([ADR 0022](../../docs/adr/0022-local-dev-and-e2e-run-novu-in-docker.md)), sending email to Mailpit. Read them with `tests/novu.ts` (a step `canceled` by a preference proves the trigger reached Novu and sent nothing) and `tests/mailpit.ts`.

- **Counts are per User**, so each Notification test targets a User no other test notifies. FGA shows only Apps the User sees, so a User must own an Account before Worker’s or Account’s Notification rows show.
- **The bell**: wait for `data-connected="true"` before making the Change, then for its accessible name to update without reload. Radix hides the rest of the page from the accessibility tree while the sheet is open, so read the count with it closed. The Inbox’s Notifications region likewise has `data-connected`.
- **Toasts** render in the Shell’s window as a `status`; to assert none shows, wait for the bell count to update, then a moment more.
- **`record-changed`** ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)) is created and deleted by `notifications.spec.ts` in a `finally`; `npm run e2e`’s setup cleans up any leftover from a stopped run.

## The Assistant

The Shell’s Assistant runs on DynamoDB Local and the fake model (`infra/local-assistant.ts`), reaching Worker’s and Account’s Tools with real credentials from `stub/credential.ts` ([ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)).

**A stand-in Time** (`stub/time-app.ts`, loaded through Vite by `stub/stand-ins.ts` because Node can’t load `@poc/auth`’s sign-in modules directly) provides a real acting Tool (`time_request_leave`) with real `@poc/tools` handlers, credential verification and `e2e` FGA checks, plus a failing read Tool (`time_get_my_time_off`, always 500). Its one page (Shell’s `/time`, `stub/unsaved.ts`) holds an unsaved note, for `leave-warning.spec.ts`; every other path is a 404. It keeps requests in memory by key until the servers stop. Steering inputs on `time_request_leave`: `ref` (keep unique per test, since all browsers share the stand-in; counts prior days under that ref so a confirmed request puts a sibling Proposal out of date), `"flaky": true` (first Confirm fails before execution -> Not requested), and `"lost": true` (fails after execution -> Couldn’t tell; Try again succeeds without double-requesting).

**Fake model directives**: each line `call <tool> <json>` in a User message calls that Tool (multiple lines run in one turn); `wait <ms>` pauses before calling Tools (time to act mid-reply, e.g. sign out). Messages with no directive get the canned reply.

- **Type directives with `fill`** (preserves newlines), then press Enter.
- **`open_page` to a record takes two messages**: look the record up in one, then open it in the next ([allowed links](../assistant/README.md#tools)).
- **The status line is transient**: watch for it with a `MutationObserver` set before sending, not `toBeVisible`.
- **Frame an App before asking the Assistant about it.** The Shell waits 3 s for each App’s tool list, and a cold dev server can take 10 s under load, leaving the App out of that reply.
- **Repeat `assistant.spec.ts` with one worker** (`--repeat-each=5 --workers=1`): its journeys all use `alice`, who may have only one reply in flight.
- **External Apps without addresses** (e.g. Holidays, Entities) have no server here, so calling `holidays_<any>` exercises the “didn’t answer” path.

## Home

Home’s Copies come from its seed and synthetic Events, so no Pay run or Legal Entity in them opens. Live reads ([ADR 0107](../../docs/adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)) hit stand-ins (`stub/time-app.ts`, `stub/entities-app.ts`, `stub/files-app.ts`) that verify Home’s real credential and ask `e2e` FGA. Time’s and Files’ stand-ins can be told to fail for a specific User via `timeTestUrl` and `filesTestUrl` (`stub/config.ts`). The Shell is not given Entities’ or Files’ addresses.

## The MCP gateway

`stub/gateway.ts` serves the gateway as `qa` runs it (`@poc/gateway/stage`), with its own signing key from `stub/credential.ts` trusted by Worker and Account; `external-agent.spec.ts` uses the MCP SDK client with no browser ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)).

- **Nobody may use it at first**, `alice` included: `letUseExternalAgents(email)` (`tests/fga.ts`) grants access for the rest of the run. Don’t grant `lucy`, who is tested being refused.
- **Rate limits run in DynamoDB Local** (60 calls/minute per User, as on `qa`).
- **The stand-in Time doesn’t accept the gateway’s credential**, exercising the pre-gateway External App “not answering” path.

## Browsers

- **Firefox** runs only the sign-in specs, for its rules on cookies after a cross-site redirect into a frame.
- **WebKit** runs only `*.webkit.spec.ts`. `framed-cookies.webkit.spec.ts` is expected to fail: Safari treats each `*.poc.localhost` hostname as a separate site and blocks framed cookies, so Safari framing is checked on `qa`.
- **Dev servers are slow on a busy machine**: a framed page loads a Shell and an App as hundreds of modules, so `expect`’s timeout is 10 s. A frame timing out under load is that, not a bug.
