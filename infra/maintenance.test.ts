import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// infra/'s modules declare resources as they load, so this reads their
// source instead: every package's server must be able to read the
// Maintenance switch (ADR 0048), so each spreads `maintenanceServer`'s
// environment and grants.

const servers = new Set(["React", "Nextjs"]);

/** Each server declared in infra/, by name, with its options' source. */
function declaredServers() {
  const found = new Map<string, string>();
  const dir = import.meta.dirname;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const text = readFileSync(join(dir, file), "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
    const visit = (node: ts.Node) => {
      if (
        ts.isNewExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        servers.has(node.expression.name.text) &&
        node.expression.expression.getText(source) === "sst.aws"
      ) {
        const [name, options] = node.arguments ?? [];
        if (name && ts.isStringLiteralLike(name) && options) {
          found.set(name.text, options.getText(source));
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

describe("every package's server", () => {
  const declared = declaredServers();

  it("is found", () => {
    expect([...declared.keys()].sort()).toEqual([
      "Access",
      "Account",
      "Home",
      "Inbox",
      "Service",
      "Settings",
      "Shell",
      "Worker",
    ]);
  });

  it.each([...declared])("%s can read the switch", (_, options) => {
    expect(options).toContain("permissions: maintenanceServer.permissions");
    expect(options).toMatch(
      /\.\.\.maintenanceServer\.environment|withMaintenance\(fn\.environment\)/,
    );
  });
});

describe("the MCP gateway", () => {
  it("can read the switch", () => {
    const text = readFileSync(join(import.meta.dirname, "gateway.ts"), "utf8");
    const server = text.slice(text.indexOf('new sst.aws.Function("Gateway'));
    expect(server).toContain("...maintenanceServer.permissions");
    expect(server).toContain("...maintenanceServer.environment");
  });
});

/**
 * Each scheduled job (`new sst.aws.CronV2`) and unbuffered subscriber (a
 * bare `.subscribe`) declared in infra/, by its name's source, with its
 * options' source. They skip, or drop, under Maintenance by reading the
 * switch for themselves.
 */
function declaredJobsAndUnbufferedSubscribers() {
  const found = new Map<string, string>();
  const dir = import.meta.dirname;
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const text = readFileSync(join(dir, file), "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
    const visit = (node: ts.Node) => {
      const isJob =
        ts.isNewExpression(node) &&
        node.expression.getText(source) === "sst.aws.CronV2";
      const isSubscription =
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "subscribe";
      if (isJob || isSubscription) {
        const [name, ...options] = node.arguments ?? [];
        if (name) {
          found.set(
            name.getText(source),
            options.map((o) => o.getText(source)).join(", "),
          );
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

describe("every scheduled job and unbuffered subscriber", () => {
  const declared = declaredJobsAndUnbufferedSubscribers();

  it("is found", () => {
    expect([...declared.keys()].sort()).toEqual([
      '"AssistantExpiry"',
      '"NudgeForwarder"',
      '"ServiceRetention"',
      "`${name}OutboxSweep`",
      "`${name}Subscriber`",
    ]);
  });

  it.each([...declared])("%s can read the switch", (_, options) => {
    expect(options).toContain("permissions: maintenanceServer.permissions");
    expect(options).toMatch(
      /\.\.\.maintenanceServer\.environment|withMaintenance\(fn\.environment\)/,
    );
  });
});

describe("every buffered subscriber", () => {
  // `declareBusSubscriber` makes each one's Lambda, which hands its batch
  // back while its App is under Maintenance, so it reads the switch too.
  const text = readFileSync(join(import.meta.dirname, "subscriber.ts"), "utf8");
  const source = ts.createSourceFile(
    "subscriber.ts",
    text,
    ts.ScriptTarget.Latest,
  );
  const functions: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isNewExpression(node) &&
      node.expression.getText(source) === "sst.aws.Function"
    ) {
      functions.push(node.arguments?.[1]?.getText(source) ?? "");
    }
    ts.forEachChild(node, visit);
  };
  visit(source);

  it("can read the switch", () => {
    expect(functions).toHaveLength(1);
    expect(functions[0]).toContain("...maintenanceServer.permissions");
    expect(functions[0]).toContain("withMaintenance(");
    expect(functions[0]).toContain("POC_EVENTS_QUEUE_URL: events.url");
    // To hand a batch back by putting a copy on its own queue.
    expect(functions[0]).toContain(`"sqs:SendMessage"`);
  });

  // Both kinds of subscriber take their environment through it.
  it("adds the switch to a subscriber's environment", () => {
    const helper = text.slice(text.indexOf("function withMaintenance("));
    expect(helper.slice(0, helper.indexOf("\n}\n"))).toContain(
      "...maintenanceServer.environment",
    );
  });
});
