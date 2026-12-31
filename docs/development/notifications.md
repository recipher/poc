# Notifications

Novu makes, stores and delivers Notifications ([ADR 0020](../adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)). Deployed stages with Novu use Novu Cloud in the EU; `npm run dev` and e2e use a Novu running in Docker on your machine ([ADR 0022](../adr/0022-local-dev-and-e2e-run-novu-in-docker.md)). The Shell's server, the Inbox's, Settings' and `InboxSubscriber` reach it through the `Novu` link: an environment's secret key, its application identifier, its API and socket URLs, and `email`, whether it sends email (`infra/novu.ts`).

Notifications reach a User in the app and, where their Notification preferences turn Email on, by email ([ADR 0032](../adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)). For Files, Email is on until they turn it off, and what's about a possible breach always goes both ways, as does being given access to an Operations team or Payroll provider ([ADR 0116](../adr/0116-files-tells-each-person-by-email-unless-they-turn-it-off-never-a-title-and-a-possible-breach-always.md)). Novu sends the email too: to Mailpit, on your machine, locally and in e2e, and, on a stage that has [turned email on](#a-stages-novu), through Novu Cloud's demo email integration (`qa`, [ADR 0046](../adr/0046-qa-sends-email-by-novu-clouds-demo-email-integration.md)) or Amazon SES in `eu-west-2`. Email is opt-in per stage. Stages without Novu send no email.

## The local Novu

Novu's community Docker Compose, without its dashboard, in `packages/inbox/compose.yaml`: its api on port 3000, ws on 3002, and a worker, MongoDB and Redis inside Docker; and Mailpit, which catches the email it sends, with its web UI on port 8025. The images are about 1.2 GB. One instance per machine holds two organisations: `dev`, for `npm run dev`, and `e2e`, for the e2e suite.

