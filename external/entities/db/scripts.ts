// Runs Entities' `db:*` scripts: `node db/scripts.ts <command>`.
import { runScript } from "@poc/db/local";

import { entities } from "./local.ts";

try {
  await runScript(entities, process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
