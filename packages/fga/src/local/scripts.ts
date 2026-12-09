// The `fga:*` scripts: `up`, `down [-v]` and `dev`.

import { dev } from "./dev.ts";
import { down, up } from "./docker.ts";

const usage = "Usage: up | down [-v] | dev";

const [command, ...args] = process.argv.slice(2);

try {
  if (command === "up" && args.length === 0) await up();
  else if (command === "down" && args.every((arg) => arg === "-v")) {
    await down(args);
  } else if (command === "dev" && args.length === 0) await dev();
  else throw new Error(usage);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
