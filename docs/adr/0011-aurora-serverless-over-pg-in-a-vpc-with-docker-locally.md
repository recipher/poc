# Aurora Serverless v2 over `pg` inside a VPC, with Docker locally

On every deployed stage, each App with a database ([ADR 0010](./0010-each-app-owns-its-database.md)) gets its own Aurora Serverless v2 cluster (Postgres 17), which it reaches through Kysely and the `pg` driver over an ordinary TCP connection. The clusters live in private subnets of one VPC per stage, so the Apps' servers join that VPC: Worker, Account and Home do, while the Shell, Access and Service, which have no database, stay out. The VPC's EC2 NAT instance gives the servers their route to Auth0, and doubles as the bastion for `sst tunnel`; a gateway endpoint carries DynamoDB (the sign-out record) for free. Off production a cluster scales from 0 to 2 ACU and pauses after 30 minutes idle.

Locally (`sst dev`, Isolation, tests and e2e) nothing in AWS is made for the databases: the same driver talks to one Docker Postgres container with a database and roles per App. The App's code doesn't branch: its `<App>Database` link carries the cluster's values when deployed and the container's under `sst dev`, and its one difference, TLS, is a flag in the link.

## Considered Options

- **The RDS Data API**, which is HTTP, so the servers would need neither the VPC nor a NAT. But Kysely would need a second dialect, the Data API's, beside `pg` for Docker, so tests and local work would exercise different SQL handling from production's, and its types and transactions differ.
- **Plain RDS for PostgreSQL** (`db.t4g.micro`): about $16 a month per App whether used or not, where an idle paused cluster costs only its storage. Its fixed instance also needs resizing as load grows, which Aurora does by scaling.
- **No VPC, with the database made public**: no NAT to pay for, but the database would sit on the internet behind only a password, open to any address since Lambda has no fixed IPs, and RDS Proxy would be ruled out later. The VPC and EC2 NAT cost about $14 a month per stage; managed NAT gateways, which would fail over between AZs, about $80.

## Consequences

- **A paused cluster takes about 15 seconds to resume**, so off production the first page after a quiet half hour is slow. The App's server times out at 30 seconds and its connections wait up to 20 (the migrator's 60), so the page loads rather than failing. Sessions idle for 10 minutes are closed, so a warm server's pool doesn't keep its cluster awake.
- **Production pauses too, until it goes live.** Its minimum capacity is one setting in `infra/database.ts`, to raise to 0.5 ACU then. Production also gets deletion protection, a final snapshot and 35 days of backups.
- **The NAT is one `t4g.nano` per AZ**, with no managed failover: if it stops, the Apps in that AZ lose Auth0, so sign-in fails there. Managed NAT is the upgrade for production.
- **Aurora Postgres 17 requires TLS.** Deployed links set `ssl`, and the Lambdas load the RDS certificates through `NODE_EXTRA_CA_CERTS`.
- **The deploying machine can't reach a cluster directly.** Migrations run inside the VPC ([ADR 0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), and a person reaches a stage's data through `sst tunnel`.
