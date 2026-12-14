// Plain Node loads some of the platform's TypeScript itself, with no bundler:
// the `node <file>.ts` scripts in package.json, the e2e stub, and the Apps'
// Event subscribers it forks. Node only strips types, so it can't resolve a
// relative import without its extension, an export imported without `type`
// that is only a type, or an enum, where Vitest and Vite can: on main,
// `@poc/ui`'s `../regions/regions` crashed Worker's and Account's subscribers
// in e2e, dropping every Event to them, and every unit test passed.
//
// So this asks Node itself to load each entry's whole static module graph.
// It links the graph without running any of it: a first import that throws
// is evaluated before the entry, so nothing connects, reads a link or
// starts a server, and no database or network is needed.

import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

import { handlerUrl, receivers } from "../packages/e2e/stub/handlers.ts";

const root = resolve(import.meta.dirname, "..");
const e2e = join(root, "packages/e2e");

/** `node <file>.ts` and `["node", ["<file>.ts"]]`, as scripts start Node. */
const nodeRun = /\bnode\b["',\s[]+([\w./-]+\.ts)\b/g;

function nodeRuns(text: string, dir: string): string[] {
  return [...text.matchAll(nodeRun)].map((match) => join(dir, match[1]));
}

/** Every `.ts` file a package.json script, or e2e's setup, runs with Node. */
function entries(): string[] {
  const dirs = [
    root,
    ...readdirSync(join(root, "packages")).map((name) =>
      join(root, "packages", name),
    ),
  ];
  const found = dirs.flatMap((dir) => {
    let manifest: { scripts?: Record<string, string> };
    try {
      manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    } catch {
      return [];
    }
    return Object.values(manifest.scripts ?? {}).flatMap((script) =>
      nodeRuns(script, dir),
    );
  });
  // e2e's run starts the stub's certificate, Novu's and FGA's setup, and
  // Playwright the stub, which forks `subscriber.ts` with each App's handler.
  for (const file of ["scripts/run.ts", "playwright.config.ts"]) {
    found.push(...nodeRuns(readFileSync(join(e2e, file), "utf8"), e2e));
  }
  found.push(join(e2e, "stub/subscriber.ts"));
  found.push(...receivers.map((app) => fileURLToPath(handlerUrl(app))));
  return [...new Set(found)].sort();
}

/** Throws on evaluation, which comes only once the whole graph has linked. */
const linked = "poc.linked";
const stop = `data:text/javascript,throw Symbol.for(${JSON.stringify(linked)})`;

/**
 * Loads `file`'s module graph in plain Node, as `node <file>` does, with no
 * flags, as the stub runs and forks: resolves with Node's error, if any.
 */
async function load(file: string): Promise<string | undefined> {
  const graph = `data:text/javascript,import ${JSON.stringify(stop)}; import ${JSON.stringify(pathToFileURL(file).href)};`;
  const code = `import(${JSON.stringify(graph)}).catch((error) => {
    if (error === Symbol.for(${JSON.stringify(linked)})) process.exit(0);
    console.error(String(error?.stack ?? error));
    process.exit(1);
  });`;
  // Without Vitest's NODE_OPTIONS, so Node loads it as `npm run` would.
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  try {
    await promisify(execFile)(process.execPath, ["--eval", code], {
      cwd: root,
      env,
    });
    return undefined;
  } catch (error) {
    const { stderr } = error as { stderr?: string };
    return stderr?.trim() || String(error);
  }
}

describe("what plain Node runs", () => {
  const files = entries();

  it("finds the entries", () => {
    // The scripts, the e2e stub and its seven subscribers, at least.
    expect(files.length).toBeGreaterThan(20);
  });

  it.concurrent.each(files.map((file) => [relative(root, file), file]))(
    "Node loads %s",
    async (_, file) => {
      const failure = await load(file);
      expect(
        failure,
        `Plain Node can't load ${relative(root, file)}. Give relative imports their .ts extension, import types with \`import type\`, and use only erasable syntax:\n${failure}`,
      ).toBeUndefined();
    },
  );
});
