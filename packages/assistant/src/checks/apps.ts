import { readFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

/**
 * Offered to the model in this order; each directory holds `tools.json` and
 * `examples.json`.
 */
const committedApps: Record<string, string> = {
  worker: "packages/worker/app/tools",
  time: "external/time/app/tools",
  account: "packages/account/app/tools",
  files: "external/files/app/tools",
  holidays: "external/holidays/app/tools",
  entities: "external/entities/app/tools",
  track: "external/track/app/tools",
};

const toolList = z.object({ tools: z.array(z.unknown()) });

const examples = z.record(z.string(), z.record(z.string(), z.unknown()));

interface CommittedApp {
  tools: unknown[];
  examples: Record<string, Record<string, unknown>>;
}

export type Committed = Record<string, CommittedApp>;

export function readCommitted(root: string): Committed {
  const json = (path: string): unknown =>
    JSON.parse(readFileSync(join(root, path), "utf8"));
  return Object.fromEntries(
    Object.entries(committedApps).map(([app, directory]) => [
      app,
      {
        tools: toolList.parse(json(join(directory, "tools.json"))).tools,
        examples: examples.parse(json(join(directory, "examples.json"))),
      },
    ]),
  );
}
