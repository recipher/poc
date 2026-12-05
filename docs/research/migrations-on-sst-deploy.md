# Running an App's Kysely migrations when SST deploys

Research for [#66](https://github.com/recipher/poc/issues/66), part of the map [#62](https://github.com/recipher/poc/issues/62). Researched 2026-12-05 against SST 4.17.2 (this repo's pin, read from `.sst/platform/src`), `@pulumi/aws` 7.20.0 (SST's bundled copy), `@pulumi/pulumi` 3.215.0, the `aws_lambda_invocation` resource in `hashicorp/terraform-provider-aws` (which `aws.lambda.Invocation` is bridged from) and Kysely's `main` branch.

## Answer

**Use a migrator `sst.aws.Function` in the App's VPC, invoked by an `aws.lambda.Invocation` on every deploy, and make the App's server depend on the invocation's result.** SST has no native migration feature; this pattern is SST's own published example ("Drizzle migrations in CI/CD"), with one gap fixed: the example does nothing to stop the App updating before (or alongside) the migration.

| Concern                  | `aws.lambda.Invocation` of a migrator Function                                                  | `sst shell` script around `sst deploy`                                                                                   | SST native                                                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Exists                   | Yes, Pulumi AWS resource                                                                        | Yes, CLI                                                                                                                 | No migration component. Console Autodeploy `workflow` can run commands, but that's the `sst shell` option run on SST's runner |
| Ordering against the App | Inside the deploy graph. Ordered before the App only if the App depends on it (see 2)           | Outside the graph: before `sst deploy` (old outputs, no DB on first deploy) or after (new code already live)             | n/a                                                                                                                           |
| Failure fails the deploy | Yes: a Lambda `FunctionError` fails the resource, `sst deploy` fails, dependants aren't updated | Yes: `sst shell` returns the child's non-zero exit as an error; but if run after deploy, the new code is already serving | Autodeploy: throwing in `workflow` fails the build                                                                            |
| Runs on every deploy     | Yes, with `triggers`/`input` set to `Date.now()`                                                | Yes, it's a script                                                                                                       | n/a                                                                                                                           |
| Reaches a DB in a VPC    | Yes: the Function gets `vpc`, the default SST security group admits the VPC CIDR                | Only through `sst tunnel` (bastion, `sudo sst tunnel install` per machine) or an Autodeploy runner placed in the VPC     | n/a                                                                                                                           |
| Who can deploy           | Anyone who can `sst deploy`                                                                     | Every deployer needs the tunnel set up; this repo deploys by hand (no CI workflows)                                      | Needs the SST Console                                                                                                         |

## 1. What SST provides natively

- No migration component or hook. SST's AWS components (`.sst/platform/src/components/aws/`) include `Postgres`, `Aurora`, `Vpc`, `Function`, `Task`, but nothing that runs migrations; a search of the platform source for "migrat" finds only unrelated deprecation notes.
- SST's guide for Drizzle on RDS runs migrations **by hand**: `sst shell drizzle-kit migrate` through a tunnel (`sudo npx sst tunnel install`, then `sst dev` or `sst tunnel` running). For deploys it links to the example below. ([SST: Drizzle with RDS](https://sst.dev/docs/start/aws/drizzle/))
- SST's example for migrations on deploy is a migrator `sst.aws.Function` (`link: [rds]`, `vpc`, `copyFiles` for the migrations folder) plus `new aws.lambda.Invocation("DatabaseMigratorInvocation", { input: Date.now().toString(), functionName: migrator.name })`, skipped when `$dev`. "We use the current time to make sure the function runs on every deploy." ([sst/sst examples/aws-drizzle-migrations/sst.config.ts](https://github.com/sst/sst/blob/dev/examples/aws-drizzle-migrations/sst.config.ts))
- SST itself uses the same resource internally: `SsrSite` prewarms its server with `new lambda.Invocation(..., { triggers: { version: Date.now().toString() } })` (`.sst/platform/src/components/aws/ssr-site.ts`, around line 1582).
- Console Autodeploy's `console.autodeploy.workflow` runs your own commands around `sst deploy`; "If you throw an error in the workflow, the deploy will fail". `console.autodeploy.runner.vpc` puts the build "in your VPC ... the build environment will have access to resources in the VPC". ([SST: Config reference](https://sst.dev/docs/reference/config/), [SST: Console](https://sst.dev/docs/console/)) That's a hosting place for the `sst shell` option, not a migration feature, and it ties deploys to the SST Console.

## 2. `aws.lambda.Invocation`

### Behaviour (from the provider source)

From `internal/service/lambda/invocation.go` in [terraform-provider-aws](https://github.com/hashicorp/terraform-provider-aws/blob/main/internal/service/lambda/invocation.go) and the `@pulumi/aws` 7.20.0 typings (`lambda/invocation.d.ts`):

- Invokes with `InvocationType: RequestResponse`, i.e. synchronously; the deploy waits for the function to finish (Lambda's maximum timeout is 900 seconds, per SST's `FunctionArgs.timeout` docs).
- **Failure**: `if output.FunctionError != nil { return ... "invoking Lambda Function (%s): %s", functionName, string(output.Payload) }`. A handler that throws (or times out) produces a `FunctionError`, so the resource fails with the error payload in the message. The ID is only set after success, so a failed invocation isn't recorded in state and is retried on the next deploy.
- **When it runs**: default `lifecycleScope` is `CREATE_ONLY`: "only invokes the function when the arguments call for a create or replace". `triggers` is `ForceNew`, and in `CREATE_ONLY` scope a changed `input` is forced new too (`customizeDiffInputChangeWithCreateOnlyScope`). So `Date.now()` in either `triggers` or `input` re-runs it on every deploy. Delete is a no-op in `CREATE_ONLY` scope.
- `result` is the function's response payload as a string, an output other resources can consume.

### Ordering against the App's deploy

- The Invocation naturally waits for the migrator Function (`functionName: migrator.name`), and the migrator waits for the RDS instance through `link: [rds]`, so on a stage's first deploy the database exists before migrations run.
- Nothing orders the **App** after the Invocation. In SST's example the API and the migration update in parallel.
- `dependsOn` on an SST component is weak here: Pulumi documents that `dependsOn` is **not inherited** by a component's children ([Pulumi: Resource options](https://www.pulumi.com/docs/iac/concepts/resources/options/), the inherited-options table), and `sst.aws.React` is a component whose server Lambda is a grandchild.
- A **data dependency** is unambiguous: feed `migration.result` into the App. `sst.aws.React`'s `environment` goes to both the build (`buildApp` in `components/base/base-ssr-site.ts` waits on `args.environment`) and the server function (`ssr-site.ts` around line 1506). So:

  ```ts
  const migration = new aws.lambda.Invocation("WorkerMigration", {
    functionName: migrator.name,
    input: JSON.stringify({}),
    triggers: { deploy: Date.now().toString() },
  });

  new sst.aws.React("Worker", {
    // ...
    vpc,
    link: [...authLinks("worker"), database],
    environment: { ...env, DATABASE_MIGRATION: migration.result },
  });
  ```

  Have the migrator return something stable, such as the name of the latest applied migration, so the value only changes when the schema does. If the migration fails, the Invocation fails, `environment` never resolves, and the App's build and server aren't touched: the old code keeps serving against the old (rolled-back, see 4) schema.

- Even so, "before the new code serves traffic" holds only for the deploy as a whole: during the window between migration and the App's update, the **old** code runs against the **new** schema. Migrations need to stay backwards-compatible with the code one deploy behind (expand, then contract), whatever mechanism is chosen.

### Reaching a database inside a VPC

- `sst.aws.Postgres` puts the instance in the VPC's private subnets and sets no `vpcSecurityGroupIds`, so it gets the VPC's default security group (`postgres.ts`, `createSubnetGroup` / `createInstance`).
- `sst.aws.Vpc` manages that default security group with ingress from the VPC's own CIDR only and all egress (`vpc.ts`, `createSecurityGroup`: "Restricts inbound traffic to only within the VPC").
- A `Function` given `vpc` runs in the private subnets with that security group (`function.ts`, `vpc` arg), so it reaches the instance. The migrator needs no internet: its links arrive through its environment.
- **Flag for the map**: an App's server must also be in the VPC to read its database (`sst.aws.React` takes `vpc`, passed to the server function). The `Vpc` component creates no NAT by default, and private subnets without NAT have no internet route, so the server would lose Auth0 (sign-in, the Management API) unless the VPC has `nat` (`"ec2"`, roughly $6/month for 2 AZs, or `"managed"`, roughly $65/month) ([`vpc.ts` docs](https://github.com/sst/sst/blob/dev/platform/src/components/aws/vpc.ts)). DynamoDB (the sign-out record) also needs a route. That's a decision for the AWS-shape ticket.

## 3. `sst shell` around `sst deploy`

- `sst shell` "Run[s] a command with all the resources linked to the environment"; `--target` limits it to one component's links ([SST: CLI](https://sst.dev/docs/reference/cli/)). It reads links from the **last completed deploy** (`p.GetCompleted` in [cmd/sst/shell.go](https://github.com/sst/sst/blob/dev/cmd/sst/shell.go)), and a non-zero exit from the command comes back as an error.
- Ordering: before `sst deploy`, the stage's previous outputs are used, and on a first deploy (or when the database is being created) there's nothing to connect to. After `sst deploy`, the new code is already live when migrations run, and a failure leaves new code on the old schema. Getting "migrate between DB and App" needs two deploys or a split config.
- VPC: the deploying machine isn't in the VPC. It needs `sst tunnel`, which "only works for apps with a VPC that has a bastion host" and needs `sudo sst tunnel install` once per machine ([SST: CLI](https://sst.dev/docs/reference/cli/)). This repo deploys by hand with `npm run deploy` (it has no `.github/workflows`), so every deployer would need it. The alternative is an Autodeploy runner in the VPC (section 1).
- Rerun on every deploy: yes, as long as everyone uses the wrapper script rather than `sst deploy`.

## 4. Kysely's side

From [Kysely: Migrations](https://kysely.dev/docs/migrations) and [`src/migration/migrator.ts`](https://github.com/kysely-org/kysely/blob/master/src/migration/migrator.ts):

- `migrateToLatest()` **returns** `{ error, results }` rather than throwing (the `catch` blocks in `migrator.ts` `return { error }`). The migrator handler must `throw error` itself, or the Lambda succeeds and the deploy carries on.
- It's idempotent: executed migrations are recorded in `kysely_migration`, so running on every deploy only applies what's pending. Out-of-order new migrations are an error unless `allowUnorderedMigrations`.
- "The migration methods use a lock on the database level and parallel calls are executed serially." On Postgres it's an advisory lock (`acquireMigrationLock` in `src/dialect/postgres/postgres-adapter.ts`).
- Postgres `supportsTransactionalDdl` is `true`, so unless `disableTransactions` is set the run happens inside a transaction (`migrator.ts`, around line 574): a failure rolls back that run.
- `FileMigrationProvider` reads a folder at runtime and "needs to be an absolute path"; inside a bundled Lambda that means `copyFiles` (as SST's example does). A custom `MigrationProvider` that imports the migrations statically ("You can easily implement your own MigrationProvider") lets esbuild bundle them instead. Either fits `@poc/db`'s migration runner.

## 5. Stages

- Personal stages and Isolation use Docker, never RDS (map #62). Guard the migrator and Invocation with `if (!$dev)`, as SST's example does, and run the same `@poc/db` runner locally from a script.
- Seeding non-production stages could ride on the same Invocation (an input flag), which bears on the map's open "Seeding deployed stages" question.

## Sources

- SST 4.17.2 platform source in `.sst/platform/src/components/aws/`: `postgres.ts`, `vpc.ts`, `function.ts`, `ssr-site.ts`; `components/base/base-ssr-site.ts`; `components/component.ts`.
- [sst/sst `examples/aws-drizzle-migrations/sst.config.ts`](https://github.com/sst/sst/blob/dev/examples/aws-drizzle-migrations/sst.config.ts), [`cmd/sst/shell.go`](https://github.com/sst/sst/blob/dev/cmd/sst/shell.go)
- [SST: CLI](https://sst.dev/docs/reference/cli/), [SST: Config](https://sst.dev/docs/reference/config/), [SST: Console](https://sst.dev/docs/console/), [SST: Drizzle with RDS](https://sst.dev/docs/start/aws/drizzle/)
- `@pulumi/aws` 7.20.0 `lambda/invocation.d.ts`; [terraform-provider-aws `internal/service/lambda/invocation.go`](https://github.com/hashicorp/terraform-provider-aws/blob/main/internal/service/lambda/invocation.go)
- [Pulumi: Resource options](https://www.pulumi.com/docs/iac/concepts/resources/options/), [Pulumi: dependsOn](https://www.pulumi.com/docs/iac/concepts/options/dependson/)
- [Kysely: Migrations](https://kysely.dev/docs/migrations), [kysely `src/migration/migrator.ts`](https://github.com/kysely-org/kysely/blob/master/src/migration/migrator.ts), [`src/dialect/postgres/postgres-adapter.ts`](https://github.com/kysely-org/kysely/blob/master/src/dialect/postgres/postgres-adapter.ts)
