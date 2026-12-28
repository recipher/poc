# Running locally, and setting up a stage

- **Running locally** (`poc.localhost` hostnames, Isolation, Impersonation, running an Assistant Tool by hand, test coverage): [development/local.md](development/local.md)
- **Maintenance** (`POC_MAINTENANCE` locally, `npm run maintenance` on a stage, runbook for breaking changes): [development/maintenance.md](development/maintenance.md)
- **Databases** (Docker Postgres & DynamoDB Local, `db:*` scripts, roles, test/e2e DBs, writing migrations, Aurora clusters, Session Manager port forwarding): [development/databases.md](development/databases.md)
- **Events and Nudges** (EventBridge Bus & Copies under `sst dev`, Realtime/IoT Core Nudges, `dev: false` Lambdas, Isolated App behaviour): [development/events-and-nudges.md](development/events-and-nudges.md)
- **Notifications** (local Novu & Mailpit in Docker, a stage's Novu Cloud, `emailStages` & SES): [development/notifications.md](development/notifications.md)
- **FGA** (local OpenFGA & `POC_ADMINISTRATORS`, setting up a stage's Auth0 FGA store & clients, `fga:administrator`, `fga:reconcile` drift repair): [development/fga.md](development/fga.md)
- **Auth0 tenants** (shared `qa` and dev tenants, seeded Owners & `OwnerDefaultPassword`, deploying client's scopes, Auth0 roles leftovers): [development/auth0.md](development/auth0.md)
- **External agents / MCP gateway** (`qa` gateway setup, Auth0 CIMD & `Global` connection, connecting Claude, `fga:external-agents`): [development/external-agents.md](development/external-agents.md)
- **Secrets and infrastructure** (`npm run secrets:set` & `.env.<stage>` table, hand-kept `sst-resource.d.ts` link types, AWS IAM `admin` role-name ban): [development/secrets-and-infra.md](development/secrets-and-infra.md)
- **Unmigrated Applications and External Apps** (adding an Unmigrated Application, admitting an External App, SSM platform parameters, Shell mode, raising the Contract floor, `pack:poc`): [development/apps.md](development/apps.md)
- **Files' runbooks** (for an Administrator: a Misdelivery and its 72 hours, erasure requests, recording an Overseas basis, leavers): [development/files-runbooks.md](development/files-runbooks.md)
- **Releasing Files on `qa`** (the order of the deploys, announces and checks, and closing it again): [development/files-qa-release.md](development/files-qa-release.md)
