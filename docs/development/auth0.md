# Auth0 tenants

## `qa`'s tenant is shared

No other stage of ours uses `qa`'s Auth0 tenant, `acting-dev-safeguard`, but other teams' systems do, with their own clients, login Actions and custom domain. So tell its owners before a deploy that changes anything tenant-wide:

- **Tenant settings.** `qa`'s deploy sets the session lifetimes, and what MCP clients need, for every client on the tenant.
- **The custom domains.** `qa`'s is `auth.poc.qa.testglobal.net` ([ADR 0004](../adr/0004-each-package-signs-in-as-its-own-auth0-client.md)), beside another team's, which is the tenant's primary one. The two have clashed on a shared tenant before: that team's pipeline assumed the only custom domain was theirs.
- **Login Actions.** Every Action in the tenant's Login flow runs for every client, ours included. Add one with `auth0.TriggerAction`, never `auth0.TriggerActions`, which would take over the whole flow and remove theirs.

## The dev tenant is shared

Every personal stage signs in with the same Auth0 dev tenant.

- **Access manages everyone's Users there.** Blocking a User on your stage blocks them for every developer.
- **Administrators are FGA's, not the tenant's** ([ADR 0036](../adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): your local stores take them from `POC_ADMINISTRATORS` ([FGA](fga.md)), so making someone an Administrator on your stage changes no one else's.

### Owners on the dev tenant

Adding a Worker or an Account, changing its Owner's email, or adding a member to an Account, an Operations team or a Payroll provider, makes that email a User on the dev tenant, through Access's `AccessSubscriber` ([ADR 0017](../adr/0017-access-makes-owners-users-from-events.md), [Access's README](../../packages/access/README.md#owners-users)). It runs under `sst dev`, like the other subscribers, so only while `sst dev` does.

- **A new Owner is created verified, with a shared default password**, so you can sign in as any Worker's or Account Owner's email at once. An email that's already a User is left as it was, password and all.
- **Seeded Owners are at `recipher.co.uk`**: each seeded Worker's email, and each seeded Account's Owner email, is the person's name, lower case, letters only (`sannevisser@recipher.co.uk`, Acme's `priyashah@recipher.co.uk`). Robert Fugui, one of Harbour Property Group's Workers, also owns it, so `robertfugui@recipher.co.uk` is one User for both, and Priya Shah owns Granite & Co as well as Acme, so `priyashah@recipher.co.uk` Owns two Accounts. Granite & Co's Owner was `lucyfraser@recipher.co.uk`, so on a tenant seeded before then she is a User who owns nothing (on a newer one, invite someone in Access for that). `.env.example` suggests one of each kind for `POC_IMPERSONATE`. A reseed announces only the seeded rows it puts back ([`@poc/db`'s README](../../packages/db/README.md#the-per-app-pattern)), so each seeded Owner's User is made once, and later reseeds make none. On a deployed stage the migrator publishes those Events after the seed. Under `npm run dev`, `db:seed` doesn't publish: the Events wait in the App's outbox until its next write drains it, or the sweep, which runs daily on a personal stage. So edit any Worker or Account, with `sst dev` running, to make the seeded Owners' Users for that App. An Event that reaches the Bus while `sst dev` is off is dropped, and that Owner gets a User when their row next changes.
- **Seeded Account members are at `recipher.co.uk` too** ([ADR 0062](../adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)): Acme's Payroll manager, `paulagrant@recipher.co.uk`, and its Workforce manager, `wendycole@recipher.co.uk`. The seed adds them with no Event, and Access makes a member's User from their Account's Events, so edit Acme, with `sst dev` running, to make their Users.
- **The password is the `OwnerDefaultPassword` secret**, set once for every personal stage, and never in the repo. It must meet the database connection's password policy, or creating each Owner fails and their Events land in `AccessFailedEvents`:

  ```sh
  npx sst secret set OwnerDefaultPassword '<password>' --fallback
  ```

  Ask another developer for the one in use: every Owner already on the dev tenant has it. `qa` doesn't have this secret: its new Owners get Auth0's Change Password email instead, caught by Mailtrap, to set their own.

- **No stage manages the Change Password email template.** On every tenant it's set in the Auth0 dashboard, since the deploying client can't overwrite an existing one. On `qa`, word it to suit all three Users who get it: a new Owner Access welcomes, one who chose "Forgot password", and one who asked from Settings' Password tab (`packages/settings/README.md`). Elsewhere, word it for the last two.
- **No new scopes for Access.** Its Management API client already has `read:users`, which the lookup by email needs, `create:users`, which also sets a new User's `app_metadata`, and `update:users`, which clears the mark on a `qa` Owner once their email is sent. The Change Password email is an Authentication API call, which needs no scope, only a client enabled on the connection (Access's sign-in client).

## The deploying client's scopes

The deploying client is the machine-to-machine application whose id is the `Auth0ClientId` secret. On each tenant it needs these Management API scopes:

- `read:clients`, `create:clients`, `update:clients`, `delete:clients`
- `read:client_keys`, `update:client_keys` (reading each client's secret back, and setting how it authenticates)
- `read:connections`, `update:connections` (looking `Global` up, and enabling each client on it)
- `read:tenant_settings`, `update:tenant_settings`
- `read:custom_domains`, `create:custom_domains`, `update:custom_domains`, `delete:custom_domains` (on `qa`)
- on `qa`, for its External agents ([A stage's External agents](external-agents.md#a-stages-external-agents)): `read:resource_servers`, `create:resource_servers`, `update:resource_servers`, `delete:resource_servers`, and `read:actions`, `create:actions`, `update:actions`, `delete:actions`, `read:triggers`, `update:triggers`
- `read:actions`, `delete:actions`, `read:triggers`, `update:triggers`, and on `qa` `read:roles`, `delete:roles`: only while a stage on the tenant still has its roles Action, which its deploy deletes, with its binding and `qa`'s `administrator` role ([The Auth0 roles' leftovers](#the-auth0-roles-leftovers))
- `read:client_grants`, `create:client_grants`, `update:client_grants`, `delete:client_grants` (for Access's, Settings' and Service's Management API clients, and Impersonation's, and on `qa` the gateway's and Claude's)

An External App deploys its own Auth0 client with its own deploying client, `poc-<slug>-deploy`, scoped to the clients, client keys and connections scopes above only ([An External App's deploy client](../external-apps.md#the-deploy-client)).

## The Auth0 roles' leftovers

FGA decides what a User may see and do ([ADR 0036](../adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), and nothing reads Auth0 roles. A stage's deploy deletes its post-login Action (`poc-<stage>-roles-claim`) and its binding, if it still has them, and on `qa` the `administrator` role. The dev tenant's `administrator` role belongs to no stage, and a personal stage that doesn't deploy keeps its Action. So:

- [ ] On `qa`, when its Action is gone: take the roles scopes off its deploying client, but not the Actions and triggers ones, which its External agents need ([its scopes](#the-deploying-clients-scopes)).
- [ ] On the dev tenant, when no live personal stage still has its Action (Actions, Library): delete the `administrator` role (User Management, Roles); delete every `poc-<stage>-roles-claim` Action left, taking it out of the Login flow first if it's still bound; and take the same scopes off its deploying client.
