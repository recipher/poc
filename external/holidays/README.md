# Holidays

Holidays is the first **External App**: a React Router App the Shell frames at `/holidays`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). Only Administrators use it. It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks. For now it's one page with a title.

It was admitted into the platform's `apps` list by one platform change ([ADR 0023](../../docs/adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)), so `@poc/chrome` type-checks `slug="holidays"`.

**Only Administrators use it.** Its entry has `role: "administrator"`, so only Administrators see Holidays in the Shell's navigation, and the Shell answers 404 for `/holidays` to anyone else. It also has `notifies: true`, so Administrators, and only they, get a Holidays folder in the Inbox. Holidays refuses anyone else itself, as Service and Access do: its root loader's `permitted` is `@poc/chrome`'s `canUse("holidays", roles)`, and a User without the role sees `NotPermitted` ("Only Administrators can use Holidays.") in place of any page, a missing one included, since their Session for Holidays and the Shell's can disagree.

## Setup

From a clean checkout, with Node 24 (`.nvmrc`) and AWS credentials for the platform's account:

```sh
cd external/holidays
npm ci
# SST's platform types and providers, which `npm run typecheck` needs. It
# deploys nothing.
npx sst install
cp .env.example .env
```

Then, once per tenant, set the three secrets (below), and run the platform's stage first ([Shell mode](#shell-mode)).

Holidays has its own SST app, `poc-holidays`, in `sst.config.ts` and `infra/`: the platform's AWS account, `eu-west-2`, Auth0 tenants and stage names, with its own pinned `sst` version, which started at the platform's. It declares Holidays' site, `Holidays`, and its own Auth0 client, linked as `HolidaysAuth`, and it links the platform's `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and `ImpersonationLookup`, which `platformLinks()` rebuilds from what the platform publishes to SSM ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). The site gets `SHELL_URL` and `APP_URL` from the platform's hostname convention, repeated in `infra/domain.ts`, and `POC_IMPERSONATE` from `impersonationEnvironment()`.

### The secrets

Holidays' only secrets are the `poc-holidays-deploy` machine-to-machine client's, on each tenant: it deploys Holidays' Auth0 client and nothing else.

| Secret              | Value                                       |
| ------------------- | ------------------------------------------- |
| `Auth0Domain`       | the tenant's canonical `*.auth0.com` domain |
| `Auth0ClientId`     | `poc-holidays-deploy`'s client id           |
| `Auth0ClientSecret` | `poc-holidays-deploy`'s client secret       |

Create `poc-holidays-deploy` in the tenant's dashboard (Applications → Create Application → Machine to Machine), authorized for the Auth0 Management API with only these scopes:

- `read:clients`, `create:clients`, `update:clients`, `delete:clients`
- `read:client_keys`, `update:client_keys` (reading the client's secret back, and setting how it authenticates)
- `read:connections`, `update:connections` (looking `Global` up, and enabling the client on it)

So it can't change the tenant's settings, Actions, roles or grants, and it can be revoked on its own. Set the secrets for every personal stage with `--fallback`:

```sh
npx sst secret set Auth0Domain <tenant>.auth0.com --fallback
npx sst secret set Auth0ClientId <client id> --fallback
npx sst secret set Auth0ClientSecret <client secret> --fallback
```

### The platform's Auth0 settings are the reference

Holidays' client, in `infra/auth.ts`, is declared as the platform declares a Platform App's in its `infra/auth.ts`: `regular_web`, named `poc-<stage>-holidays`, RS256 pinned, `/auth/callback`, a logout URL back to its own `/` everywhere but `qa` ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), `initiateLoginUri` on `qa`, `ClientCredentials`, a random cookie secret, and one `ConnectionClient` on the database connection, looked up by name. When the platform changes how it declares its Apps' clients, change Holidays' to match. The tenant's settings, its roles and its post-login Action are the platform's alone.

### `.env`

`.env` (gitignored, from `.env.example`) holds `POC_IMPERSONATE`, the emails an Administrator may impersonate ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). It's Holidays' own, apart from the platform's: `npm run dev` reads it in `sst.config.ts`, and `npm run dev:isolated` loads it through `sst shell`. A value on the command line wins. In Shell mode, list the same emails as the platform's `.env`, so Holidays honours the Impersonations the Shell starts.

## Shell mode

Holidays framed by the Shell at `http://platform.poc.localhost:5173/holidays`, with each on your personal stage. Both default to the same stage name, so they find each other with no configuration.

1. In the platform's checkout, `npm run dev`, as usual. Its first run on a stage publishes the values Holidays rebuilds its links from.
2. In **its own terminal** (a new window or tab, not a pane of the platform's `sst dev` multiplexer), from `external/holidays/`:

   ```sh
   npm run dev
   ```

   It runs `sst dev`, which deploys Holidays' Auth0 client and links, then runs `react-router dev` at `http://holidays.poc.localhost:5180`, on a strict port.

Sign-in, sign-out, the theme, navigation and Impersonation then work as for a Platform App. Holidays' own URL, opened directly, puts you back in the Shell through its Bridge.

## Isolation

```sh
npm run dev:isolated
```

It runs Holidays alone, without the Shell and with no platform process running ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)): `sst shell --target Holidays` hands it its links, then `react-router dev` runs with `POC_ISOLATED=1`. It draws the navigation and header itself, and signs itself in and out. It needs `npm run dev` to have deployed the stage once, and it uses the same port, so it can't run alongside `npm run dev`.

## `qa`

