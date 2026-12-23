// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// The SST app declares resources as it loads, so this reads its source
// instead: Track's server reads the platform's Maintenance switch (ADR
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

describe("what writes or serves for Track", () => {
  const servers = declared("sst.config.ts", ["sst.aws.React"]);
  const jobs = declared("infra/database.ts", ["sst.aws.CronV2"]);
  const subscribers = declared("infra/subscriber.ts", ["sst.aws.Function"]);

  it("is found: the server, the subscriber and the outbox sweep", () => {
    expect([...servers.keys()]).toEqual(["Track"]);
    expect([...jobs.keys()]).toEqual(["TrackOutboxSweep"]);
    expect([...subscribers.keys()]).toEqual(["TrackSubscriber"]);
  });

  it.each([...servers, ...jobs, ...subscribers])(
    "%s can read the switch",
    (_, options) => {
      expect(options).toMatch(
        /permissions: (\[\s*\.\.\.)?maintenance\.permissions/,
      );
      expect(options).toContain("...maintenance.environment");
    },
  );
});