- **`npm run dev` sets it up first**: its `predev` runs `novu:dev`, which starts the containers (about 40 s from cold), registers the `dev` and `e2e` organisations on a fresh Novu (or signs in to them), sets each one's Development environment up (HMAC on, email by SMTP to Mailpit, and every workflow created or updated), and writes their keys and URLs to `.novu-keys.json` at the repo root (gitignored). Running it again changes nothing. The containers keep running after `sst dev` exits, as Postgres does, until `npm run novu:down`.
- **`sst dev` builds the `Novu` link from that file**: the `dev` organisation, at `http://localhost:3000` and `http://localhost:3002`. Without the file it stops, saying to run `npm run novu:dev`, which is the fix. So does a plain `npx sst dev` on a fresh machine, which skips `predev`.
- **A fresh volume has new keys.** After `npm run novu:down -- -v` (which deletes Novu's data), `novu:dev` registers the organisations again and rewrites the file; restart `sst dev` to pick the new keys up.
- **`npm test` needs no Novu**: tests fake Novu's API in-process (`packages/inbox/testing/novu.ts`). `npm run e2e` uses the `e2e` organisation of the real local Novu, which `npm run e2e` sets up as `novu:dev` does (see `packages/e2e/README.md`).
- **`InboxSubscriber` runs under `sst dev`** as any subscriber does: the personal stage's rule forwards each Event to the laptop, where it triggers the local Novu's `dev` organisation.
- **Email goes to Mailpit.** Turn Email on for an App in Settings' Notifications tab, make a Change that tells you, and read the email at `http://localhost:8025`. Nothing leaves your machine: Mailpit accepts mail for any address and sends none on. It holds the `dev` and `e2e` organisations' email alike, the latest 5000, until `npm run novu:down` removes its container. e2e reads it through Mailpit's API (`packages/e2e/tests/mailpit.ts`).

| Script      | Does                                                                    |
| ----------- | ----------------------------------------------------------------------- |
| `novu:dev`  | `novu:up`, sets both organisations up, and writes `.novu-keys.json`     |
| `novu:up`   | starts the containers and waits until they're healthy                   |
| `novu:down` | stops the containers (`-- -v` deletes their data, and with it the keys) |

## A stage's Novu

Novu Cloud is on its **Team plan**, for all its environments together: 100 workflows, 250,000 workflow runs a month (then $1.20 a thousand), 600 triggers a second, 10 environments, and Notifications kept for 90 days ([Novu's pricing](https://novu.co/pricing/)). We set up 12 workflows, and each User told is one run, whichever Channels it goes on.

`qa` uses Novu Cloud's Dev environment (EU), and production its Prod environment once production has a Shell. Each gets the `Novu` link from two SST secrets, set by whoever sets the stage up, from the environment's API Keys page in Novu's dashboard (`https://eu.dashboard.novu.co`):

```sh
npx sst secret set NovuSecretKey '<secret key>' --stage qa
npx sst secret set NovuApplicationIdentifier '<application identifier>' --stage qa
```

Every other deployed stage gets no `Novu` link, and so no Notifications. `sst dev` never reads these secrets: it uses the local Novu.

**Email is opt-in per stage**: on `qa`, by Novu's demo integration, and off on production for now. A stage with Novu sends email only once `infra/novu.ts`' `emailStages` lists it, as `"novu-demo"`, `"ses-existing"` or `"ses"`. Until then it has no SES resources, the deploy leaves its Novu environment's email integrations alone, and its `Novu` link's `email` is `false`, so:

- Settings' Notifications tab shows the Email column off and disabled, saying email isn't set up here;
- Settings' Email change is disabled, saying why, since its confirmation email can't be sent;
- `InboxSubscriber` still moves a User's subscriber on `Email changed`, but doesn't email the old address.

To turn email on for a stage, add it to `emailStages` (`{ qa: "novu-demo" }`, `"ses-existing"` or `"ses"`) and deploy.

**Email by Novu's demo integration** (`"novu-demo"`, [ADR 0046](../adr/0046-qa-sends-email-by-novu-clouds-demo-email-integration.md)). Every Novu Cloud environment starts with a demo email integration (`novu-email`). The deploy makes it active and the email Channel's primary one, and fails if the environment has none. It creates no AWS resources and needs no domain. It has two limits, so treat it as a smoke test of email, not email testers can read:

- **It emails only the Novu account's own address**, the one that owns the environment in Novu's dashboard. Novu logs email to anyone else as failed. To see an email on `qa`, sign in as a User with that email, turn Email on for an App in Settings, and make a Change that tells you. An Email change's confirmation arrives only if the new address is that one.
- **At most 300 emails a month**, which Files' Notifications count towards from the start, as their Email is on by default. Past that, Novu fails the email steps. In-app Notifications carry on.

Email comes from Novu's demo sender. Switching the stage to `"ses-existing"` or `"ses"` later makes our SES integration primary on its next deploy, and the demo one is left, unused.

**Email by an existing SES identity** (`"ses-existing"`, [ADR 0047](../adr/0047-qa-never-makes-ses-resources-and-can-send-by-an-existing-ses-identity.md)). How `qa` sends real email, since it never makes SES resources of its own. Nothing is made in AWS: Novu's SES integration gets the access key of an IAM user that already exists, and an address on an SES identity that already exists, both made outside this repo. To switch a stage to it:

1. Find an SES identity in `eu-west-2`, in an account whose SES is out of the sandbox, and an IAM user allowed only `ses:SendEmail` and `ses:SendRawEmail` on it, never a person's or an administrator's key. Pick a sending address on its domain that says it's the stage's, e.g. `qa-notifications@<domain>`.
2. Put them in `.env.<stage>` as `NOVU_SES_ACCESS_KEY_ID`, `NOVU_SES_SECRET_ACCESS_KEY` and `NOVU_SES_FROM`, and run `npm run secrets:set -- --stage <stage>`.
3. Set the stage to `"ses-existing"` in `emailStages` and deploy. The deploy creates or updates our SES integration (`poc-email-ses`) from the secrets and makes it primary. Email is sent as `Pock <NOVU_SES_FROM>`.

To rotate the key, set the two key secrets again and deploy.

**Email by SES** (`"ses"`). The stage makes its own SES identity and IAM user, so never on `qa` ([ADR 0047](../adr/0047-qa-never-makes-ses-resources-and-can-send-by-an-existing-ses-identity.md)): listing `qa` as `"ses"` stops the deploy. The stage needs a domain of its own to send from (a stage listed without one stops the deploy, saying so). The deploy makes SES Novu's primary email integration, and the stage also gets, from `infra/novu.ts`:

- an SES sending identity for its domain (`sst.aws.Email` `NotificationsEmail`), whose DKIM records, and a DMARC record of `v=DMARC1; p=none;`, go in the stage's own zone, so SES verifies the domain by itself, a few minutes after the deploy;
- an IAM user, `NovuSesUser`, allowed only `ses:SendEmail` and `ses:SendRawEmail` on that identity (and its configuration set), and an access key for it, which the setup step hands Novu's SES integration. Novu Cloud keeps the key; it never goes in an SST secret.

Email is sent as `Pock <notifications@<domain>>`. Production has no domain yet, so it needs one, as for its Shell, before it sends email.

**SES's production access.** The account's SES in `eu-west-2` has production access, out of SES's sandbox, so it sends to any address without verifying it first. Bounces and complaints aren't handled yet.

**Every deploy of a stage with Novu sets its environment up**, on the deploying machine, before anything that links `Novu`: HMAC on for its in-app integration; on a stage that sends email, its email integration made active and the email Channel's primary one (the demo integration, or our SES integration created or updated with the IAM user's key); every workflow (`holidays-sync-finished`, `worker-changed`, `account-changed`, `time-off`, `time-requests`, `files-changed`, `files-critical`, `entities-changed`, `access-given`, `email-changed`, `email-change-confirmation`, `email-change-started` and `email-change-refused`) created or updated, and the retired `record-changed` deleted (`setUpNovu`, `packages/inbox/novu/setup.ts`). Novu's API can switch HMAC on but can't report it to an API key, so setting it on every deploy is the only guarantee. If Novu refuses, the deploy fails there. `sst diff` doesn't run it.

**Prod, unchecked.** Novu's docs say a Production environment is view-only for workflows: they're made in Development and published to Production. Novu's open-source API has no such guard on `/v2/workflows`, but Novu Cloud may. Whether Cloud lets the setup step create the workflows directly with Prod's key is untested until production gets a Shell. If it refuses, the production deploy fails at the setup step, and the fix is to publish from Dev instead: with Dev's secret key, `PUT /v2/workflows/<workflow>/sync` (for each workflow) with `{ "targetEnvironmentId": "<Prod's _id>" }` (Prod's `_id` is in `GET /v1/environments`). HMAC can be set directly with Prod's key either way, since integrations belong to each environment.
