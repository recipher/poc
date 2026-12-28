# Aurora Serverless v2 over `pg` inside a VPC, with Docker locally

On every deployed stage, each App with a database ([ADR 0010](./0010-each-app-owns-its-database.md)) gets its own Aurora Serverless v2 cluster (Postgres 17), which it reaches through Kysely and the `pg` driver over an ordinary TCP connection. The clusters live in each stage's own private subnets, in the account's default VPC (see the note below), so the Apps' servers join those subnets: Worker, Account and Home do, while the Shell, Access and Service, which have no database, stay out. The stage's EC2 NAT instance gives the servers their route to Auth0, and is how a person reaches a cluster, through Session Manager; a gateway endpoint carries DynamoDB (the sign-out record) for free. Off production a cluster scales from 0 to 2 ACU and pauses after 30 minutes idle.

Locally (`sst dev`, Isolation, tests and e2e) nothing in AWS is made for the databases: the same driver talks to one Docker Postgres container with a database and roles per App. The App's code doesn't branch: its `<App>Database` link carries the cluster's values when deployed and the container's under `sst dev`, and its one difference, TLS, is a flag in the link.

## Considered Options

- **The RDS Data API**, which is HTTP, so the servers would need neither the VPC nor a NAT. But Kysely would need a second dialect, the Data API's, beside `pg` for Docker, so tests and local work would exercise different SQL handling from production's, and its types and transactions differ.
- **Plain RDS for PostgreSQL** (`db.t4g.micro`): about $16 a month per App whether used or not, where an idle paused cluster costs only its storage. Its fixed instance also needs resizing as load grows, which Aurora does by scaling.
- **No VPC, with the database made public**: no NAT to pay for, but the database would sit on the internet behind only a password, open to any address since Lambda has no fixed IPs, and RDS Proxy would be ruled out later. One EC2 NAT instance costs a few dollars a month per stage; a managed NAT gateway about $35.

## Consequences

- **A paused cluster takes about 15 seconds to resume**, and has taken 22, so off production the first page after a quiet half hour is slow. The App's server times out at 30 seconds and its connections wait up to 25 (the migrator's 60), so the page loads rather than failing, unless a resume takes longer still. Sessions idle for 10 minutes are closed, so a warm server's pool doesn't keep its cluster awake.
- **Production pauses too, until it goes live.** Its minimum capacity is one setting in `infra/database.ts`, to raise to 0.5 ACU then. Production also gets deletion protection, a final snapshot and 35 days of backups.
- **The NAT is one `t4g.nano`**, in one AZ, with no failover: if it or its AZ stops, the Apps lose Auth0, so sign-in fails. That's acceptable off production; a managed NAT gateway, or a NAT instance per AZ, is the upgrade for production.
- **Aurora Postgres 17 requires TLS.** Deployed links set `ssl`, and the Lambdas load the RDS certificates through `NODE_EXTRA_CA_CERTS`.
- **The deploying machine can't reach a cluster directly.** Migrations run inside the VPC ([ADR 0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), and a person reaches a stage's data by Session Manager port forwarding through the NAT instance.

## 2026-12-05: inside the account's default VPC

The AWS account's policy denies `ec2:CreateVpc`, so a stage can't create a VPC of its own (SST's `Vpc` component creates one). Each deployed stage instead builds its network inside the account's existing default VPC, in `infra/vpc.ts`: two private subnets in two AZs with their own route table, one fck-nat instance in a default public subnet, the gateway endpoints for DynamoDB and S3 on the private route table only, and a security group that the clusters, migrators and App servers share. The default VPC's own subnets and main route table are left alone.

- **Each stage's subnet ranges are listed by hand.** `infra/vpc.ts` maps each deployed stage to two CIDRs inside the default VPC, above its default subnets and clear of every other stage's. Deploying a stage that isn't in the map fails until it's added.
- **One NAT instance per stage**, in one AZ, as above.
- **No `sst tunnel`**, which needs SST's `Vpc` and its bastion. The NAT instance runs the SSM agent, and the stage's security group lets it reach Postgres, so Session Manager forwards a port to a cluster ([docs/development/databases.md](../development/databases.md#reaching-a-deployed-cluster)).
