# @poc/e2e

The Playwright suite for the Shell and Apps together. It has no `test` script, so `npm test` skips it.

```sh
npx playwright install chromium firefox webkit   # first time
npm run e2e
npm run e2e -- tests/trail.spec.ts -g "search"   # Playwright's own arguments go after --
```

**One run at a time per machine.** Two runs would share the stub, the servers, Novu and OpenFGA and fail each other, so `npm run e2e` (`scripts/run.ts`) holds a lock in the OS temp directory that every checkout and worktree shares: a second run stops at once and names the checkout whose run holds it. A run that died leaves a stale lock, which the next run clears.

**Flakes are retried once and named.** A failed test runs once more (`retries: 1`), so one flake doesn't fail the run, and one that then passes is listed as `flaky` in the summary: fix it or open an issue. Each failed attempt keeps its trace (`test-results/<test>/trace.zip`, opened with `npx playwright show-trace`), a flaky test's first one too. Most flakes have been a click or a keystroke that landed before the page hydrated: open a Select, Combobox or menu with `open` or `forms.ts`' helpers, which retry it, and wait for a framed App's title (set once it has hydrated and reported its Location) before typing into it. Still seen flaky once in six runs: `sign-in-fallback.spec.ts`' "an App in a Bridge…" on Firefox, whose Bridge, Shell and Worker, each hundreds of dev-server modules, can take more than the 10 s `expect` timeout to hydrate late in a busy run (the Shell hides its frame until the App reports its Location).

It needs Docker (Postgres, the local Novu, the local OpenFGA) and ports 3000, 3002 and 8025 for Novu and Mailpit, and no AWS or Auth0. `playwright.config.ts` starts every server (the Shell, the Apps, five of them again in Isolation, the MCP gateway and the stub), each with the links and env it gets; ports and URLs are in `stub/config.ts`. It reuses a server already up, so it runs beside `npm run dev`.

**CI runs it nightly** (`.github/workflows/e2e.yml`, and on demand from the Actions tab's "Run workflow"), as `npm run e2e -- --workers=2` on `ubuntu-latest`, with no secrets. There, with `CI` set, the suite's timeouts double (`tests/timeouts.ts`): the test's, `expect`'s, each server's start and every wait for an Event or Notification. A failed run keeps the HTML report and traces as its `playwright-report` artifact. Pull requests don't wait for it.

**`npm run e2e` sets up before Playwright reads its config**: it makes the stub's self-signed certificate (trusted through `NODE_EXTRA_CA_CERTS`), then sets the local Novu up as `npm run novu:dev` does (writing `.novu-keys.json`; a minute or so from cold), then the local OpenFGA as `npm run fga:dev` does (writing `.fga-keys.json`). The servers read those keys as they start, so a bare `npx playwright test` after a fresh `novu:down -- -v` fails on the missing file.

**Global setup** (`global-setup.ts`) then, on every run, resets the `e2e` FGA store, recreates each App's e2e database from its seed, and deletes the stub's Users' Novu subscribers, so each run starts clean and never touches dev data.

**Maintenance has servers of its own** ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), since each reads `POC_MAINTENANCE` as it starts: a Shell framing a Worker under Maintenance and an Account with Planned Maintenance ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)), that Worker, the Worker in Isolation, a Shell with the whole suite under Maintenance, that Account, whose Bridge frames the first Shell, Account in Isolation with that switch, which shows the banners itself, and the Home the first Shell frames, whose own switch has every App it shows something of (`maintenanceUrls` in `stub/config.ts`). The Shells are at the Shell's hostname, so `maintenance.spec.ts` signs in at the suite's Shell first and they share its Session; the stub has no client for their ports.

## Users

The stub's Users are in `stub/config.ts`'s `users`. **A User's key is their `sub`** (and their `user_id` in Access's directory), so `"bob"` is a Session lookup, not a search term: search by surname, as `trail.spec.ts` does. FGA decides what each sees ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)).

