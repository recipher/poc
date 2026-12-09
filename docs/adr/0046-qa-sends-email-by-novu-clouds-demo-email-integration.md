# qa sends email by Novu Cloud's demo email integration

[0032](./0032-notification-preferences-live-in-novu-one-workflow-per-app.md) sends email by Amazon SES and left it off on `qa`. That kept Settings' Email column and Email change off there, so neither could be tried on a deployed stage. **`qa` now sends email through Novu Cloud's demo email integration** instead of SES. Every Novu Cloud environment starts with it, active and primary. `infra/novu.ts`' `emailStages` says how each stage sends: `"ses"` or `"novu-demo"` (and `"ses-existing"`, [0047](./0047-qa-never-makes-ses-resources-and-can-send-by-an-existing-ses-identity.md), which `qa` can switch to for email to any address). `qa` is `"novu-demo"`, and every deploy makes the demo integration active and the email Channel's primary one, failing if the environment has none. A demo stage creates no AWS resources and needs no domain to send from. Its `Novu` link's `email` is `true`, so the Email column, the Email change and the `email-changed` email are all on, as on any stage that sends email. SES stays the way a stage sends real email, production included once it has a Shell and a domain.

## Considered Options

- **SES on `qa`**: email to any address, from our own domain. But it adds an SES identity, DNS records and an IAM user on `qa`, for a stage that only needs to show that email works.
- **Email left off on `qa`**: nothing new, but the Email column and the Email change can't be tried anywhere deployed.
- **A separate "demo" flag through the `Novu` link**, so Settings could show a notice of the limits below: a second flag in Settings, the Inbox and `InboxSubscriber` for a limit the docs can explain.

## Consequences

- The demo integration delivers only to the email of the Novu account that owns the environment. Novu logs email to anyone else as failed. On `qa`, only that person receives email: Notifications by email, `email-changed`, and an Email change's confirmation, whose new address must be theirs.
- It sends at most 300 emails a month. Past that Novu fails the email steps, and in-app Notifications carry on.
- Email comes from Novu's demo sender, not `Pock <notifications@…>`.
- The demo integration exists only on Novu Cloud, so the local Novu keeps Mailpit ([0022](./0022-local-dev-and-e2e-run-novu-in-docker.md)).
