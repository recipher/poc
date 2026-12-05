// Runs Home's `db:*` scripts: `node db/scripts.ts <command>`.
import { runScript } from "@poc/db/local";

import { home } from "./local.ts";

try {
  await runScript(home, process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
