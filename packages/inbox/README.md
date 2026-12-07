# @poc/inbox

The Inbox: every Notification a User has, from every App, made and kept by Novu ([ADR 0020](../../docs/adr/0020-notifications-go-through-novu-cloud-in-the-eu.md); see also ADRs [0008](../../docs/adr/0008-access-is-a-nextjs-app-with-a-server-and-pages-rendered-in-the-browser.md), [0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md), [0021](../../docs/adr/0021-novu-knows-a-user-by-their-lowercased-email.md) and [0022](../../docs/adr/0022-local-dev-and-e2e-run-novu-in-docker.md)). So far it holds the local Novu and the code that sets a Novu environment up. Running it locally and setting up a stage's Novu are in [docs/development.md](../../docs/development.md#notifications).

## Novu

- **`compose.yaml`**: the local Novu, Novu's community Docker Compose without its dashboard, for `npm run dev` and e2e. Its secrets are local only, so committed.
- **`novu/setup.ts`** (`@poc/inbox/novu/setup`): `setUpNovu({ apiUrl, secretKey })` sets one Novu environment up, idempotently: it switches HMAC on for the environment's Novu in-app integration (`PUT /v1/integrations/:id`, `credentials: { hmac: true }`), and updates the `record-changed` workflow, creating it if Novu answers 404 (`/v2/workflows`). Any other refusal throws a `NovuApiError` with its status. Plain `fetch`, free of SST and `@novu/api`, so `novu:dev` runs it on Node and infra on the deploying machine.
- **`record-changed`**: one in-app step, subject `{{payload.subject}}` and body `{{payload.body}}`, which `InboxSubscriber` composes. Novu hands the browser the step's own `data`, not the trigger's payload, and only scalars (at most 10, each at most 256 characters), so the step maps `payload.data`'s `app`, `path`, `kind` and `recordId` into it. The payload's `fields` and `author` stay in Novu. Output sanitising is off: the subject and body are plain text, rendered as text.
- **`novu/keys.ts`** (`@poc/inbox/novu/keys`): the keys file `novu:dev` writes at the repo root, `.novu-keys.json` (gitignored): the local URLs and each organisation's (`dev`, `e2e`) secret key and application identifier. `novuLink(keys, organisation)` is that organisation's `Novu` link; infra's `localNovu(root, organisation)` reads the file for `sst dev`, and e2e can for its organisation.
- **`novu/local.ts`**, behind the `novu:up`, `novu:down` and `novu:dev` scripts (`novu/scripts.ts`), which the root's scripts of the same names run.

## Testing

`testing/novu.ts`'s `fakeNovu({ apiUrl, secretKey })` is an in-process fake of Novu's HTTP API behind `fetch`, as Access's tests fake Auth0: integrations and workflows so far, each call recorded, and `refuseNext(status, method?, path?)` for failures. `npm test` needs no Novu.
