import { readFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

/**
 * The Apps the live checks offer the model, in the order they're offered,
 * each by the directory, from the repository's root, where it commits its
 * tool list (`tools.json`) and its example results (`examples.json`). The
 * one place an App is added: a Tool added to an App is that App's own two
 * files, and nothing here.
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

/** What an App commits: its tool list as its listing endpoint gives it. */
const toolList = z.object({ tools: z.array(z.unknown()) });

/** What an App commits: each Tool's example results, by a name of their own. */
const examples = z.record(z.string(), z.record(z.string(), z.unknown()));

/** One App's committed Tools, as the checks serve them. */
interface CommittedApp {
  /** Its Tools as listed, unread: the reply loop reads them as it does an App's. */
  tools: unknown[];
  /** Each Tool's example results, by the Tool's name, then the example's. */
  examples: Record<string, Record<string, unknown>>;
}

/** Every App's committed Tools, by slug. */
export type Committed = Record<string, CommittedApp>;

/**
 * Reads what each of the Apps commits, by path under `root`, the
 * repository's: nothing of an App is imported.
 */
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
