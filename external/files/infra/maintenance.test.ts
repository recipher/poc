// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// The SST app declares resources as it loads, so this reads its source
// instead: Files' server reads the platform's Maintenance switch (ADR
// 0048), so it and its subscriber spread `platformMaintenance()`'s
// environment and grants, as the platform's `infra/maintenance.test.ts`
// holds its own to `maintenanceServer`.

const root = join(import.meta.dirname, "..");

/** Each `new <kind>(name, options)` in `file`, by name, with its options' source. */
function declared(file: string, kinds: string[]) {
  const text = readFileSync(join(root, file), "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const found = new Map<string, string>();
  const visit = (node: ts.Node) => {
    if (
      ts.isNewExpression(node) &&
      kinds.includes(node.expression.getText(source))
    ) {
      const [name, options] = node.arguments ?? [];
      if (name && ts.isStringLiteralLike(name) && options) {
        found.set(name.text, options.getText(source));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("what writes or serves for Files", () => {
  const servers = declared("sst.config.ts", ["sst.aws.React"]);
  const jobs = new Map([
    ...declared("infra/database.ts", ["sst.aws.CronV2"]),
    ...declared("infra/hourly-job.ts", ["sst.aws.CronV2"]),
  ]);
  const subscribers = new Map([
    ...declared("infra/subscriber.ts", ["sst.aws.Function"]),
    ...declared("infra/scan-results.ts", ["sst.aws.Function"]),
  ]);

  it("is found: the server, both subscribers, the outbox sweep and the hourly job", () => {
    expect([...servers.keys()]).toEqual(["Files"]);
    expect([...jobs.keys()]).toEqual(["FilesOutboxSweep", "FilesHourlyJob"]);
    expect([...subscribers.keys()]).toEqual([
      "FilesSubscriber",
      "FilesScanResultsSubscriber",
    ]);
  });

  it.each([...servers, ...jobs, ...subscribers])(
    "%s can read the switch",
    (_, options) => {
      // Alone, or first among others, which may wait on another resource.
      expect(options).toMatch(
        /permissions: ([^[\]]*\[\s*\.\.\.)?maintenance\.permissions/,
      );
      expect(options).toContain("...maintenance.environment");
    },
  );
});
