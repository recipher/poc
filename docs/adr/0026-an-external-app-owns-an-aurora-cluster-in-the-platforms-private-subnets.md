# An External App owns an Aurora cluster in the platform's private subnets, behind its own security group

An **External App** that needs a database gets one as a **Platform App** does ([0010](./0010-each-app-owns-its-database.md), [0011](./0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md)): its own Aurora Serverless v2 cluster (Postgres 17), reached through Kysely and `pg`, with a database of its own in the shared `poc` Docker container locally. Holidays is the first. Its cluster sits in the platform's private subnets but behind a security group of its own, so it shares the stage's NAT without being able to reach the platform's clusters.

- **The platform publishes its network.** On deployed stages it writes, under `/poc/<stage>/platform/network/…`, the VPC id, the two private subnet ids and the NAT instance's security group id. `platformNetwork()`, beside `platformLinks()` in `@poc/auth/platform-links`, reads them. The parameter names join the Shell–App contract additively ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). Under `sst dev` nothing is published or read: the database is local.
- **Its own security group.** The External App's cluster, migrator, server and background Lambdas share one security group it creates, which lets in Postgres from itself and from the NAT's group (so a person reaches its cluster by Session Manager, as for the platform's). It never joins the platform's `StageSecurityGroup`. The NAT already accepts traffic from the private subnets' CIDRs, so its route out needs nothing from the platform.
- **Its own infra, copied.** `infra/` isn't a package, so the External App declares its cluster, `<App>Database` link, migrator and the migrator's invocation on every deploy ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)) by copying the platform's `declareAppDatabase` and `withRdsCertificates`, as its `infra/auth.ts` copies the platform's Auth0 client. The platform's are the reference. It vendors `@poc/db`, which isn't contract and may drift.
- **The review rule widens.** [0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)'s check becomes: it calls `platformLinks()` and grants nothing else on those tables, and it joins the network only through `platformNetwork()`, with its own security group.

**Background work.** Holidays' Sync runs as one Lambda invoked asynchronously (retries off) from the page's action, inside the same subnets and group. It writes one transaction per Country and records its progress in a `syncs` row; a partial unique index lets only one run at a time, and a run left running past Lambda's 15-minute limit is marked failed when the next is attempted. A Sync repeats safely, so a failed one is simply run again. The HolidayAPI key is an `sst.Secret` of Holidays' own app, linked only to that Lambda.

## Considered Options

- **Its own `/24`s in the default VPC and its own NAT**: fully independent of the platform's network, but every External App needs CIDRs allocated by hand per stage (the account denies `ec2:CreateVpc`, see 0011) and a NAT of its own on every stage.
- **Joining the platform's `StageSecurityGroup`**: nothing to declare, but the External App's servers could reach every platform cluster's port.
- **Aurora DSQL**: no VPC and IAM auth, but at most 3,000 rows a transaction, DDL apart from DML, optimistic concurrency and no Docker twin: the dev/prod split 0011 rejected.
- **DynamoDB**: no VPC, but none of `@poc/db`, History, or the search and paging the Apps share would apply.
- **SQS fan-out, Step Functions or `sst.aws.Workflow` for Sync**: per-Country retries and checkpoints, at the cost of detecting completion, a beta component, or an `sst` upgrade. A whole-world year is minutes of calls, well inside one Lambda; moving later is a change inside Holidays alone.

## Consequences

- The platform's stage must be deployed before an External App's deployed stage can place its cluster, as it already must for its links.
- Removing the platform's stage would strand the External App's cluster in subnets that are gone: remove the External App's stage first.
- The NAT is shared: its single-AZ failure takes the External App's route out with the platform's.
