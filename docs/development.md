# Running locally, and setting up a stage

## Hostnames

Each package is served at the root of its own origin, and the Shell frames each App's origin at `/<slug>/*`.

- **`qa`**: `<name>.poc.qa.testglobal.net` (the Shell is `platform`), in the zone `infra/domain.ts` looks up.
- **Other deployed stages**: their CloudFront URLs. They have no Shell URL, so they set no `frame-ancestors` and get no Auth0: the Shell can't show the Apps there ([ADR 0003](adr/0003-framing-is-allow-listed-and-fails-closed.md)), and their packages refuse every page.
- **Dev**: a hostname per package under `poc.localhost`, on a fixed port (`devUrl` in `infra/domain.ts`).

Each package gets its own hostname so each keeps its cookies to itself. On one shared `localhost`, every request carried every package's Auth0 Session and went over the dev servers' 16 KB header limit (a 431).

Chrome and Firefox resolve `*.localhost` themselves. Safari needs `npm run dev:hosts` (`-- remove` takes the entries out again). Node doesn't resolve them, so server-side code and Playwright's request API can't reach these hostnames.

## Isolation

`npm run dev:isolated -w @poc/<app>` runs one App without the Shell ([ADR 0006](adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)). It takes its links from your personal stage through `sst shell`, so `sst dev` must have deployed that stage once. It uses the App's usual port, so it can't run alongside `sst dev`'s copy of the App. `POC_ISOLATED` is honoured only on a dev server: a production build ignores it.

## The dev tenant is shared

Every personal stage signs in with the same Auth0 dev tenant.

- **Access manages everyone's Users there.** Blocking a User on your stage blocks them for every developer.
- **The `administrator` role is made by hand, once.** Role names are unique on a tenant, so only `qa` creates its role. A personal stage looks the dev tenant's up by name, and its deploy fails until someone has created it in the dashboard (User Management, Roles). No stage owns it, so no stage's `sst remove` deletes it.
- **Roles are granted outside the code**, in the dashboard or by a script. A change reaches each package at its next sign-in.

## The deploying client's scopes

The deploying client is the machine-to-machine application whose id is the `Auth0ClientId` secret. On each tenant it needs these Management API scopes, on top of what the clients and tenant settings already need:

- `read:actions`, `create:actions`, `update:actions`, `delete:actions`
- `read:triggers`, `update:triggers`
- `read:roles`, `read:role_members` (looking a role up reads its members too, and fails with 403 without this)
- `create:roles`, `update:roles`, `delete:roles` (on `qa`)
- `read:client_grants`, `create:client_grants`, `update:client_grants`, `delete:client_grants` (for Access's Management API client)

## AWS IAM role names

The AWS accounts deny creating any IAM role whose name contains `admin` or `Admin`. SST names a component's roles after the component, so no SST name may contain it.
