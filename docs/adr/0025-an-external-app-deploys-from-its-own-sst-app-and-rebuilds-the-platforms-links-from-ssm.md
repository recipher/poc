# An External App deploys from its own SST app, and rebuilds the platform's links from SSM

An **External App** is its own deploy unit, so that once it has been admitted ([0023](./0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)) it can ship without a platform deploy, as another team's App would.

- **Its own SST app.** It lives in `external/<slug>/`, outside the npm workspaces, with its own `sst.config.ts`, lockfile, `sst` version and checks (typecheck, lint, test, format), which it runs itself. The root checks don't cover it. It uses the same AWS account, region, Auth0 tenants and stage names as the platform.
- **Vendored packages.** It depends on `@poc/frame`, `@poc/chrome`, `@poc/auth` and `@poc/ui` as `npm pack` tarballs committed under `vendor/` and referenced with `file:`. They hold raw `.ts` from one platform commit, with no build step: Vite inlines them, and the lockfile's integrity hash pins them. The platform owns packing (`pack:poc`, which refuses a dirty tree so the snapshot's sha means something). The External App owns `npm run vendor`, which re-packs, replaces `vendor/` and reinstalls. When the artifact repo arrives, only the specifiers change. How a stale snapshot stays compatible with the live Shell is covered in [0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md).
- **Links rebuilt from SSM.** SST has no cross-app references. So the platform publishes, once, under `/poc/<stage>/platform/…`, the values that only it knows and that are the same for every External App: the `Auth0` link's domain and Shell client id, the sign-out record's table, and off `qa` the Impersonation record's table and lookup client. `platformLinks()`, in the vendored `@poc/auth/platform-links`, reads them and rebuilds links under the same names (`Auth0`, `SignOutRecord`, `ImpersonationRecord`, `ImpersonationLookup`), granting only the platform's read actions. That means `@poc/auth` works unchanged. It sits apart from `@poc/auth/infra`, which holds the parameter names and the checks, because it uses SST's globals and `infra` stays free of them, so its tests can import it. Reviewing an External App's infra comes down to one check: it calls `platformLinks()` and grants nothing else on those tables, it puts Events on the platform's Bus only through `platformBus()`, granting `events:PutEvents` to the function that announces and nothing else ([0028](./0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)), and it joins the network only through `platformNetwork()`, with its own security group ([0026](./0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)). The parameter names are part of the contract (0024).
- **URLs computed, never looked up.** The External App computes its own URL and the **Shell**'s from the stage's domain, as `infra/domain.ts` does. The platform computes the External App's URL for the link that Admission adds. Each side holds the convention, and if they drift, framing and sign-in fail closed.

**Who owns what**

| External App                                                                                                               | Platform                                                                       |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Its Auth0 client (for now), cookie secret and connection enablement, declared as `infra/auth.ts` declares a Platform App's | Tenant settings, the `qa` custom domain, roles and the roles-claim Action      |
| A `poc-<slug>-deploy` machine-to-machine client, scoped to clients, client keys and connections only                       | The sign-out and Impersonation records and the lookup client, published to SSM |
| Its hostname, certificate and DNS record on `qa`                                                                           | The `apps` entry, framing allow-list and URL link (0023)                       |

The External App owns its Auth0 client because the dev and `qa` tenants are already shared, so every App's deploy can reach every other team's clients anyway. Having the platform hold the client would also move its secret across apps: a `SecureString` read through Pulumi lands in plain text in the reader's state. Production will move to a shared Auth0 setup that the platform owns. That is a later decision.

**Stages.** Both apps default to the same personal stage name. The platform's stage must be deployed (or must have run `sst dev` once) before the External App's stage, and `platformLinks()` fails clearly when it hasn't been. Each side removes only its own resources. With the platform's stage gone, the External App fails at its next deploy. With the External App's stage gone, the Shell shows a frame that doesn't load. Both fail closed.

## Considered Options

- **A workspace inside the platform's SST app**: no vendoring, but no independent deploy either, and every team's change would go through the platform's checks and pipeline.
- **Cross-app references** (Pulumi stack references, `Component.get`): SST runs Pulumi on a per-run local backend that holds only the current app and stage, and `Component.get` shares across stages of one app only.
- **Consuming the packages another way**: `file:` directories symlink into a platform checkout and pin nothing; a local registry such as Verdaccio means dropping `private` and running a registry for every install; a build step isn't needed, since Vite inlines the source.
- **The platform declares each External App's Auth0 client**: a platform deploy for every client change, and the client's secret crossing from the platform's state into the External App's.
- **Granting through `Dynamo.get`**: it links the table but grants `dynamodb:*` on the platform's records.

## Consequences

- The External App type-checks the vendored source, so its TypeScript version and strictness must match the platform's.
- The platform's values reach the External App only at its next deploy.
- The External App sets only its own `Auth0Domain`, `Auth0ClientId` and `Auth0ClientSecret` secrets, from its deploy client. `sst.Secret` is per app, so it never reads the platform's.
- Running in **Shell mode** locally takes two `sst dev` sessions, one per app, each in its own terminal.
