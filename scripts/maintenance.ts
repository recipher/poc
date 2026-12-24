// The root's `npm run maintenance -- on <app>|suite --stage <stage>
// [--until <time>] [--message <text>]`, `off <app>|suite --stage <stage>`,
// `announce <app>|suite --stage <stage> --at <time> [--until <time>]
// [--message <text>]`, `unannounce <app>|suite --stage <stage>` and
// `status --stage <stage>`: shuts an App, or the whole suite, to every User
// and opens it again, without a deploy (ADR 0048), and announces Planned
// Maintenance ahead of it (ADR 0054). See "Maintenance on a stage" in
// docs/development/maintenance.md. Runs with the operator's own AWS credentials.

import { LambdaClient } from "@aws-sdk/client-lambda";
import { SSMClient } from "@aws-sdk/client-ssm";

import { maintenance } from "./maintenance/maintenance.ts";

try {
  await maintenance(process.argv.slice(2), {
    ssm: new SSMClient({ region: "eu-west-2" }),
    lambda: new LambdaClient({ region: "eu-west-2" }),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
