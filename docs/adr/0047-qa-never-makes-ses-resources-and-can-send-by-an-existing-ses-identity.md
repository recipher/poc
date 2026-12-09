# qa never makes SES resources, and can send by an existing SES identity

[0032](./0032-notification-preferences-live-in-novu-one-workflow-per-app.md)'s SES email makes a stage's own SES identity, DNS records and IAM user. **`qa` never makes any of these.** So that `qa` can still email any address, `infra/novu.ts`' `emailStages` has a third way to send, `"ses-existing"`: Novu's SES integration, given the access key of an IAM user and a sending address on an SES identity that already exist, made outside this repo. They come from three SST secrets, `NovuSesAccessKeyId`, `NovuSesSecretAccessKey` and `NovuSesFrom`, which `npm run secrets:set` sets from `.env.<stage>`. The deploy creates or updates the SES integration from them and makes it the email Channel's primary one, as it does for `"ses"`. A stage declares the secrets only while it is `"ses-existing"`. `qa` stays `"novu-demo"` ([0046](./0046-qa-sends-email-by-novu-clouds-demo-email-integration.md)) until the existing identity's settings are found, and listing `qa` as `"ses"` stops the deploy.

## Considered Options

- **`"ses"` on `qa`**: email from `qa`'s own domain, but it makes the SES resources `qa` must not have.
- **The SES integration set up by hand in Novu's dashboard**, the deploy leaving it alone: less code, but nothing in the repo records it, and no deploy puts it back if it changes.

## Consequences

- Novu Cloud keeps the access key, as it does for `"ses"`. It should be a key that may only send from that identity, never a person's or an administrator's.
- `qa`'s email comes from the existing identity's domain, so its sending address should say it's `qa`'s.
- The identity must be in `eu-west-2`, and its account's SES out of the sandbox for `qa` to email any address.
- Rotating the key means setting `NovuSesAccessKeyId` and `NovuSesSecretAccessKey` again and deploying.
