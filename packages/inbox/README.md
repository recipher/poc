# @poc/inbox

The Inbox: every Notification a User has, from every App, made and kept by Novu ([ADR 0020](../../docs/adr/0020-notifications-go-through-novu-cloud-in-the-eu.md); see also ADRs [0008](../../docs/adr/0008-access-is-a-nextjs-app-with-a-server-and-pages-rendered-in-the-browser.md), [0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md), [0021](../../docs/adr/0021-novu-knows-a-user-by-their-lowercased-email.md) and [0022](../../docs/adr/0022-local-dev-and-e2e-run-novu-in-docker.md)). So far it holds `InboxSubscriber`, which makes the Notifications, the local Novu, and the code that sets a Novu environment up. Running it locally and setting up a stage's Novu are in [docs/development.md](../../docs/development.md#notifications).

## `InboxSubscriber`

The only thing that makes Notifications ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)): a Lambda on the Bus for Worker's and Account's Events, declared in `infra/inbox.ts` with `declareBusSubscriber("Inbox", …)` only on stages with the `Novu` link. Lambda's 2 retries, then `InboxFailedEvents` (14 days), a 30 s timeout, and reserved concurrency 1, so every stage sharing a Novu environment stays far below its 60 triggers a second.

- **`subscriber/handler.ts`** is the Lambda's handler: `notificationsHandler({ novu: () => Resource.Novu })`, from **`subscriber/notify.ts`**, on `@poc/events`' database-less `eventHandler`.
- **Who is told** (`subscriber/wording.ts`): the Owner after the write (an Account's `ownerEmail`, a Worker's own `email`), plus the Owner before it when `before` holds a different one, minus whoever's email is the Author's, and nobody when the Author is System (`by.id === "system"`). Emails are keys trimmed and lowercased (ADR 0021), so case never tells or spares anyone. An Owner email changed only in case is an edit, told to the one Owner.
- **What they're told**, in our code, not Novu's: the subject is the record's name after the write, and the body one sentence led by the Author's name (`by.name`):

  | Event                | Account                                                                         | Worker                                                              |
  | -------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
  | added                | Jane Smith added Acme Ltd, and you own it.                                      | Jane Smith added you as a Worker.                                   |
  | changed              | Jane Smith changed Plan and Seats.                                              | Jane Smith changed your Role and Location.                          |
  | changed, no `before` | Jane Smith changed Acme Ltd.                                                    | Jane Smith changed your Worker record.                              |
  | archived / restored  | Jane Smith archived Acme Ltd.                                                   | Jane Smith archived your Worker record.                             |
  | new Owner            | Jane Smith made you the Owner of Acme Ltd.                                      | (new email) Jane Smith added you as a Worker.                       |
  | old Owner            | Jane Smith made bob@example.com the Owner of Acme Ltd, so you no longer own it. | (old email) Jane Smith moved your Worker record to new@example.com. |

  An Owner change wins over the other fields changed. Fields are named by `@poc/events`' `accountFields` and `workerFields`, in form order, up to three, then "and N more" ("Plan, Seats, Country and 2 more"); never values, and never bookkeeping fields. A `changed` Event whose `before` names no labelled field is worded as one without `before`.

- **The trigger**: `POST /v1/events/trigger` of `record-changed`, `to: { subscriberId }` only (no profile), `transactionId` the Event's `detail.id` and the recipient (`<id>:<email>`), and `payload: { subject, body, data }`, `data` being `{ app, path, kind, recordId, fields, author }`. `path` opens the record's Changes tab for an edit (`/accounts/:id/changes`, `/workers/:id/changes`), its Details for everything else, Owner changes included.
- **Errors**: recipients are sent to in turn, and the first failure throws, so Lambda retries the whole Event and Novu ignores the `transactionId`s already sent (only once the first has been processed: two at the same moment both get through). Every refusal throws, 429 included (its `Retry-After` ignored), and so does a network failure, a call over 10 s, or a 201 whose `status` isn't `processed` (an inactive or missing workflow). Plain `fetch` (`novu/api.ts`), so nothing retries but Lambda.

## Novu

- **`compose.yaml`**: the local Novu, Novu's community Docker Compose without its dashboard, for `npm run dev` and e2e. Its secrets are local only, so committed.
- **`novu/setup.ts`** (`@poc/inbox/novu/setup`): `setUpNovu({ apiUrl, secretKey })` sets one Novu environment up, idempotently: it switches HMAC on for the environment's Novu in-app integration (`PUT /v1/integrations/:id`, `credentials: { hmac: true }`), and updates the `record-changed` workflow, creating it if Novu answers 404 (`/v2/workflows`). Any other refusal throws a `NovuApiError` with its status. Plain `fetch`, free of SST and `@novu/api`, so `novu:dev` runs it on Node and infra on the deploying machine.
- **`record-changed`**: one in-app step, subject `{{payload.subject}}` and body `{{payload.body}}`, which `InboxSubscriber` composes. Novu hands the browser the step's own `data`, not the trigger's payload, and only scalars (at most 10, each at most 256 characters), so the step maps `payload.data`'s `app`, `path`, `kind` and `recordId` into it. The payload's `fields` and `author` stay in Novu. Output sanitising is off: the subject and body are plain text, rendered as text.
- **`novu/keys.ts`** (`@poc/inbox/novu/keys`): the keys file `novu:dev` writes at the repo root, `.novu-keys.json` (gitignored): the local URLs and each organisation's (`dev`, `e2e`) secret key and application identifier. `novuLink(keys, organisation)` is that organisation's `Novu` link; infra's `localNovu(root, organisation)` reads the file for `sst dev`, and e2e can for its organisation.
- **`novu/api.ts`**: `call(environment, method, path, body?)`, Novu's API as one environment's secret key, unwrapping `{ data }`, throwing a `NovuApiError` with its status on any refusal.
- **`novu/subscribers.ts`**: `deleteSubscribers(environment, emails)`, which e2e's global setup runs so each run starts with no Notifications.
- **`novu/local.ts`**, behind the `novu:up`, `novu:down` and `novu:dev` scripts (`novu/scripts.ts`), which the root's scripts of the same names run.

## Testing

`testing/novu.ts`'s `fakeNovu({ apiUrl, secretKey })` is an in-process fake of Novu's HTTP API behind `fetch`, as Access's tests fake Auth0: integrations, workflows, triggers (kept in `triggers`, duplicates too, answered with `triggerStatus`) and deleting subscribers, each call recorded, `refuseNext(status, method?, path?, { after? })` for refusals and `breakNext(method?, path?)` for a network failure. `InboxSubscriber` is tested through its handler with EventBridge-shaped envelopes (`subscriber/notify.test.ts`), the wording with it. `npm test` needs no Novu.
