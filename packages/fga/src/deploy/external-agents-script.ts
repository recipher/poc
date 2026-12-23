// The root's `npm run fga:external-agents`.

import { externalAgents } from "./external-agents.ts";

try {
  await externalAgents(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