On `qa`, Holidays runs at `https://holidays.poc.qa.testglobal.net`, framed by the Shell at `https://platform.poc.qa.testglobal.net/holidays`. Its site declares that hostname on the `qa` zone (`poc.qa.testglobal.net`, in the platform's account), looked up by name as the platform looks it up, with its own certificate and DNS record, which SST creates and removes with Holidays' stage. On `qa` its Auth0 client has no logout URL, since only the Shell signs out there ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), and has `initiateLoginUri`, which Auth0 accepts only over https. It links no Impersonation records and gets no `POC_IMPERSONATE`: Impersonation is dev-only ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)).

1. **The secrets**: create `poc-holidays-deploy` on the `qa` tenant, with the same scopes as [above](#the-secrets), and set its three secrets for `qa` alone:

   ```sh
   npx sst secret set Auth0Domain <qa tenant>.auth0.com --stage qa
   npx sst secret set Auth0ClientId <client id> --stage qa
   npx sst secret set Auth0ClientSecret <client secret> --stage qa
   ```

2. **The platform first**: deploy the platform to `qa` (`npm run deploy -- --stage qa` in its checkout), from a commit with Holidays' Admission. That publishes the values Holidays rebuilds its links from, under `/poc/qa/platform/…`, and gives the Shell Holidays' URL, for its navigation and `frame-ancestors`.
3. **Then Holidays**, from `external/holidays/`:

   ```sh
   npm run deploy -- --stage qa
   ```

   Its deploy fails when the platform's `qa` stage hasn't published its values, or when the vendored Contract level is below the platform's `qa` floor. Otherwise it publishes its level at `/poc/qa/apps/holidays/contract`, which the platform's next `qa` deploy checks a raised floor against.

## How stages fail

Each side removes only its own resources, and both fail closed, on a personal stage and on `qa` alike. Each message below shows as an error line of its own in the output of `npm run dev` or the deploy, besides Pulumi's wrapped error and its stack trace:

- **No platform stage**: until the platform's `sst dev` has run on the stage (or it's deployed, as on `qa`), Holidays' `npm run dev` or deploy fails with "no platform stage `<stage>`: run the platform's `sst dev` on `<stage>` first". The same happens once the platform's stage is removed. On `qa`, Holidays' site stays deployed until then, but nothing frames it, and its Bridge sends a visitor to a Shell that isn't there.
- **A stale snapshot**: when the vendored Contract level is below the platform's Contract floor, it fails with "re-vendor `@poc/*`" ([Re-vendoring](#re-vendoring)).
- **No domain**: Holidays runs only under `sst dev` and on `qa`. A deployed stage without a domain has no URLs, so it fails at once.
- **Holidays' stage removed**: the Shell still lists Holidays and frames its URL, but the frame doesn't load. On `qa`, Holidays' DNS record and certificate go with its stage, so `holidays.poc.qa.testglobal.net` no longer resolves. Holidays' published Contract level goes too, so it no longer holds the platform's floor down.

## Checks

Run these from `external/holidays/` before calling work done. The platform's root checks don't cover `external/`.

| Script                 | Runs                                    |
| ---------------------- | --------------------------------------- |
| `npm run typecheck`    | `react-router typegen && tsc`, twice    |
| `npm run lint`         | `eslint .`                              |
| `npm test`             | `vitest run`                            |
| `npm run format`       | `prettier --write .`                    |
| `npm run format:check` | `prettier --check .`                    |
| `npm run vendor`       | re-vendors `@poc/*`, then runs the rest |

- TypeScript and its strictness match the platform's (`~6.0.3`, `strict`, `verbatimModuleSyntax`, `isolatedModules`), because `tsc` type-checks the vendored `@poc/*` source as well as Holidays' own.
- The SST app is type-checked apart, with `tsc -p tsconfig.sst.json`, as the platform's root `tsconfig.json` checks its own: SST's platform source, which `sst.config.ts` pulls in, isn't written for the App's module options. It needs `npx sst install` first. It also checks the vendored `platformLinks()`, which uses SST's globals.
- `vitest.config.ts` is kept separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code: `app/root.test.tsx` that an Administrator sees the page and anyone else Not permitted, `app/routes/home.test.tsx` checks the page's title, and `app/routes/not-found.test.ts` that any other path is a 404, which runs the root's middleware (sign-in, framing) on it.

## The vendored `@poc/*` packages

Holidays depends on `@poc/frame`, `@poc/chrome`, `@poc/auth` and `@poc/ui` as `npm pack` tarballs in `vendor/`, referenced as `file:vendor/poc-<name>-0.1.0-<sha>.tgz`. All four come from one platform commit, whose full sha is in their names. They hold raw `.ts` and `.tsx` source with no build step: Vite inlines them, and the lockfile's integrity hashes pin them.

- **Never edit `vendor/` by hand**, and never install a `@poc/*` package another way. Re-vendor instead.
- **Styles:** the root imports `@poc/ui/globals.css`. Its `@source` lines are relative, so Tailwind finds the classes in the vendored `@poc/ui` and `@poc/chrome` under `node_modules/@poc/`, as well as Holidays' own.

### Re-vendoring

```sh
npm run vendor
```

It:

1. runs the platform's `npm run pack:poc` in the platform checkout (`POC_PLATFORM`, by default `../..`), which refuses a dirty tree, so commit there first;
2. replaces the tarballs in `vendor/` with the new ones;
3. rewrites the four `file:vendor/…` specifiers in `package.json`;
4. runs `npm install`, then `typecheck`, `lint`, `test` and `format:check`.

Commit `vendor/`, `package.json` and `package-lock.json` together. To vendor from another checkout, `POC_PLATFORM=/path/to/poc npm run vendor`.

Re-vendor when the platform raises the Contract floor above the Contract level you vendored, or when you want a newer `@poc/*`. The Shell–App contract changes only additively or by expand and contract ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), so a snapshot keeps working with the live Shell until then.
