import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { titleCase } from "./names";
import { type Writers, writers } from "./writers";

// infra/'s modules declare resources as they load, so this reads their
// source instead: every Bus subscriber and scheduled job declared there, or
// in an External App's own SST app (`external/<slug>/infra/`), must be in
// the map `npm run maintenance` pauses (ADR 0048).

interface Declared {
  subscribers: Map<string, { buffered: boolean }>;
  jobs: Set<string>;
  unnamed: string[];
}

/** Helpers that declare a writer under a name they're given. */
const helpers = new Set([
  "declareBusSubscriber",
  "declareSubscriber",
  "declareOutboxSweep",
]);

/** Whether a call's options set `property`. */
function sets(call: ts.CallExpression | ts.NewExpression, property: string) {
  const options = call.arguments?.[1];
  return (
    !!options &&
    ts.isObjectLiteralExpression(options) &&
    options.properties.some(
      (p) =>
        (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) &&
        ts.isIdentifier(p.name) &&
        p.name.text === property,
    )
  );
}

function stringArg(call: ts.CallExpression | ts.NewExpression) {
  const first = call.arguments?.[0];
  return first && ts.isStringLiteralLike(first) ? first.text : undefined;
}

/** Whether a call's options say `failedEvents: false`. */
function unbuffered(call: ts.CallExpression) {
  const options = call.arguments[1];
  return (
    !!options &&
    ts.isObjectLiteralExpression(options) &&
    options.properties.some(
      (p) =>
        ts.isPropertyAssignment(p) &&
        ts.isIdentifier(p.name) &&
        p.name.text === "failedEvents" &&
        p.initializer.kind === ts.SyntaxKind.FalseKeyword,
    )
  );
}

function insideHelper(node: ts.Node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isFunctionDeclaration(n) && n.name && helpers.has(n.name.text)) {
      return true;
    }
  }
  return false;
}

function scan(sources: Record<string, string>): Declared {
  const declared: Declared = {
    subscribers: new Map(),
    jobs: new Set(),
    unnamed: [],
  };

  for (const [file, text] of Object.entries(sources)) {
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const name = stringArg(node);
        if (
          ts.isIdentifier(callee) &&
          helpers.has(callee.text) &&
          !name &&
          !insideHelper(node)
        ) {
          // Its writer's name can't be read, so it can't be checked.
          declared.unnamed.push(`${file}: ${node.getText(source)}`);
        }
        if (ts.isIdentifier(callee) && name) {
          if (callee.text === "declareSubscriber") {
            declared.subscribers.set(`${titleCase(name)}Subscriber`, {
              buffered: !unbuffered(node),
            });
          } else if (callee.text === "declareBusSubscriber") {
            declared.subscribers.set(`${name}Subscriber`, {
              buffered: !unbuffered(node),
            });
          } else if (callee.text === "declareOutboxSweep") {
            declared.jobs.add(`${titleCase(name)}OutboxSweep`);
          }
        }
        if (
          ts.isPropertyAccessExpression(callee) &&
          callee.name.text === "subscribe"
        ) {
          // A bare subscription has no queue in front of it.
          if (name) declared.subscribers.set(name, { buffered: false });
          else if (!insideHelper(node)) {
            declared.unnamed.push(`${file}: ${node.getText(source)}`);
          }
        }
      }
      // A subscriber's own Lambda, fed by its queue: an External App's copy
      // of `declareBusSubscriber` (ADR 0043).
      if (
        ts.isNewExpression(node) &&
        node.expression.getText(source) === "sst.aws.Function"
      ) {
        const name = stringArg(node);
        if (name?.endsWith("Subscriber")) {
          declared.subscribers.set(name, { buffered: true });
        }
      }
      // A scheduled job: SST's Cron, an EventBridge Scheduler schedule, or
      // an EventBridge rule on a schedule.
      if (
        ts.isNewExpression(node) &&
        (/^(sst\.aws\.Cron(V2)?|aws\.scheduler\.Schedule)$/.test(
          node.expression.getText(source),
        ) ||
          (node.expression.getText(source) === "aws.cloudwatch.EventRule" &&
            sets(node, "scheduleExpression")))
      ) {
        const name = stringArg(node);
        if (name) declared.jobs.add(name);
        else if (!insideHelper(node)) {
          declared.unnamed.push(`${file}: ${node.getText(source)}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return declared;
}

/** The source of each module in `dir`, but its tests, by its path. */
function sources(dir: string): Record<string, string> {
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => [join(dir, f), readFileSync(join(dir, f), "utf8")]),
  );
}

const external = join(import.meta.dirname, "..", "external");

/** Each External App's slug: its directory under `external/`. */
const externalApps = readdirSync(external, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

/** infra/'s modules, and every External App's. */
function infraSources() {
  return Object.assign(
    sources(import.meta.dirname),
    ...externalApps.map((slug) => sources(join(external, slug, "infra"))),
  );
}

/**
 * infra/'s modules that declare a writer. Each declares its own App's,
 * named for it, but those listed in `rowOf`.
 */
const platformFiles = Object.entries(sources(import.meta.dirname))
  .filter(([file, text]) => {
    const declared = scan({ [file]: text });
    return declared.subscribers.size > 0 || declared.jobs.size > 0;
  })
  .map(([file]) => file);

/** The row of each of infra/'s modules not named for its App. */
const rowOf: Record<string, keyof typeof writers> = {
  // The Nudge forwarder is the Shell's (ADR 0048).
  "realtime.ts": "shell",
  // The Assistant is the Shell's (ADR 0040).
  "assistant.ts": "shell",
};

const mapped = Object.values(writers);
const mappedSubscribers = new Map<
  string,
  { readonly name: string; readonly buffered: boolean }
>(mapped.flatMap((w) => w.subscribers.map((s) => [s.name, s] as const)));
const mappedJobs = new Set<string>(mapped.flatMap((w) => [...w.jobs]));

describe("reading infra/'s writers", () => {
  it("finds each kind of scheduled job, but a rule that isn't on a schedule", () => {
    const declared = scan({
      "sample.ts": `
        new aws.scheduler.Schedule("ServiceDigest", {});
        new aws.cloudwatch.EventRule("ServiceNightly", {
          scheduleExpression: "rate(1 day)",
        });
        new aws.cloudwatch.EventRule("ServiceHeard", { eventPattern: "{}" });
      `,
    });

    expect([...declared.jobs].sort()).toEqual([
      "ServiceDigest",
      "ServiceNightly",
    ]);
    expect(declared.unnamed).toEqual([]);
  });

  it("can't read a writer whose name isn't a string literal, outside a helper", () => {
    const declared = scan({
      "sample.ts": `
        declareSubscriber(app, { bus });
        declareBusSubscriber(\`\${name}\`, { bus });
        declareOutboxSweep(slug, { bus });
        new aws.scheduler.Schedule(\`\${name}Digest\`, {});
        export function declareSubscriber(app) {
          return declareBusSubscriber(titleCase(app), {});
        }
      `,
    });

    expect(declared.unnamed).toHaveLength(4);
  });

  it("finds each way a subscriber or job is declared", () => {
    const declared = scan({
      "sample.ts": `
        declareSubscriber("worker", { bus });
        declareSubscriber("service", { bus, failedEvents: false });
        declareBusSubscriber("Access", { bus });
        declareOutboxSweep("worker", { bus });
        bus.subscribe("NudgeForwarder", {}, {});
        new sst.aws.CronV2("ServiceRetention", {});
        new sst.aws.Function("EntitiesSubscriber", {});
        new sst.aws.Function("EntitiesMigrator", {});
        export function declareOutboxSweep(app) {
          return new sst.aws.CronV2(\`\${app}OutboxSweep\`, {});
        }
        bus.subscribe(\`\${name}Stray\`, {}, {});
      `,
    });

    expect(Object.fromEntries(declared.subscribers)).toEqual({
      WorkerSubscriber: { buffered: true },
      ServiceSubscriber: { buffered: false },
      AccessSubscriber: { buffered: true },
      NudgeForwarder: { buffered: false },
      EntitiesSubscriber: { buffered: true },
    });
    expect([...declared.jobs].sort()).toEqual([
      "ServiceRetention",
      "WorkerOutboxSweep",
    ]);
    expect(declared.unnamed).toHaveLength(1);
  });
});