| `sub`    | Name         | Sees, from the seed and FGA                            | Owned by                                                                                          |
| -------- | ------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `alice`  | Alice Martin | Every App: the `e2e` store's one Administrator         | shared; the default `user`                                                                        |
| `bob`    | Bob Okafor   | Home, Inbox, Settings, until made an Account's Owner   | shared; `notifications.spec.ts`' Inbox tests make him an Owner; `trail.spec.ts` records his Trail |
| `tom`    | Tom Hughes   | Account and Worker: Owns the Account Brightside Homes  | `who-sees-what.spec.ts`; `notifications.spec.ts` signs in as him to tell alice                    |
| `sanne`  | Sanne Visser | Worker: a seeded Worker                                | `who-sees-what.spec.ts`                                                                           |
| `lucy`   | Lucy Fraser  | Home, Inbox, Settings only; no spec makes her an Owner | `who-sees-what.spec.ts`: the User who sees nothing                                                |
| `carol`  | Carol Diaz   | Made a Worker's Owner                                  | `block.spec.ts` (blocks her); `notifications.spec.ts` tells her                                   |
| `dana`   | Dana Reyes   | Made an Account's then a Worker's Owner                | `settings.spec.ts`: her In-app preference                                                         |
| `erin`   | Erin Walsh   | Made an Account's then a Worker's Owner                | `settings.spec.ts`: her Email preference                                                          |
| `frank`  | Frank Moss   | Home, Inbox, Settings                                  | `settings.spec.ts`: starts an Email change                                                        |
| `gina`   | Gina Ford    | Home, Inbox, Settings                                  | `settings.spec.ts`: confirms an Email change                                                      |
| `ivy`    | Ivy Lane     | Made a Worker's and an Account's Owner                 | `settings.spec.ts`: confirms an Email change alice asked for                                      |
| `kit`    | Kit Moreno   | Made an Account's Owner                                | `settings.spec.ts`: alice gives her Account a New Owner                                           |
| `nell`   | Nell Hart    | Made a Worker's Owner, at otto's Account               | `settings.spec.ts`: confirms an Email change otto asked for                                       |
| `otto`   | Otto Berg    | Made an Account's Owner                                | `settings.spec.ts`: asks for nell's Email change from her Worker                                  |
| `priya`  | Priya Shah   | Owns Acme Construction and Granite & Co                | `impersonation.spec.ts`: the one User in `POC_IMPERSONATE`                                        |
| `hana`   | Hana Sato    | Made an Administrator for a few seconds                | `administrators.spec.ts`                                                                          |
| `paula`  | Paula Grant  | Account: Acme Construction's seeded Payroll manager    | shared; no spec changes her membership                                                            |
| `wendy`  | Wendy Cole   | Account and Worker: Acme's seeded Workforce manager    | shared; no spec changes her membership; `workforce-managers.spec.ts` adds Workers to Acme         |
| `mei`    | Mei Tanaka   | Owns Evergreen Maintenance; given another and a Worker | `home.spec.ts`                                                                                    |
| `callum` | Callum Reid  | Worker: a seeded Worker                                | `home.spec.ts`, which has Time fail for him                                                       |
| `nora`   | Nora Lind    | Files alone, once made a Payroll provider member       | `home.spec.ts`, which has Files fail for her                                                      |
| `quinn`  | Quinn Reid   | Made an Account's Owner                                | `account-members.spec.ts`: adds and removes rhys                                                  |
| `rhys`   | Rhys Owen    | Made a member of quinn's Account, then removed         | `account-members.spec.ts`                                                                         |

Outside its owning spec, sign in only as `alice`, `bob`, `tom`, `sanne`, `lucy`, `paula` or `wendy`. Access's directory (`stub/management.ts`) holds alice, bob, carol and hana, plus 60 "Member" Users and a nameless one.

## Writing a test

- Import `test` and `expect` from `tests/test.ts`. Its `user` fixture signs each test in at the stub as `alice`; `test.use({ user: "lucy" })` picks another, `null` signs out, and `test.use({ requireConsent: true })` makes silent sign-ins fail with `consent_required` until that client signs in at the top level. `signInAtStub` signs another context in and returns its Session's `sid`.
- **Shared state needs your own Users.** Tests run in parallel against one stub, one directory, one Novu and one FGA store for the whole run. A test that changes a User (blocks, preferences, email, ownership, Administrator) adds its own User to `stub/config.ts` or uses throwaway records, as `invite.spec.ts` does. Invitees' names must contain neither `member` nor `okafor`, which `users.spec.ts` counts.
- **A Worker's email is its Owner and unique**, so each stub User can own one Worker a run. A new test needing an Owner should use Accounts, whose Owner emails needn't be unique.
- **Record Page views in a context of its own.** Reading a Trail records Page views into the reader's Session, so `trail.spec.ts` records bob's in one context, goes to `about:blank` (firing `pagehide`, which sends them), and reads the Trail as alice in another.
- **Wait for asynchronous delivery inside `toPass`**, reloading: Events, Trails, Novu messages and Mailpit email arrive a moment after the write's page has loaded.
- **Filter Notifications and email by subject**: tests may tell the same User, and Mailpit keeps email across runs (and holds the `dev` organisation's), so an address you change to must be new each run.

## FGA

The real local OpenFGA, in a store of its own, `e2e` ([ADR 0038](../../docs/adr/0038-local-openfga-keeps-its-tuples-in-the-local-postgres-in-fixed-stores-with-its-check-cache-on.md)). Global setup empties it and writes its fixed tuples, with `alice` its one Administrator, before the databases are recreated, whose seeding drains Worker's and Account's tuples to it. How the servers and subscribers reach it is in `stub/fga.ts` and `playwright.config.ts`; FGA itself is in [`packages/fga/README.md`](../fga/README.md).

**Its check cache is on, at 10 s.** A spec asserting a User _lost_ access waits it out, or asks past the cache, as `tests/fga.ts`'s `canView` does. A spec waiting for a User to _gain_ access (bob's Inbox folders once he owns an Account) reloads inside `toPass`.

