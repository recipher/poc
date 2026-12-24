// The root's `npm run fga:reconcile -- --stage <stage> --worker-port <port>
// --account-port <port>`: puts a stage's FGA store back in line with
// Worker's and Account's databases (ADR 0034). See "Repairing drift" in
// docs/development/fga.md. Nothing schedules it.

import { accountTuples } from "@poc/account/tuples";
import { reconcile } from "@poc/fga/reconcile";
import { workerTuples } from "@poc/worker/tuples";
import { fileURLToPath } from "node:url";

try {
  await reconcile(
    process.argv.slice(2),
    [
      {
        app: "worker",
        source: workerTuples,
      },
      {
        app: "account",
        source: accountTuples,
      },
    ],
    { script: fileURLToPath(import.meta.url) },
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
