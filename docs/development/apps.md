# Unmigrated Applications and External Apps

## Unmigrated Applications

An Unmigrated Application is listed in the Shell's sidebar as a link that leaves the Shell ([ADR 0041](../adr/0041-unmigrated-applications-are-listed-as-links-that-leave-the-shell.md)). None is listed: Payroll was the first, until its Admission as an External App (#1727).

### Adding an Unmigrated Application

1. **The list**: add its entry to `unmigratedApplications` in `packages/chrome/src/apps.ts` (a slug no App takes, label, a Heroicon, `gated` if FGA decides who sees it, and `after`), and cover it in `apps.test.ts`.
2. **The address**: add a function giving its address on each stage to `infra/unmigrated.ts`, made for the first one, with its `sst dev` address as a constant, and cover it in `infra/unmigrated.test.ts`.
3. **The link**: declare an `sst.Linkable` named after it, with that function's `url`, in `infra/<slug>.ts`, and link it to the Shell only, in `infra/shell.ts`. Add its link to `unmigratedLinks` in `packages/shell/app/lib/apps.server.ts`, and its type to the root `sst-resource.d.ts` ([Link types](secrets-and-infra.md#link-types)).
4. **The e2e**: give the Shell its link at the `sst dev` address, as `SST_RESOURCE_<Name>` in `packages/e2e/playwright.config.ts`'s Shell environment.
5. **FGA**, if it's gated: add its slug to `gatedUnmigratedApplications` in `packages/fga/src/model.ts`, and its fixed tuples to `fixedTuples` there (its `platform`, and whatever decides who views it, as Payroll's `account_app`), covered in `model.test.ts` and `model/model.fga.yaml`'s scenarios.

## External Apps

