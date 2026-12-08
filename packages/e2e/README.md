# @poc/e2e

The Playwright suite for framing and sign-in across the Shell and Apps. It has no `test` script, so `npm test` skips it.

```sh
npx playwright install chromium firefox webkit   # first time
npm run e2e
```

It starts its own servers (`playwright.config.ts`, with ports and URLs in `stub/config.ts`), five of them in Isolation (the Worker, Access, Service, the Inbox and Settings), and reuses only its own if they're already up, so it runs alongside `npm run dev`. It needs no AWS and no Auth0: a stub stands in for Auth0, DynamoDB's sign-out record, Auth0's Management and Authentication APIs, EventBridge and Realtime, at `https://localhost:5280` with a self-signed certificate the servers trust through `NODE_EXTRA_CA_CERTS`. Novu is the real local one, in Docker (see [Notifications](#notifications)).

## The stub

The stub (`stub/server.ts`) is in two parts ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)):

- **`@poc/stub`** ([its README](../stub/README.md)) is what any package needs to sign in: the OIDC provider standing in for Auth0, with its "Sign in as…" form and `/__test/session`, the sign-out record, and the Impersonation record and lookup. It also makes the certificate (`stub/certificate.ts` calls its `ensureCertificate`). It's packable, so an External App vendors it and runs its own e2e in Isolation against it.
- **This package** passes it the suite's clients (each package's, with its Isolated server's URLs) and Users (`stub/config.ts`), and blocks a User when Access blocks them through its fake Management API. It adds the platform's own fakes through `@poc/stub`'s `answer`: Auth0's Management API for Access and for Settings' Email change, which looks an email up (`GET /api/v2/users-by-email`) through it (`stub/management.ts`, which hands tokens to both clients, `managementClient` and `settingsManagementClient`), its Authentication API's Change Password email for Settings' password link (`stub/authentication.ts`, which records each and never sends it, for a test to read at `GET /__test/password-emails`), EventBridge (`stub/events.ts`) and Realtime (`stub/nudges.ts`, whose broker it attaches to `serveStub`'s server). Novu stays the real local one.

A change to how sign-in works goes in `@poc/stub`, so External Apps get it when they re-vendor; a fake only the platform's Apps need goes here.

## Databases

