// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// The SST app declares resources as it loads, so this reads its source
// instead: Holidays' server reads the platform's Maintenance switch (ADR
// 0048), so it spreads `platformMaintenance()`'s environment and grants, as
// the platform's `infra/maintenance.test.ts` holds its own to
// `maintenanceServer`. Sync's Lambda doesn't: a Sync already running
// finishes, and the maintenance page stops new ones.

const file = join(import.meta.dirname, "..", "sst.config.ts");

/** Each `new sst.aws.React(name, options)`, by name, with its options' source. */
function servers() {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const found = new Map<string, string>();
  const visit = (node: ts.Node) => {
    if (
      ts.isNewExpression(node) &&
      node.expression.getText(source) === "sst.aws.React"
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

describe("Holidays' server", () => {
  const declared = servers();

  it("is found", () => {
    expect([...declared.keys()]).toEqual(["Holidays"]);
  });

  it("can read the switch", () => {
    const options = declared.get("Holidays");
    expect(options).toContain("permissions: maintenance.permissions");
    expect(options).toContain("...maintenance.environment");
  });
});