An External App is an App the Shell frames that deploys from its own SST app, in `external/<slug>/`, outside the npm workspaces ([ADR 0025](../adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). Holidays is the first. This section is the platform's side of one; the App's own side, from its setup to its checks, is [docs/external-apps.md](../external-apps.md).

### Admission

One reviewed platform change admits an External App ([ADR 0023](../adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)). It has to merge and deploy before the External App first vendors `@poc/*`, so its slug type-checks there:

1. **The list**: add its entry to `apps` in `packages/chrome/src/apps.ts` (slug, label, a Heroicon, `gated` if FGA decides who sees it, and any `placement`), and cover it in `apps.test.ts`. Nothing marks it as External, and `AppSlug` stays strict.
2. **The hostname**: add its slug to `ExternalApp` in `infra/domain.ts`, and its label and dev port (the next free one) to the hostname table there.
3. **The link**: declare an `sst.Linkable` named after it, with `url: hostUrl("<slug>")`, in `infra/<slug>.ts` (see `infra/holidays.ts`), and link it to the Shell in `infra/shell.ts`. Add its case to `appUrl` in `packages/shell/app/lib/apps.server.ts`, and its type to the root `sst-resource.d.ts` ([Link types](secrets-and-infra.md#link-types)).
4. **Safari**: add `<slug>.poc.localhost` to `names` in `scripts/dev-hosts.sh`.
5. **FGA**, if it's `gated`: add its slug to `gatedApps` in `packages/fga/src/model.ts`, which gives it the fixed tuple `platform:poc` as `platform` on `app:<slug>`, so an Administrator may view it, and add that tuple and its assertions (who may view it, and who may not) to `packages/fga/model/model.fga.yaml`. The model doesn't change. Each stage with FGA needs a client of the External App's own, made by hand (see [A stage's FGA](fga.md#a-stages-fga)).
6. **The e2e Shell**: give it the External App's link with no URL in `packages/e2e/playwright.config.ts`, as on a stage without a domain, since the suite doesn't run it, and list it in the navigation specs (`isolation.spec.ts`, `who-sees-what.spec.ts`).

On a deployed stage without a domain it has no URL, so the Shell leaves it out of `frame-ancestors` and answers its Shell URLs with a 404 ([ADR 0003](../adr/0003-framing-is-allow-listed-and-fails-closed.md)). Until the External App itself is deployed, its frame fails to load.

### The platform's stage first

An External App rebuilds the platform's links from values the platform publishes to SSM, once per stage, under `/poc/<stage>/platform/…` (`infra/platform.ts`): the `Auth0` link's domain and Shell client id, the `SignOutRecord` table's name, the public keys an App checks the Shell's credential by ([ADR 0091](../adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)), on a stage with the MCP gateway what an App checks the gateway's by ([ADR 0101](../adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)), Home's public keys and client id, which an App checks Home's credential by ([ADR 0107](../adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)), off `qa` the `ImpersonationRecord` table's name and the `ImpersonationLookup` client (its secret a `SecureString`), and the Contract floor. On deployed stages it also publishes its private network under `/poc/<stage>/platform/network/…`: the VPC id, the two private subnet ids (a `StringList`) and the NAT instance's security group id, which an External App reads with `platformNetwork()` to put its own cluster in those subnets behind its own security group ([ADR 0026](../adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)); `sst dev` publishes no network. `@poc/auth/infra`'s `platformParameters(stage)` and `platformNetworkParameters(stage)` name them, for both sides.

On every stage, personal ones included, it also publishes its Bus's name and ARN under `/poc/<stage>/platform/bus/…` (`platformBusParameters(stage)`), which an External App's `platformBus()` rebuilds into a `Bus` link granting only `events:PutEvents`, for whatever announces on it ([ADR 0028](../adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)). Under `sst dev` that's your personal stage's real Bus, so an External App's announcements reach your `sst dev`'s subscribers.

So the platform's stage comes first: run the platform's `npm run dev` on your personal stage (once is enough, since the parameters stay until the stage is removed), or deploy it, before the External App's `npm run dev` or deploy on the same stage. Both default to the same personal stage name. Until then, the External App's deploy fails, telling you to run the platform's `sst dev` on that stage first. A deployed stage without a domain publishes only its Bus.

### Shell mode

An External App runs framed by the Shell under `sst dev` in **Shell mode**: the platform's `npm run dev`, then the External App's own `npm run dev`, which runs its own `sst dev`, in **its own terminal**, not a pane of the platform's `sst dev` multiplexer. Each `sst dev` runs its own multiplexer and its own dev servers. Both default to the same personal stage, and the Shell frames the External App at `platform.poc.localhost:5173/<slug>` from its fixed `devUrl`. Sign-in, sign-out, the theme, navigation and Impersonation work as for a Platform App. Its `npm run dev:isolated` runs it in [Isolation](local.md#isolation) with no platform process. See [docs/external-apps.md](../external-apps.md#shell-mode).

### Raising the Contract floor

The Contract level (`contract`, from `@poc/frame/contract`) and the Contract floor (`contractFloor`, in `infra/platform.ts`) guard the Shell–App contract ([ADR 0024](../adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). A breaking change to it goes in three steps:

1. **Expand**: the Shell serves both shapes, and the change raises `contract` in `@poc/frame`. Deploy the platform.
2. **Re-vendor**: each External App runs `npm run vendor` and deploys on each stage. Its deploy publishes its vendored level at `/poc/<stage>/apps/<slug>/contract`.
3. **Contract**: drop the old shape and raise `contractFloor` to the new level.

The platform's deploy reads every `/poc/<stage>/apps/*/contract` before it publishes the floor, and fails when the new floor is above any of them, naming each External App that's behind. Re-vendor and deploy those first. An External App not deployed on the stage has no level there, so it adds no constraint. Keeping the floor where it is always passes.

### Packing

An External App vendors `@poc/frame`, `@poc/chrome`, `@poc/auth` and `@poc/ui`, `@poc/db` if it has a database, `@poc/history` (which needs `@poc/db`) if it keeps History, `@poc/events` (which needs both) if it announces on the platform's Bus ([ADR 0028](../adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)), and `@poc/fga` (which needs `@poc/db`) to ask FGA who may see it ([ADR 0036](../adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), and `@poc/tools` (which needs `@poc/auth` and `@poc/fga`) if it offers the Assistant Tools, as `npm pack` tarballs, and `@poc/stub` for its e2e as a dev dependency ([ADR 0029](../adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)), all from one platform commit. Pack them with:

```sh
npm run pack:poc -- <out-dir> [--since <sha>]
```

- It refuses a dirty working tree, so the snapshot names exactly the commit `HEAD` points at.
- Each tarball is `poc-<name>-0.1.0-<sha>.tgz`, with the full 40-character commit sha, and each package pins its `@poc/*` dependencies to that same exact version, so they install together and only together.
- They hold raw `.ts` and `.tsx` source, with no build step: each package's `files` list in its `package.json` picks the source and leaves out tests and test helpers. A file a vendored package needs at runtime has to be in that list.
- Each package is staged in a temporary directory and packed there, so the working tree is unchanged and the workspace versions stay `0.0.0`.
- With `--since`, the commit an External App's last snapshot names, it also writes `newly-shared.txt` to `<out-dir>`: what the packages export now that they didn't then, types aside, or why it can't tell. Nothing new, no file.

An External App runs it through its own `npm run vendor`, which also rewrites its `file:vendor/…` specifiers, reinstalls, and prints what's newly shared. `npm run vendor:external -- <slug>…` does that for several from one pack ([Re-vendoring](../external-apps.md#re-vendoring)).
