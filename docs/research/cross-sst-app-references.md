# How one SST v4 app reads another's resources and outputs

Research for [#228](https://github.com/recipher/poc/issues/228), part of the map [#226](https://github.com/recipher/poc/issues/226). The setup: Holidays, an External App with its own `sst.config.ts`, deploys to the same AWS account (`eu-west-2`) and the same stage names (`qa`, personal `sst dev` stages) as the platform app `poc`. Holidays needs values the platform owns, and the platform needs Holidays' URL.

Versions checked: `sst` 4.17.2. The sources are the platform code in `.sst/platform/src` (what `sst.config.ts` runs) and the Go CLI at tag `v4.17.2` (`github.com/anomalyco/sst`, commit `e49ac31`).

## Summary

- **SST has no first-class cross-app reference.** Its docs cover sharing _across stages of one app_ (`Component.get`) and referencing resources made _outside SST_ (`aws.*.get`, wrapped in `sst.Linkable`). Neither page mentions another SST app's outputs ([share across stages](https://sst.dev/docs/share-across-stages), [reference resources](https://sst.dev/docs/reference-resources), [linking](https://sst.dev/docs/linking)).
- **Pulumi stack references don't work inside SST.** Each SST run gives Pulumi a local `file://` backend that holds only the current app and stage's state, pulled from S3, so there's no other stack to reference (details below).
- **`sst.Secret` is per app.** Secrets live at `secret/<app>/<stage>.json` (fallbacks under `_fallback`), so Holidays can't read the platform's secrets. It sets its own copies.
- **What works: the platform publishes, Holidays looks up.** The platform writes the values to SSM Parameter Store under an agreed path (`aws.ssm.Parameter`). Holidays reads them with `aws.ssm.getParameterOutput` and wraps them in `sst.Linkable`s, or in `sst.aws.Dynamo.get` for the tables, under the names `@poc/auth` expects. This makes an ordering rule: the platform's stage must have deployed (or run `sst dev` once) before Holidays deploys.
- **URLs should be computed, not looked up.** Both directions need URLs: the platform needs Holidays' for `frame-src` and `returnTo`, and Holidays needs the Shell's. Looking them up both ways would make a deploy cycle. Every URL here can be worked out up front, as `infra/domain.ts` already does (`devUrl`, `hostname`), so each side computes the other's from a convention and neither waits for the other.
- **`Resource.*` names can match.** A link's name is its component's name (the last segment of the URN), unique only within one app. So Holidays can declare its own `Auth0`, `HolidaysAuth`, `SignOutRecord`, `ImpersonationRecord` and `ImpersonationLookup` with the same property shapes, and `@poc/auth` works unchanged. Its App code already passes the links in by value (`appAuth("home", { auth0: Resource.Auth0, … })`). Only `impersonationOptions` reads names off `Resource`, and those names are fixed.

## The options

### 1. SSM Parameter Store, written by the platform and read by Holidays (recommended for platform-owned values)

The platform declares `new aws.ssm.Parameter("…", { name: "/poc/<stage>/…", type: "String" | "SecureString", value })` for each shared value. Holidays reads each one with `aws.ssm.getParameterOutput({ name })` and builds its links from them.

- **Primary evidence that it's supported**: these are plain Pulumi AWS provider resources and data sources, which SST passes through (`providers.aws` in `sst.config.ts`). SST itself uses SSM this way, for its bootstrap lookup at `/sst/bootstrap` and per-stage passphrases at `/sst/passphrase/<app>/<stage>` ([state](https://sst.dev/docs/state); `pkg/project/provider/aws.go`, `pathForPassphrase`), and `sst.aws.Vpc` reads and writes `ssm.Parameter` (`components/aws/vpc.ts:757`, `:942`).
- **Limits**: the standard tier is free, with 10,000 parameters per account and region and values up to 4 KB ([AWS: parameter tiers](https://docs.aws.amazon.com/systems-manager/latest/userguide/parameter-store-advanced-parameters.html)). That's ample here.
- **Secrets**: `getParameter`'s `value` is marked sensitive in Pulumi. The docs warn that a decrypted `SecureString` is stored "in the raw state as plain-text" ([Pulumi: ssm.getParameter](https://www.pulumi.com/registry/packages/aws/api-docs/ssm/getparameter/)). SST's state is in the account's own `sst-state-*` bucket, but any client secret the platform publishes ends up in Holidays' state too. That argues for Holidays owning its own Auth0 client and secret (#231), so no secret has to cross.
- **`sst dev`**: `sst dev` deploys the stage's infrastructure for real; only functions and sites run locally. So the platform's `sst dev` on stage `johnny` writes `/poc/johnny/…`, and Holidays' `sst dev` on the same stage reads it. The personal stage name comes from `.sst/stage` in each app's own directory, else the OS username (`cmd/sst/cli/cli.go`, `guessStage`), so by default both apps choose the same name. The constraint matches today's Isolation, which "takes its links from your personal stage through `sst shell`, so `sst dev` must have deployed that stage once" (`docs/development.md`).
- **`qa`**: the same rule. The platform's `qa` deploy must have written the parameters before Holidays' first `qa` deploy.
- **Ordering**: a missing parameter fails Holidays' deploy, or its `sst dev`, at the lookup, which is a clear error. Values that change (a rotated table, a new Auth0 domain) reach Holidays only when Holidays next deploys, because the lookup runs at deploy time and the result is baked into `SST_RESOURCE_*`. The platform can't push a change to Holidays.
- **Removal**: if the platform's stage is removed, Holidays' stage is left with dangling values. Holidays' own `sst remove` deletes nothing of the platform's.

### 2. `sst.Linkable` wrapping looked-up or computed values

This isn't a transport, it's how Holidays turns whatever it found into `Resource.*`. `Linkable`'s `properties` can be "outputs from other resources or constants", and `include` attaches IAM permissions (`components/linkable.ts`; [linking](https://sst.dev/docs/linking)). The SST docs show exactly this pattern for looked-up resources ([reference resources](https://sst.dev/docs/reference-resources)).

- The link name is the Linkable's name. `Link.getProperties` takes it from `urn.split("::").at(-1)` (`components/link.ts:118`, `:148`), and uniqueness is checked only within the app (`link.ts:66–71`). So `new sst.Linkable("Auth0", { properties: { domain, shellClientId } })` in Holidays gives `Resource.Auth0` there, as the platform's does in its Apps.
- A Linkable that names an AWS resource carries no permission unless it has an `include: [sst.aws.permission({ actions, resources })]`. Under `sst dev` the local server uses the developer's own credentials, so a missing permission only shows up on `qa`.
- **Constants**: anything derivable from the stage needs no lookup at all, such as the Shell's URL, the roles claim's name (already a literal repeated in `@poc/auth`'s `core/user` and `infra/auth.ts`), or the tenant's custom domain on `qa`. A constant imposes no ordering.

### 3. `Component.get` / `aws.*.get` on existing resources

`sst.aws.Dynamo.get(name, tableName)` wraps `aws.dynamodb.Table.get`. Its link gives `{ name }` and `dynamodb:*` on the table and its indexes (`components/aws/dynamo.ts:900–925`), which is exactly the shape of `Resource.SignOutRecord` and `Resource.ImpersonationRecord` (`{ name: string }`, `packages/auth/src/core/sign-out-record.ts`, `core/auth.ts`). So in Holidays, `sst.aws.Dynamo.get("SignOutRecord", tableName)` is a drop-in, permissions included.

- **It needs the physical name.** The platform's tables are auto-named with a random suffix: `physicalName` adds 8 random characters (`components/naming.ts`; `component.ts:230` gives `aws:dynamodb/table:Table` names that treatment). So `tableName` has to come from option 1 (SSM), or the platform has to pin the name with a `transform` (a replacement, so it would be its own migration).
- Pulumi never updates or deletes a resource read with `get` ([Pulumi: get](https://www.pulumi.com/docs/iac/concepts/resources/get/)), so removing Holidays' stage leaves the platform's table alone.
- Components with `get`: `Dynamo`, `Bus`, `Bucket`, `Vpc`, `Postgres`, `Aurora`, `Queue`, `SnsTopic`, `Email`, `CognitoUserPool` and others (`grep "static get" components/aws`). Frontends (`React`, `Nextjs`, `StaticSite`) have none: "complex components like our frontends … are not likely to be supported" ([share across stages](https://sst.dev/docs/share-across-stages)). So the Shell's URL can't be got this way, which is why it's computed (option 2).
- `Bus.get` is the route to the platform's Bus, for later, when Holidays has Events (out of scope now).
- **Ordering and `sst dev`**: the same as option 1. The table has to exist, which it does once the platform's stage has deployed or run `sst dev`.

### 4. Stack outputs and Pulumi stack references: not workable in SST

- Pulumi's `StackReference` takes `organization/<project>/<stack>` on a DIY backend ([Pulumi: stacks](https://www.pulumi.com/docs/iac/concepts/stacks/)), which for SST would be `organization/poc/qa`.
- But SST runs Pulumi with `PULUMI_BACKEND_URL=file://<workdir>` (`pkg/project/run.go:111`, `:261`). That workdir is a fresh `.sst/pulumi/<id>` (`pkg/project/workdir.go:23–28`), into which it pulls only `app/<app>/<stage>.json` from the state bucket (`workdir.go:93–110`, `provider/aws.go:547`). Another app's stack isn't there, so a reference to it can't resolve. Even if its JSON were fetched, its secrets are encrypted with that app's own passphrase (`/sst/passphrase/<app>/<stage>`).
- The `return { … }` outputs of `sst.config.ts` are written only to the deploying machine's `.sst/outputs.json` (`pkg/project/run.go:648`; this repo's holds the `qa` URLs from the last local deploy). Nothing else can read them.
- Reading the platform's state file straight from the `sst-state-*` bucket would tie Holidays to SST's internal layout. Rejected.

### 5. `sst.Secret`: not a cross-app channel

`sst secret set` stores secrets at `secret/<app>/<stage>.json`, or `secret/<app>/_fallback.json` for `--fallback` (`pkg/project/provider/provider.go:205–226`, `aws.go:547`). They reach the config through `SST_SECRET_<Name>` (`components/secret.ts`). Holidays' `sst.Secret("Auth0ClientId")` is therefore a different secret from the platform's, and someone sets it separately (`npx sst secret set … --stage qa` and `--fallback`, as `docs/development.md` describes for the platform).

Secrets suit values that are set by hand for each app rather than derived, such as the deploying Auth0 client's credentials, if Holidays' deploy manages its own Auth0 client (#231). Each app then holds its own copy, and rotating them means setting both.

## Which way each value flows

| Value                                                       | Needed by | Source                                                                                                                                 | Mechanism                                                                                                      | Ordering        |
| ----------------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------- |
| Shell URL (`SHELL_URL`)                                     | Holidays  | computed: `http://platform.poc.localhost:5173` in dev, `https://platform.poc.qa.testglobal.net` on `qa`                                | constant, as `environment`                                                                                     | none            |
| Holidays' URL (`frame-src`, `returnTo`, allowed logout URL) | platform  | computed from the registry entry (#230): `http://holidays.poc.localhost:5180` in dev, `https://holidays.poc.qa.testglobal.net` on `qa` | constant in the platform                                                                                       | none            |
| `Auth0` (`domain`, `shellClientId`)                         | Holidays  | platform: the `qa` custom domain is derivable, `shellClientId` isn't                                                                   | SSM, then `sst.Linkable("Auth0")`                                                                              | platform first  |
| Roles claim                                                 | Holidays  | a constant in `@poc/auth`                                                                                                              | none needed                                                                                                    | none            |
| `SignOutRecord`                                             | Holidays  | platform's `sst.aws.Dynamo` (auto-named)                                                                                               | table name in SSM, then `Dynamo.get("SignOutRecord", …)`                                                       | platform first  |
| `ImpersonationRecord`, `ImpersonationLookup` (off `qa`)     | Holidays  | platform                                                                                                                               | name, `domain` and `clientId` in SSM, `clientSecret` as a `SecureString`, then `Dynamo.get` and `sst.Linkable` | platform first  |
| `HolidaysAuth` (`clientId`, `clientSecret`, `cookieSecret`) | Holidays  | whichever app owns the client (#231)                                                                                                   | in Holidays' own stack if it owns it; else a `SecureString` in SSM                                             | depends on #231 |

The platform's side doesn't depend on Holidays' deploy at all. So "admit once, then Holidays deploys independently" (#226) holds, as long as the admission (the allow-list entry and the URL convention) is in the platform's code and every value the platform publishes is in place before Holidays' first deploy.

## Recommendation

1. **Compute URLs from conventions on both sides**, never look them up. The existing `devUrl` and `hostname` scheme extends to Holidays (label `holidays`, port 5180). The platform gets Holidays' URL from its registry entry (#230), and Holidays computes the Shell's URL itself, or from a tiny shared helper.
2. **The platform publishes what only it knows to SSM**, under one prefix per stage, for example `/poc/<stage>/platform/…` (the exact names to be set in #231). That covers the `Auth0` link's values, the sign-out record's table name, and off `qa` the Impersonation record's name and the lookup client's credentials. Publish only on stages with a Shell URL, as `infra/auth.ts` does today.
3. **Holidays rebuilds the same links under the same names**: `sst.Linkable("Auth0")`, `sst.aws.Dynamo.get("SignOutRecord", …)`, `sst.aws.Dynamo.get("ImpersonationRecord", …)`, `sst.Linkable("ImpersonationLookup")`, plus its own `HolidaysAuth`. `@poc/auth` and its `impersonationOptions` then work unchanged. Keep this lookup in one small module in Holidays' infra (or in a later published helper), so the SSM path names live in one place on the reading side.
4. **Avoid sending secrets across the boundary.** Prefer Holidays owning its own Auth0 client, so `HolidaysAuth` never goes through SSM. ImpersonationLookup's secret is the exception, dev-only and read-only scoped; it could also stay out of Holidays entirely if Holidays doesn't offer Impersonation in Isolation.
5. **Document the ordering rule**: the platform's stage, `qa` or personal, must be up before Holidays deploys or runs `sst dev`. That mirrors today's "`sst dev` must have deployed the stage once" for Isolation.

## Open questions for the grilling tickets

For #230 (registry):

- Where does Holidays' URL convention live, so the platform's allow-list and the Shell's App list agree with Holidays' own `devUrl` and hostname: in the platform's registry entry, or in a shared published helper?
- Should the platform also publish the registry to SSM (say, a JSON parameter), so an External App's pinned `@poc/chrome` could learn of other Apps at deploy time? That would be read at Holidays' deploy, not live, and would make Holidays' copy stale until it next deploys.
- Port 5180 and the `holidays` label sit in `infra/domain.ts`'s `Package` table today. Does the registry extend that table, or sit beside it?

For #231 (ownership):

- Which values does the platform publish? Do the SSM path and name scheme (`/poc/<stage>/…`) become part of the versioned contract (ADR 0009), given that a rename breaks every External App's next deploy?
- Does Holidays own its Auth0 client (so its deploy needs the deploying Auth0 client's credentials as its own `sst.Secret`s, set with `--stage qa` and `--fallback`), or does the platform own it and publish a `SecureString` secret, which lands in plain text in Holidays' state?
- Who grants Holidays' server `dynamodb:*` on the sign-out record? `Dynamo.get`'s link does it from Holidays' side, so the platform doesn't control it. Is that acceptable, or should the platform publish an IAM policy or role instead?
- Does Holidays enable its client on the shared database connection itself (`auth0.ConnectionClient`, as `infra/auth.ts` does per package)? That needs the connection's ID, which it can look up by name (`auth0.getConnectionOutput`) with no SSM.
- Does Holidays get Impersonation (off `qa`), and so the lookup client's secret?
- Does the `qa` DNS record for `holidays.poc.qa.testglobal.net` go in Holidays' stack (it can look up the zone by name, as `qaZone()` does) or the platform's?
- Stage lifecycle: if the platform's stage is removed while Holidays' remains, Holidays keeps stale links. Is that acceptable for personal stages?