## Databases

`global-setup.ts` brings up the local Postgres container (`npm run db:up`'s) and drops each App's e2e database (`worker_e2e`, `account_e2e`, `home_e2e`, `settings_e2e`, `service_e2e`) `WITH (FORCE)`, then creates, migrates and seeds it. Playwright starts the servers first; a reused server's connections are closed by the drop, and it reconnects on the next page. Expected Workers come from Worker's seed (`tests/workers.ts`).

To add an App's database: add it to `DatabaseApp` in `infra/local-database.ts`, its `LocalApp` to `global-setup.ts`, and `databaseLink` to its servers in `playwright.config.ts`.

## The stub

`stub/server.ts`, at `https://localhost:5280`, is in two parts ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)):

- **[`@poc/stub`](../stub/README.md)** is what any package needs to sign in: Auth0's OIDC provider with its "Sign in as…" form, the sign-out record, Impersonation, and the certificate. External Apps vendor it, so a change to how sign-in works goes there.
- **This package** passes it the suite's clients and Users, and adds the fakes only the platform's Apps need: Auth0's Management API (`stub/management.ts`, each client limited to its grant's scopes), its Change Password email (`stub/authentication.ts`), EventBridge (`stub/events.ts`) and Realtime (`stub/nudges.ts`). The `/__test/*` endpoints are in those files.

The stub stands for the shared dev tenant, where Settings' Email change is off; `emailChangeUsers` (frank, gina, ivy, kit, lena and nell) turns it on for them, in Settings and in Worker and Account, which ask New Owner or Same person when one of them owns the record. Confirming one changes gina's, ivy's or nell's email at the stub for the rest of its run, so their tests put it back with `POST /__test/reset-email`, before and after.

## Events

