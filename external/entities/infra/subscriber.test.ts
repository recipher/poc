// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// The SST app declares resources as it loads, so this reads its source, as
// `maintenance.test.ts` does: Entities' rule hears Account's Events,
// Holidays' snapshots (ADR 0055), Worker's Events (ADR 0064) and Settings'
// `Email changed` (ADR 0109), and a first Sync or `npm run announce` in
// Holidays sends a burst of snapshots, so the mapping caps how many
// `EntitiesSubscriber`s run at once.

const file = "infra/subscriber.ts";
const source = ts.createSourceFile(
  file,
  readFileSync(join(import.meta.dirname, "..", file), "utf8"),
  ts.ScriptTarget.Latest,
);

/** The options object of each call or `new` whose callee reads `callee`. */
function optionsOf(callee: string, argument: number) {
  const found: ts.ObjectLiteralExpression[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      node.expression.getText(source) === callee
    ) {
      const options = node.arguments?.[argument];
      if (options && ts.isObjectLiteralExpression(options)) {
        found.push(options);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The source of `object`'s property `name`, if it has one. */
function property(object: ts.ObjectLiteralExpression, name: string) {
  const found = object.properties.find(
    (each) => each.name?.getText(source) === name,
  );
  return found && ts.isPropertyAssignment(found)
    ? found.initializer
    : undefined;
}

describe("EntitiesSubscriber's rule and mapping", () => {
  it("hears Account's Events, Holidays' snapshots, Worker's Events and Settings' Email changes", () => {
    const [rule] = optionsOf("sst.aws.Bus.subscribeQueue", 3);
    const pattern = rule && property(rule, "pattern");

    expect(pattern?.getText(source).replace(/\s+/g, " ")).toBe(
      "{ source: [accountSource, holidaysSource, workerSource, settingsSource], }",
    );
  });

  it("caps how many run at once, for a burst of snapshots", () => {
    const [mapping] = optionsOf("aws.lambda.EventSourceMapping", 1);
    const scaling = mapping && property(mapping, "scalingConfig");

    expect(scaling?.getText(source).replace(/\s+/g, " ")).toBe(
      "{ maximumConcurrency }",
    );
  });
});