It needs Docker. `global-setup.ts` brings up the local Postgres container (`npm run db:up`'s), then drops each App's own e2e database (`worker_e2e`, `account_e2e`, `home_e2e`, `settings_e2e`) `WITH (FORCE)`, and creates, migrates and seeds it again, on every run, so each run starts from the seed and never touches dev data. Playwright starts the servers before the globalSetup runs; a reused server's connections are closed by the drop, and it reconnects on the next page.

Each App server gets an `SST_RESOURCE_<App>Database` link to its e2e database as `<app>_app` (`stub/databases.ts`), built by infra's own `localDatabase` (`infra/local-database.ts`), the same way it gets faked auth links. To add an App's database, add it to `DatabaseApp` in `infra/local-database.ts`, its `LocalApp` to `global-setup.ts`, and its link to its servers in `playwright.config.ts`. Expected Workers come from Worker's seed (`tests/workers.ts`).

## Events

The stub fakes EventBridge too (`stub/events.ts`), so an Event goes end to end with no AWS.

- **Publishing.** Every App server that writes (Worker, Account and the Isolated Worker) gets a faked `SST_RESOURCE_Bus` link and `AWS_ENDPOINT_URL_EVENTBRIDGE` at the stub. The Apps publish through their real EventBridge publisher after each write, as on a stage. No sweep runs, so an Event whose drain fails stays in the outbox.
- **Delivering.** The stub answers `PutEvents` with 200, accepting every entry, then routes each Event by `source`, as `infra/` subscribes the Apps: `poc.account` to Worker, Home and the Inbox, `poc.worker` to Account, Home and the Inbox, `poc.holidays` to the Inbox alone, and `poc.settings` to Worker, Account and the Inbox. Holidays doesn't run in the platform's e2e, so a test puts a hand-made `Sync finished` on the stub's `PutEvents` itself (`notifications.spec.ts`), and Settings doesn't announce `Email changed` yet, so `email-changed.spec.ts` puts hand-made ones there: one moving a seeded Worker's and Account's Owner email, and one, between two throwaway addresses it makes new each run (Mailpit keeps email across runs) and deletes from Novu after, moving a subscriber's Notification preferences and emailing the old address.
  - Worker's and Account's subscribers get the stub's `Bus` link too (`busLinks` in `stub/config.ts`, as their servers do), to publish what they write on `Email changed`.
  - Each receiving App's real subscriber handler (`packages/<app>/db/subscriber.ts`, the Inbox's `packages/inbox/subscriber/handler.ts`) runs in a process of its own (`stub/subscriber.ts`), forked on its first Event and kept, as a Lambda container is. It gets an EventBridge-shaped event and the App's links (`links` in `stub/events.ts`): an App with a database its `<App>Database` link to its e2e database, the Inbox the `Novu` link to the local Novu's e2e organisation (see [Notifications](#notifications)).
  - Nothing retries. A handler's error is logged in the stub's output and the Event dropped.
- A test waits for an Event by reloading inside `toPass`, as `events.spec.ts` does: delivery takes a moment after the write's page has loaded.

## Nudges

The stub fakes `Realtime` too (`stub/nudges.ts`), so a Nudge reaches an open page with no AWS.

- **The broker.** A local MQTT-over-WebSocket broker (aedes) runs at `wss://localhost:5280/mqtt`, on the stub's own server and certificate, where IoT has its own. It accepts any connection without checking the token, and refuses browsers' publishes, as IoT's authoriser does. aedes speaks MQTT 3.1.1 only, which is what the client uses.
- **The links.** Worker, Account, Home and the Isolated Worker get faked `SST_RESOURCE_Realtime`, `SST_RESOURCE_Nudges` and `SST_RESOURCE_NudgesSecret` links (`nudgeLinks.server` in `stub/config.ts`), pointing at the stub, with the topic prefix `poc/e2e`. Their token routes mint real tokens, and the browser connects as it would to IoT. The forked subscribers get only the publisher's links, `Realtime` and `Nudges` (`nudgeLinks.publisher`), as in `infra/realtime.ts`, with `NODE_EXTRA_CA_CERTS` and dummy AWS credentials, so their IoT client can publish.
- **Publishing.** The stub answers IoT's data-plane publish, `POST /topics/{topic}` (the topic percent-encoded), by publishing to the broker.
- **The forwarder step.** After routing an Event to its subscribers, the stub publishes it as a Nudge on its owning App's topic, as `NudgeForwarder` does, with `@poc/nudge`'s own mapping.
- **Writing a test.** Nothing replays a Nudge sent before a page subscribed. So open the listening page first and wait for `data-nudges="connected"` on its App's `<html>`, then write in another page of the same context, and expect the change without a reload, as `nudges.spec.ts` does.
- A stub left running from before the broker existed would be reused (`reuseExistingServer`): stop it first.

## Notifications

Notifications go through a real Novu: the local one in Docker that `npm run dev` uses, in an organisation of its own, `e2e` ([ADR 0022](../../docs/adr/0022-local-dev-and-e2e-run-novu-in-docker.md)). So the suite needs Docker for Novu as well as Postgres, and ports 3000, 3002 and 8025 (Mailpit's, where the local Novu's email goes).

- **`npm run e2e` sets the local Novu up first**, as `npm run novu:dev` does (starting it, registering or signing in to its organisations, and writing `.novu-keys.json`; a minute or so from cold, quick once it's up), before Playwright reads its config: the Shell's, both Inbox servers and both Settings servers get an `SST_RESOURCE_Novu` link to the `e2e` organisation (`stub/novu.ts`) as they start, for the bell, the Inbox's pages and Settings' Notifications tab, so the keys must already be there. Running `npx playwright test` straight after a fresh `novu:down -- -v` fails on the missing file.
- **Global setup** deletes the stub's Users' subscribers (every User in `stub/config.ts`) from the `e2e` organisation, and with them their Notifications, so each run starts with none. Other recipients' Notifications (a Worker's made-up email, say) pile up between runs, but no test reads them.
- **`InboxSubscriber`** runs as the other receivers do, its real handler forked by the stub, with an `SST_RESOURCE_Novu` link to the `e2e` organisation (`stub/novu.ts`, built by infra's own `localNovu`), read when its first Event comes, and `SHELL_URL`, the suite's Shell, which its emails link into.
- **The bell.** `notifications.spec.ts` waits for the bell's `data-connected` (its live connection open) before making the Change, then for its accessible name, "Notifications, N unread", to change without a reload. Radix hides the rest of the page from the accessibility tree while the sheet is open, so read the count with the sheet closed. The Inbox's test likewise waits for `data-connected="true"` on the Inbox's "Notifications" region before making the Change, then for the row without a reload.
- **Toasts.** A new Notification's toast shows in the Shell's own window, as a `status` holding a link named for its sentence. To check none shows (with the Inbox open), wait for the bell to count the arrival, then a moment more, and expect no `status`.
- **Checking a Notification.** `tests/novu.ts` reads Novu's API with the organisation's secret key. `notificationsFor(email)` gives a subscriber's in-app messages (`GET /v1/messages?channel=in_app&subscriberId=…`): filter them by subject, since tests run in parallel and may tell the same User. Each message has the `subject`, the body as `content`, and the step's `data` (`app`, `path`, `kind`, `recordId`). `inAppStepsFor(email)` gives the in-app steps of the triggers to a subscriber from Novu's activity feed (`GET /v1/notifications?subscriberIds=…`), those a Notification preference filtered out included (`canceled`): it shows a trigger reached Novu and made nothing. `emailStepsFor(email)` gives the email steps likewise: `completed` once sent, `canceled` with "Step filtered by subscriber workflow preferences" when Email is off. Poll inside `toPass`: the trigger goes once the stub has delivered the Event, and Novu's worker then makes the message.
- **Checking an email.** The `e2e` organisation's email goes to Mailpit, over SMTP, as the `dev` organisation's does (`novu:dev` sets both up). `tests/mailpit.ts`'s `emailsTo(address)` reads Mailpit's API (`GET /api/v1/search?query=to:"…"`, then `GET /api/v1/message/:id` for each), newest first, each with its `subject`, `to`, `html`, `text` and `links` (every `href` in its HTML, unescaped), so a test can follow a link. Mailpit keeps email across runs and holds the `dev` organisation's too, so filter by subject, as for Novu's messages, and poll inside `toPass`.
- **Whose Notifications.** Each test tells a User no other test tells, since counts are per User: carol (a Worker's Owner, by bob), alice (the bell and its toasts, a Worker's Owner then an Account's, by bob, in one test so her count is its own), bob (the Inbox, Accounts' Owner, by alice), dana (`settings.spec.ts`'s, a Worker's Owner, by alice, with her Worker In-app preference off then on), and erin (`settings.spec.ts`'s, a Worker's Owner, by alice, with her Worker Email preference on then off, emailed to Mailpit). A Worker's email is unique, so a new test that needs an Owner should use Accounts, whose Owner email needn't be.
- **Owners are unique for Workers.** A Worker's email is its Owner, and Worker allows one Worker per email, so only one test a run can make each stub User a Worker's Owner. `notifications.spec.ts` makes `carol` one, and `alice` one for the bell, and `settings.spec.ts` makes `dana` and `erin` one each; Accounts' Owner emails aren't unique.
- **Notification preferences are per User and shared by every test.** Only `settings.spec.ts` changes Users', dana's and erin's, whom no other test signs in or tells; `email-changed.spec.ts` changes only its own throwaway subscribers'. Global setup's deleting their subscribers clears them for the next run.

## Writing a test

- Import `test` and `expect` from `tests/test.ts`. Its `user` fixture signs each test in at the stub as `alice`; `test.use({ user: "bob" })` picks another User, or `null` for signed out.
- `alice` is an Administrator; `bob`, `carol`, `dana`, `erin`, `frank` and `gina` have no role. `carol` is `block.spec.ts`'s, and `dana`, `erin`, `frank` and `gina` are `settings.spec.ts`'s: don't sign them in elsewhere.
- **The Email change's flag.** The stub stands for the shared dev tenant, where Settings' Email change is off ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). `stub/config.ts`' `emailChangeUsers` (`frank` and `gina`, throwaway Users no other test uses or makes an Owner) turns it on for those Users: Settings' servers get their emails as `POC_EMAIL_CHANGE_FOR`, which Settings honours only on a dev server. Starting one sends the whole window to the stub's "Sign in as…" form first, since the stub, like Auth0, says when a User signed in only when asked to sign in again. Mailpit keeps email across runs, so each run changes to a new address. Confirming one, as `gina` does, sets her new email through the fake Management API (`PATCH /api/v2/users/:id`), which the stub then signs her in with for the rest of its run (`stub/management.ts`' `signInUsers`): the test puts it back with `POST /__test/reset-email`, before and after. Settings' servers get the stub's Bus too, for `Email changed`, which reaches Worker's, Account's and the Inbox's subscribers.
- `test.use({ requireConsent: true })` makes silent sign-ins fail with `consent_required` until that client signs in at the top level.
- The fake Management API's directory is shared by every test for the run. A test that changes it uses its own Users, as `invite.spec.ts` and `block.spec.ts` do. Invitees have never signed in, so they come after the Members in the list, and their names must contain neither `member` nor `okafor`, which `users.spec.ts` counts.

## Browsers

- **Firefox** runs only the sign-in specs, for its rules on cookies after a cross-site redirect into a frame.
- **WebKit** runs only `*.webkit.spec.ts`. `framed-cookies.webkit.spec.ts` is expected to fail: Safari counts each `*.poc.localhost` hostname as its own site and blocks a framed package's cookies, so Safari's framing is checked on `qa`.