The stub fakes EventBridge (`stub/events.ts`), so an Event goes end to end with no AWS. It answers `PutEvents`, then routes each Event by `source` to its subscribers (the table in `stub/events.ts`, as `infra/` subscribes them, except that Access doesn't hear Worker's and Account's Events), each a real subscriber handler forked into a process of its own (`stub/subscriber.ts`) and kept, like a Lambda container. A buffered subscriber gets each Event as a batch of one SQS record, as from its queue, and Service's as the Event itself, as from its rule.

- **Nothing retries, and no sweep runs.** A handler's error is logged in the stub's output and the Event dropped; an Event whose drain fails stays in the outbox.
- **They run under plain Node**, which only strips types, so a module they import needs its relative imports' `.ts` extensions, `import type` for types, and no enums. Vitest doesn't mind, so `npm test` loads each handler, every `node <file>.ts` script and the stub in Node itself (`scripts/node-loads.test.ts`, at the root).
- **External Apps don't run here**, so a test puts a hand-made Event on the stub's `PutEvents` itself, as `notifications.spec.ts` (Holidays' `Sync finished`), `legal-entities.spec.ts` (Entities') and `home.spec.ts` (Track's `Pay run added`) do.
- **A rule that names `detail-type`s** is honoured too: Settings' subscriber hears only `Email change requested`, and is linked to the stub's Bus, to announce `Email change refused`. It gets `POC_EMAIL_CHANGE_FOR`, as Worker's and Account's servers do, and runs outside Lambda, where it honours it, so it starts the Email changes they ask for.

## Nudges

The stub fakes `Realtime` (`stub/nudges.ts`): an MQTT 3.1.1 broker (aedes) at `wss://localhost:5280/mqtt`, which accepts any token and refuses browsers' publishes, as IoT does. After routing an Event, the stub publishes it as a Nudge on its owning App's topic, as `NudgeForwarder` does.

- **Nothing replays a Nudge sent before a page subscribed.** Open the listening page first and wait for `data-nudges="connected"` on its App's `<html>`, then write in another page of the same context, and expect the change without a reload, as `nudges.spec.ts` does.
- **A stub left running from before the broker existed** is reused (`reuseExistingServer`): stop it first.

## Notifications

The real local Novu, in an organisation of its own, `e2e` ([ADR 0022](../../docs/adr/0022-local-dev-and-e2e-run-novu-in-docker.md)), whose email goes to Mailpit. Read them with `tests/novu.ts` (`notificationsFor`, `inAppStepsFor`, `emailStepsFor`: a step `canceled` by a preference shows the trigger reached Novu and made nothing) and `tests/mailpit.ts` (`emailsTo`, with each email's `links`).

- **Counts are per User**, so each Notification test tells a User no other test tells (see [Users](#users)). FGA shows a User only the Apps they see, so a User needs to own an Account before Worker's or Account's Notification rows show.
- **The bell.** Wait for its `data-connected="true"` before making the Change, then for its accessible name, "Notifications, N unread", to change without a reload. Radix hides the rest of the page from the accessibility tree while the sheet is open, so read the count with it closed. The Inbox's "Notifications" region likewise has `data-connected`.
- **Toasts** show in the Shell's window as a `status`. To check none shows, wait for the bell to count the arrival, then a moment more.
- **`record-changed`**, the workflow from before the per-App split ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), is made and deleted by `notifications.spec.ts` in a `finally`; `npm run e2e`'s setup deletes one a stopped run left.

## The Assistant

The Shell's Assistant runs on DynamoDB Local and the fake model (`infra/local-assistant.ts`), and reaches Worker's and Account's Tools with the real credential: `stub/credential.ts` makes the suite's signing key on first use, beside the certificate, and links the private half to the Shell and the public half to Worker and Account ([ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)).

**A stand-in Time** (`stub/time-app.ts`, served by `stub/stand-ins.ts` at Time's hostname, `timePort` in `stub/config.ts`) gives the Assistant a Tool that acts, `time_request_leave`, which takes `{"days": 2}` and proposes "Annual leave, 2 days". Its two tool endpoints are the real ones: `@poc/tools`' handlers, `@poc/auth`'s check of the credential and the tool gate against the `e2e` FGA store. It has no pages, so the Shell's `/time` frames a 404. What it has requested it keeps in memory, by each call's key, until the suite's servers stop. Three more inputs let a journey steer it: a `ref` (make it unique to the test, since every browser's run shares the stand-in) counts the days requested under it, which later summaries say ("…, with 2 days already requested"), so a request confirmed under a ref puts a Proposal waiting under the same one out of date; `"flaky": true` makes the first Confirm fail before anything is done, as an App whose FGA didn't answer, so the card reads Not requested; and `"lost": true` makes it fail once the request is made, so the card can't tell. Either works on Try again, and the lost one isn't requested twice. Node can't load `@poc/auth`'s sign-in modules itself, so `stub/stand-ins.ts` loads the stand-in through Vite.

It answers [Home](#home) too.

**The fake model reads a directive from the User's message.** Each line of the form

```
call worker_find_workers {"query":"kenji"}
```

makes it ask for that Tool, by the name the model is offered (the App's slug, then the Tool's), with that input as JSON, which may be left out. A message may hold several, which it asks for in one turn. Its reply is then a line for each: `worker_find_workers found 1: [Kenji Watanabe](/worker/workers/…)`, with the result's `total` and a link for each record that has one, or `… answered: {…}` with what the Shell told it in place of a result. A search that found none reads as the prompt has the model say it, `I can't find Brightside Homes among those you can see.`, naming the call's `query`. `call open_page {"address":"/account"}` calls the Shell's own Tool, which moves the tab, and reads back what the Shell told it: `The page was asked to open…`. A message with no directive gets the canned reply.

- **Type the message with `fill`**, which keeps its line breaks, then press Enter.
- **`open_page` to a record takes two messages**: look the record up in one and open it in the next, since it opens only [what the Assistant's server allows](../assistant/README.md#tools).
- **The status line shows only while the App answers**, which may be a few milliseconds: watch for it with a `MutationObserver` set before sending, as `assistant.spec.ts` does, not with `toBeVisible`.
- **A line `wait <ms>`** beside the directives makes the fake wait that long before it asks for the Tools: time to do something mid-reply, as the sign-out journey does.
- **Frame an App before asking the Assistant about it.** The Shell waits 3 seconds for each App's list of Tools, and a dev server's first answer can take 10 under load, which leaves the App out of that reply: `openAssistant` opens the panel over Worker, and the Maintenance journey waits for Worker's Maintenance page.
- **Repeat `assistant.spec.ts` with one worker** (`--repeat-each=5 --workers=1`): its journeys are alice's, who may have one reply in flight, so repeats run side by side are refused with "The Assistant is replying in another tab."
- **A directive for a Tool that isn't offered** (an App that isn't flagged `tools: true`) is answered "That tool is no longer offered."
- **A directive for a Tool that acts** makes a Proposal: the reply reads `time_request_leave answered: {"proposed":"…"}`, what the Shell told the fake in place of a result, with the card under it. Nothing is requested until a journey presses the card's Confirm.
- **A directive for a Tool of a flagged App with no known list** (it isn't running, has no address, or is under Maintenance) counts as that App not answering: "Worker isn't answering just now.", or "Worker is down for maintenance." at the Shell whose Worker is under Maintenance (`maintenanceUrls.shell`), with the alert under the reply. Holidays and Entities are flagged and, as every External App but the stand-in Time, have no address at the Shell here, so `call holidays_<any name>` gives "Holidays didn’t answer." with Try again.
- **An App that lists a Tool and then fails the call** is the stand-in Time's `time_get_my_time_off`, which answers every call 500: "Time didn’t answer." with Try again.

## Home

Home's Copies come from its local seed and the Events above, so no Pay run or Legal Entity in them opens: none of Track, Entities and Files runs here. What it reads from Time, Entities and Files as the page loads ([ADR 0107](../../docs/adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)) comes from stand-ins, which check the credential Home signs for real, by its own key from `stub/credential.ts`, and ask the `e2e` FGA store about its User:

- **Time's** (`stub/time-app.ts`) gives a Worker's Owner `worker`, and whoever sees an Account's Workers `manager`, by Time's own rule for `?account=`. The figures are those of Home's own tests (`packages/home/app/test/time-answer.ts`), the same for every User, with every row of the first seeded Account in scope: an Account a test made has none. It fails for a User whom a test names at `timeTestUrl` (`stub/config.ts`), until told otherwise.
- **Entities'** (`stub/entities-app.ts`, at `entitiesUrl`) tells an Administrator of 4 Draft Schedules, 1 Out of date. The Shell isn't given its address.
- **Files'** (`stub/files-app.ts`, at `filesUrl`) counts what waits for a Payroll provider member, and for an Administrator, the same for each. It fails for a User whom a test names at `filesTestUrl`. The Shell isn't given its address either.
- **`home.spec.ts` adds an Overdue Pay run** of mei's, so an Administrator's counts are one of two.

## The MCP gateway

`stub/gateway.ts` serves the gateway as `qa` runs it (`@poc/gateway/stage`), at `gatewayUrl` in `stub/config.ts`, with a signing key of its own from `stub/credential.ts`, whose public half Worker and Account hold. The stub signs in `externalAgent` and swaps its token. `external-agent.spec.ts` is the MCP SDK's own client, with no browser ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)).

- **Nobody may use it at first**, alice included: `letUseExternalAgents(email)` in `tests/fga.ts` lists a User for the rest of the run. Don't list lucy, who's shown being refused.
- **Its calls are counted in DynamoDB Local**, as on `qa`, so a journey that makes more than 60 a minute as one User is refused.
- **The stand-in Time doesn't take its credential**, so it reads as not answering, as an External App vendored before the gateway does.

## Browsers

- **Firefox** runs only the sign-in specs, for its rules on cookies after a cross-site redirect into a frame.
- **WebKit** runs only `*.webkit.spec.ts`. `framed-cookies.webkit.spec.ts` is expected to fail: Safari counts each `*.poc.localhost` hostname as its own site and blocks a framed package's cookies, so Safari's framing is checked on `qa`.
- **Dev servers are slow on a busy machine**: a framed page loads a Shell and an App as hundreds of modules, so `expect`'s timeout is 10 s. A frame timing out under load is that, not a bug.
