# Postgres on AWS with SST v4

Research for [#63](https://github.com/recipher/poc/issues/63), part of the map [#62](https://github.com/recipher/poc/issues/62). It feeds [#67](https://github.com/recipher/poc/issues/67) (the AWS shape for the Apps' databases). Researched 2026-12-05 against SST 4.17.2 (this repo's pin), read from the installed source in `.sst/platform/src/components/aws/`, the same files as [`sst/sst` at `v4.17.2`](https://github.com/sst/sst/tree/v4.17.2/platform/src/components/aws). Prices are on-demand, in USD, for `eu-west-2`, taken from AWS's public Price List API on 2026-12-05 ([RDS offer](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/eu-west-2/index.json), [VPC offer](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonVPC/current/eu-west-2/index.json), and the price maps behind the [EC2](https://aws.amazon.com/ec2/pricing/on-demand/) and [VPC](https://aws.amazon.com/vpc/pricing/) pricing pages). A month is 730 hours.

## Answer

- **`sst.aws.Postgres` makes one RDS for PostgreSQL instance.** It requires a `vpc` and puts the database in that VPC's private subnets. Its `link` gives the App `host`, `port`, `username`, `password` and `database`.
- **Its `dev` prop handles personal stages.** Under `sst dev` it creates no RDS and no AWS resources at all. The link then carries the local Docker values instead. On `sst deploy` the prop is ignored.
- **The App's server function must join the VPC** (`vpc` on `sst.aws.React`) to reach a private database. **Once it has, it can't reach the internet**, which includes Auth0, unless the VPC has a NAT. DynamoDB can come through a free gateway endpoint instead.
- **Use SST's EC2 NAT (`nat: "ec2"`) on `qa`.** It costs about $14 a month for the two AZs, against about $80 for managed NAT gateways.
- **RDS Proxy isn't needed on `qa`.** It's optional for Lambda and costs about $25 a month for each `db.t4g.micro`, which is more than the database itself. Keep each Lambda's pool to one connection instead.
- **Three `db.t4g.micro` databases on `qa` cost about $63 a month in total**: three databases at about $16 each ($47), the EC2 NAT ($14), Secrets Manager ($1.20) and Cloud Map ($0.50). With managed NAT it's about $129. Adding RDS Proxy adds about $74.

## 1. `sst.aws.Postgres`

Source: [`postgres.ts`](https://github.com/sst/sst/blob/v4.17.2/platform/src/components/aws/postgres.ts); docs: [SST: Postgres](https://sst.dev/docs/component/aws/postgres/).

What it creates on a deployed stage:

- an `rds.Instance`: engine `postgres`, version `"17"` by default, class `db.${instance}` (`t4g.micro` by default), Single-AZ, gp3 storage, `allocatedStorage: 20` with autoscaling up to `storage` (20 GB minimum), `storageEncrypted: true`, `backupRetentionPeriod: 7`, `performanceInsightsEnabled: true`, `skipFinalSnapshot: true`, `autoMinorVersionUpgrade: false`, `applyImmediately: true` and `deleteBeforeReplace: true`;
- an `rds.SubnetGroup` over `vpc.privateSubnets` when you pass an `sst.aws.Vpc`, or over the subnets you list;
- an `rds.ParameterGroup` with `rds.force_ssl = 0` and `rds.logical_replication = 1`, so TLS is optional;
- a master password: a 32-character `RandomPassword` unless you set `password`. It's stored in a Secrets Manager secret (`<name>ProxySecret`) **whether or not the proxy is on**, and the instance is tagged with the secret's id;
- if `proxy` is set: an `rds.Proxy` in the same subnets, with a role that may read the secret, a default target group and a target. Its link's `host` then becomes the proxy endpoint.

Things to know:

- **No security group is set on the instance**, so RDS uses the VPC's default security group. SST's `Vpc` creates that group to allow all inbound traffic from the VPC's CIDR and all outbound traffic ([`vpc.ts` `createSecurityGroup`](https://github.com/sst/sst/blob/v4.17.2/platform/src/components/aws/vpc.ts)). A function in the same VPC can therefore reach port 5432 with no extra rules.
- **`database` defaults to the app name** (`poc`). Set it per App. Changing `username` or `database` later destroys and recreates the database, according to the prop docs.
- Changing `version` or `instance` restarts the instance (downtime). `blueGreen: true` reduces that.
- `multiAz`, `transform.instance` (for `deletionProtection`, `skipFinalSnapshot: false` and the like), `transform.parameterGroup` (for example `rds.force_ssl = 1`) and `transform.proxy` are the knobs that production's settings will need. Those settings are a later ticket.
- `sst.aws.Postgres.get(name, { id, proxyId })` references an instance made by another stage. The map doesn't need it.

## 2. The `dev` override, and local Docker

From `registerDev()` in `postgres.ts`:

- When `dev` is set **and** `$dev` is true (that is, under `sst dev`), the constructor returns early. **No password, secret, subnet group, parameter group, instance or proxy is created.** The getters (`host`, `port`, `username`, `password`, `database`) return the `dev` values, so the link carries them.
- Defaults are `host: "localhost"` and `port: 5432`. `username` and `database` fall back to the top-level props. `password` must be set under `sst dev` (either `dev.password` or the top-level `password`), or the deploy throws.
- It adds a `DevCommand` pane to `sst dev`'s multiplexer that prints the expected username, password, database and host:port. It doesn't start Postgres: you run the container yourself, for example `docker run … postgres:17` as the component's docs show, or Docker Compose from `@poc/db`.
- On `sst deploy` (`$dev` false), `dev` is ignored and RDS is created.

This fits the map's local setup: **one container, with a database and a role per App.** Each App's `Postgres` gets `dev: { database: "worker", username: "worker", password: "…", port: 5432 }`, and the three differ only in database and role.

**The VPC arg is still required under `sst dev`**, since the type makes it mandatory. It's only read before the early return, though, so nothing is created from it. To keep personal stages free of a VPC, create the `Vpc` only when `!$dev` and pass the database a placeholder under `$dev` (for example `vpc: { subnets: [] }`). Pass the React component `vpc: undefined` under `$dev`: `sst dev` doesn't deploy the site's server function, and the placeholder `createDevServer()` function takes no `vpc` (`ssr-site.ts`). This follows from the source but hasn't been run.

**Isolation** takes its links from the personal stage through `sst shell`. Those links were written by `sst dev`, so they should hold the local values. Check this when building.

## 3. VPC: does the App have to join it?

- `sst.aws.Postgres` requires `vpc` and puts the database in private subnets. It isn't publicly accessible unless you pass public subnets and `transform.instance` sets `publiclyAccessible: true`.
- To reach a private instance, the App's server Lambda must be in the same VPC. `sst.aws.React` takes `vpc` (`SsrSiteArgs.vpc`, typed as `FunctionArgs["vpc"]`) and passes it to the server `Function` ([`ssr-site.ts`](https://github.com/sst/sst/blob/v4.17.2/platform/src/components/aws/ssr-site.ts)). With an `sst.aws.Vpc`, the function uses `vpc.privateSubnets` and `vpc.securityGroups` and gets `AWSLambdaVPCAccessExecutionRole` ([`function.ts`](https://github.com/sst/sst/blob/v4.17.2/platform/src/components/aws/function.ts)).
- If the VPC has no NAT, SST itself warns: "functions are deployed in the … VPC, which does not have a NAT gateway. As a result, these functions cannot access the internet" (`function.ts` `normalizeVpc`).
- AWS: a VPC-connected function "is restricted to resources within that VPC, unless the VPC has internet access". "Connecting a function to a public subnet doesn't give it internet access": the function must go in private subnets that route through a NAT ([Lambda: internet access for VPC functions](https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc-internet.html)).
- **Only the three Apps' server functions join the VPC.** The Shell and Access don't, because they have no database here. One `sst.aws.Vpc` per stage can hold all three databases.
- `sst.aws.Vpc` creates 2 AZs by default, with a public and a private subnet in each, an internet gateway and a default security group. **It creates no NAT unless you set `nat`.** It costs $0.50 a month for its Cloud Map namespace, per SST's docs in `vpc.ts`. RDS needs a subnet group across at least two AZs, which the default satisfies.

## 4. Reaching Auth0 and DynamoDB from inside the VPC

| Way out                                    | Covers                                                            | How in SST                                                                                                                                                | `eu-west-2` cost (2 AZs)                                                                                                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Managed NAT gateway** (`nat: "managed"`) | everything: Auth0, DynamoDB, any AWS API                          | `sst.aws.Vpc` creates one NAT gateway and one Elastic IP per AZ                                                                                           | $0.050/h each, so 2 × $36.50 = **$73.00**, plus 2 public IPv4 addresses × $3.65 = $7.30. **About $80.30 a month**, plus $0.050 per GB processed                                      |
| **EC2 NAT** (`nat: "ec2"`)                 | everything                                                        | `sst.aws.Vpc` creates one `t4g.nano` [fck-nat](https://github.com/AndrewGuenther/fck-nat) instance and one Elastic IP per AZ                              | $0.0047/h each, so 2 × $3.43 = **$6.86**, plus 2 public IPv4 × $3.65 = $7.30. **About $14.20 a month**, plus each instance's small EBS root volume and data transfer out (EC2 rates) |
| **DynamoDB gateway endpoint**              | DynamoDB only (`SignOutRecord`)                                   | not in `sst.aws.Vpc`: add an `aws.ec2.VpcEndpoint` (`vpcEndpointType: "Gateway"`, service `com.amazonaws.eu-west-2.dynamodb`) on the private route tables | **Free.** "There is no additional charge for using gateway endpoints" ([AWS](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-ddb.html))                             |
| Interface endpoints (PrivateLink)          | AWS services only. **Not Auth0**, which is on the public internet | `aws.ec2.VpcEndpoint` (`Interface`)                                                                                                                       | Per endpoint per AZ per hour, plus $0.01 per GB ([PrivateLink pricing](https://aws.amazon.com/privatelink/pricing/)). Not needed here                                                |

Sources for the table:

- NAT gateway rates: $0.050 per hour and $0.050 per GB in London (EC2 price map, `EU (London)`). They're billed per partial hour, and processing is charged "for each gigabyte processed through the NAT gateway" ([VPC pricing](https://aws.amazon.com/vpc/pricing/)).
- `t4g.nano` costs $0.0047 per hour in London (EC2 price map).
- Public IPv4 costs $0.005 per hour, in use or idle (VPC offer, `EUW2-PublicIPv4:InUseAddress`). SST allocates an Elastic IP per AZ for both NAT types (`vpc.ts` `createElasticIps`). AWS's VPC pricing page says the charge applies to "any public IPv4 address associated with a resource launched in an Amazon VPC". Its applying to a NAT gateway's Elastic IP is read from that general wording, not stated outright.
- SST calls the EC2 NAT "10x cheaper" than managed (`vpc.ts`). It's a single instance per AZ, with no managed failover. **Auth0 is on the public internet, so some NAT is unavoidable** once the function is in the VPC: sign-in calls Auth0 from the server. The gateway endpoint is optional. It takes the DynamoDB traffic off the NAT and saves the per-GB charge, which is negligible at `qa`'s volume.

## 5. Credentials through `link`

- `Postgres.getSSTLink()` exposes `{ database, username, password, port, host }`. Here `host` is the proxy's endpoint if there is a proxy, or else the instance's address.
- Add the database to the App's `link` (`link: [...authLinks("worker"), workerDb]`). The server reads `Resource.WorkerDatabase.host` and so on from `sst`. SST's own example builds a `pg` `Pool` from exactly these values ([SST: Postgres](https://sst.dev/docs/component/aws/postgres/)). A Kysely `PostgresDialect` takes the same `Pool`.
- Under `sst dev`, the same names carry the `dev` values, so the App's code doesn't branch.
- The password is the master user's. Per-App roles inside the database aren't needed on RDS, because each App has its own instance. Locally, the `dev` prop takes each App's own role on the shared container.
- **One gap for migrations on deploy ([#69](https://github.com/recipher/poc/issues/69)).** The database is private, so anything that migrates it must run inside the VPC: a Lambda with `vpc` and the link, for example. Alternatively, it can use `sst.aws.Vpc`'s `bastion` with `sst tunnel`. The bastion is free with `nat: "ec2"`, since SST reuses the NAT instance; otherwise a `t4g.nano` costs about $3 a month (`vpc.ts`). The deploying machine can't reach the database directly.

## 6. RDS Proxy: needed for Lambda?

**Not needed. It's optional.**

- AWS recommends RDS Proxy "if your applications frequently open and close connections, or keep a large number of long-lived connections open" ([RDS quotas: max connections](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_Limits.html#RDS_Limits.MaxConnections)). It pools and shares connections, queues surges and speeds up failover ([RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.html)).
- PostgreSQL's default `max_connections` is `LEAST({DBInstanceClassMemory/9531392}, 5000)` ([same page](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_Limits.html#RDS_Limits.MaxConnections)). For a 1 GiB `db.t4g.micro` that's at most about 110, and less once RDS's reserved memory is taken off. Each warm Lambda instance keeps its own pool, so with a pool `max` of 1, connections roughly equal the App's concurrent Lambda instances. That's far below the limit on `qa`.
- Limits: the proxy must be in the database's VPC and **can't be publicly accessible**. It listens on 5432 for PostgreSQL. It needs the default `postgres` database to exist. There are 20 proxies per account per region by default ([RDS Proxy](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-proxy.html)).
- Price: $0.017 per vCPU-hour of the underlying instance in London (RDS offer, `EUW2-RDS:ProxyUsage`, PostgreSQL), with "a 10-minute minimum charge following a billable status change" ([RDS Proxy pricing](https://aws.amazon.com/rds/proxy/pricing/)). A `db.t4g.micro` has 2 vCPUs, so a proxy costs 2 × $0.017 × 730 = **$24.82 a month**, $74.46 for three.
- Production may want it later, for failover with Multi-AZ and for bursts. That decision belongs with production's RDS settings.

## 7. Cost: three small instances on `qa`

RDS for PostgreSQL in London (RDS offer):

| Item                                 | Rate                                                                      | Per App per month |
| ------------------------------------ | ------------------------------------------------------------------------- | ----------------- |
| `db.t4g.micro` Single-AZ             | $0.018/h                                                                  | $13.14            |
| `db.t4g.small` Single-AZ             | $0.036/h                                                                  | ($26.28)          |
| `db.t4g.micro` Multi-AZ              | $0.036/h                                                                  | ($26.28)          |
| gp3 storage, 20 GB (Single-AZ)       | $0.133/GB-month                                                           | $2.66             |
| Backup storage                       | $0.100/GB-month beyond the free allocation                                | ~$0 at seed size  |
| Secrets Manager secret (always made) | [$0.40 a secret a month](https://aws.amazon.com/secrets-manager/pricing/) | $0.40             |
| **Total, `db.t4g.micro`**            |                                                                           | **about $16.20**  |

Whole `qa` stage, three Apps, 2-AZ VPC:

| Shape                                                              | Per month                                        |
| ------------------------------------------------------------------ | ------------------------------------------------ |
| 3 × `db.t4g.micro` + Vpc + **EC2 NAT** + DynamoDB gateway endpoint | **about $63** (48.60 + 0.50 + 14.16)             |
| 3 × `db.t4g.micro` + Vpc + **managed NAT**                         | about $129 (48.60 + 0.50 + 80.30), plus $0.05/GB |
| add RDS Proxy to each                                              | add $74.46                                       |
| 3 × `db.t4g.small` instead of micro                                | add $39.42                                       |
| Lambda outside the VPC, RDS made public (no NAT)                   | about $60 (48.60 + 0.50 + 3 public IPv4 × $3.65) |

SST's docs quote $14 a month for one database and $65 for managed NAT. Those figures are for `us-east-1`, where both cost less than in London.

## 8. Options for #67

1. **Recommended: one private VPC per deployed stage with `nat: "ec2"` and a DynamoDB gateway endpoint.** The three Apps' server functions join the VPC, and each App gets its own `sst.aws.Postgres` with no proxy. The VPC and databases are skipped under `sst dev` through `dev` and `$dev`. It costs about $63 a month on `qa`. The NAT instance doubles as a bastion for `sst tunnel`.
2. **The same with `nat: "managed"`.** This gives AWS-managed, AZ-redundant egress for about $65 a month more. It's worth considering for production, where one `t4g.nano` per AZ is a single point of failure for sign-in.
3. **Public RDS, Lambda outside the VPC.** This needs no NAT and no VPC config on the Apps, but it costs about the same as option 1, because the EC2 NAT is cheap. It puts the databases on the internet, protected only by a password: you'd need `transform.instance` to set `publiclyAccessible` and public subnets, a security group open to `0.0.0.0/0` on 5432 (Lambda has no fixed IPs), and `rds.force_ssl = 1`. RDS Proxy is then unavailable, since it can't be public. **Not recommended.**
4. **Out of the map's scope, noted for completeness: Aurora Serverless v2 with the Data API** (`sst.aws.Aurora`, `dataApi: true`). The Data API is HTTP, so the Lambda needs no VPC or NAT, and it can scale to 0 ACU when idle. In London it costs $0.14 per ACU-hour and $0.10 per GB-month (RDS offer). The map has settled on one RDS instance per App, though, and Kysely would need a Data API dialect rather than `pg`.