describe("the map of each App's writers", () => {
  const declared = scan(infraSources());

  it("names every writer infra/ declares", () => {
    expect(declared.unnamed).toEqual([]);
  });

  it("has every declared subscriber, buffered as declared", () => {
    for (const [name, { buffered }] of declared.subscribers) {
      expect(mappedSubscribers.get(name), name).toEqual({ name, buffered });
    }
  });

  it("has every declared scheduled job", () => {
    for (const name of declared.jobs) {
      expect(mappedJobs.has(name), name).toBe(true);
    }
  });

  it("has nothing that isn't declared", () => {
    expect([...mappedSubscribers.keys()].sort()).toEqual(
      [...declared.subscribers.keys()].sort(),
    );
    expect([...mappedJobs].sort()).toEqual([...declared.jobs].sort());
  });

  it.each(platformFiles.map((file) => [basename(file), file]))(
    "keeps infra/%s's writers in its App's row",
    (_, file) => {
      const own = scan({ [file]: readFileSync(file, "utf8") });
      const slug = rowOf[basename(file)] ?? basename(file, ".ts");
      const row: (typeof mapped)[number] | undefined =
        writers[slug as keyof typeof writers];

      expect(row, slug).toBeDefined();
      const names = new Set<string>([
        ...row!.subscribers.map(({ name }) => name),
        ...row!.jobs,
      ]);
      for (const name of [...own.subscribers.keys(), ...own.jobs]) {
        expect(names.has(name), `${name} in ${slug}'s row`).toBe(true);
      }
    },
  );

  it.each(externalApps)("keeps %s's writers in its own row", (slug) => {
    const own = scan(sources(join(external, slug, "infra")));
    const row: Writers | undefined = writers[slug as keyof typeof writers];

    expect(row, slug).toBeDefined();
    expect(row!.external, slug).toBe(true);
    expect(row!.subscribers.map(({ name }) => name).sort()).toEqual(
      [...own.subscribers.keys()].sort(),
    );
    expect([...row!.jobs].sort()).toEqual([...own.jobs].sort());
  });

  // By `packages/`, not `external/`, where an App has no directory between
  // being admitted and being built.
  it("marks only the External Apps' rows external", () => {
    const rows: Record<string, Writers> = writers;
    const packages = readdirSync(join(import.meta.dirname, "..", "packages"));

    for (const [slug, row] of Object.entries(rows)) {
      expect(row.external ?? false, slug).toBe(!packages.includes(slug));
    }
  });

  it("names each writer once", () => {
    const names = mapped.flatMap((w) => [
      ...w.subscribers.map((s) => s.name),
      ...w.jobs,
    ]);
    expect(new Set(names).size).toBe(names.length);
  });
});
