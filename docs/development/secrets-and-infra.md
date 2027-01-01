# Secrets and infrastructure

## Secrets

`npm run secrets:set` sets the platform's SST secrets from `.env` (`scripts/set-secrets.sh`), each from its upper-case variable: `AUTH0_DOMAIN` becomes `Auth0Domain`. It sets only the secrets the stage needs, and fails, setting none, if any is missing or empty. Its arguments go on to `sst secret set`:

```sh
npm run secrets:set -- --fallback      # every personal stage
npm run secrets:set                    # your personal stage only
npm run secrets:set -- --stage qa      # qa, from .env.qa
```

| Variable                      | Secret                      | Stages                       |
| ----------------------------- | --------------------------- | ---------------------------- |
| `AUTH0_DOMAIN`                | `Auth0Domain`               | all                          |
| `AUTH0_CLIENT_ID`             | `Auth0ClientId`             | all                          |
| `AUTH0_CLIENT_SECRET`         | `Auth0ClientSecret`         | all                          |
| `OWNER_DEFAULT_PASSWORD`      | `OwnerDefaultPassword`      | all but `qa` (dev tenant)    |
| `NOVU_SECRET_KEY`             | `NovuSecretKey`             | `qa`, `production`           |
| `NOVU_APPLICATION_IDENTIFIER` | `NovuApplicationIdentifier` | `qa`, `production`           |
| `FGA_STORE_ID`                | `FgaStoreId`                | `qa`, `production`           |
| `FGA_DEPLOY_CLIENT_ID`        | `FgaDeployClientId`         | `qa`, `production`           |
| `FGA_DEPLOY_CLIENT_SECRET`    | `FgaDeployClientSecret`     | `qa`, `production`           |
| `FGA_WRITER_CLIENT_ID`        | `FgaWriterClientId`         | `qa`, `production`           |
| `FGA_WRITER_CLIENT_SECRET`    | `FgaWriterClientSecret`     | `qa`, `production`           |
| `FGA_READER_CLIENT_ID`        | `FgaReaderClientId`         | `qa`, `production`           |
| `FGA_READER_CLIENT_SECRET`    | `FgaReaderClientSecret`     | `qa`, `production`           |
| `FGA_INBOX_CLIENT_ID`         | `FgaInboxClientId`          | `qa`, `production`           |
| `FGA_INBOX_CLIENT_SECRET`     | `FgaInboxClientSecret`      | `qa`, `production`           |
| `FGA_GATEWAY_CLIENT_ID`       | `FgaGatewayClientId`        | `qa`                         |
| `FGA_GATEWAY_CLIENT_SECRET`   | `FgaGatewayClientSecret`    | `qa`                         |
| `NOVU_SES_ACCESS_KEY_ID`      | `NovuSesAccessKeyId`        | `qa`, `production`, optional |
| `NOVU_SES_SECRET_ACCESS_KEY`  | `NovuSesSecretAccessKey`    | `qa`, `production`, optional |
| `NOVU_SES_FROM`               | `NovuSesFrom`               | `qa`, `production`, optional |

The `NOVU_SES_*` three are for a stage that sends email by an existing SES identity ([A stage's Novu](notifications.md#a-stages-novu)). They're set together, when any of them is in the file, and then it fails if one is missing.

With `--stage <stage>`, it reads `.env.<stage>` instead of `.env` if that exists, so a deployed stage's values never mix with the dev tenant's. Without `.env.<stage>`, it reads `.env`. Values go to `sst` on stdin, so they don't show in the process list.

## Link types

`Resource`'s links are typed by a hand-kept `sst-resource.d.ts`: the root's, which each package that reads `Resource` includes in its `tsconfig.json`, and each External App's own. It types every stage's links, including those only some stages have (`Novu`, FGA `credentials`).

SST's own `sst-env.d.ts` files are gitignored and left out of every typecheck. `sst dev` and `sst deploy` rewrite them each time they run, from the links of that one stage, in every directory with a `package.json` under the SST app (`sst install`, and so `npm ci`, leaves them alone). The root app skips `external/` (`types.ignore` in `sst.config.ts`), so an External App's comes from its own app.

When `infra/` adds a link, add its block to the `sst-resource.d.ts` the code reading it type-checks against: copy it from the `sst-env.d.ts` your next `sst dev` writes, or write it from the link's properties.

## AWS IAM role names

The AWS accounts deny creating any IAM role whose name contains `admin` or `Admin`. SST names a component's roles after the component, so no SST name may contain it.
