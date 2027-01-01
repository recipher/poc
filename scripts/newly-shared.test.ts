import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, expect, it } from "vitest";

import { newlyShared } from "./newly-shared.ts";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "newly-shared-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function packages(name: string, files: Record<string, string>) {
  const directory = join(root, name);
  await mkdir(directory);
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    await writeFile(join(directory, path), content);
  }
  return directory;
}

const chrome = JSON.stringify({
  name: "@poc/chrome",
  exports: { "./components/*": "./src/components/*.tsx", "./*": "./src/*.ts" },
});
const events = JSON.stringify({
  name: "@poc/events",
  exports: { ".": "./src/index.ts", "./server": "./src/server/index.ts" },
});

it("names what each import path shares that it didn't before", async () => {
  const before = await packages("before", {
    "chrome/package.json": chrome,
    "chrome/src/apps.ts": "export const appSlugs = [];",
    "events/package.json": events,
    "events/src/index.ts": "export const source = 1;",
    "events/src/server/index.ts": 'export { drain } from "./drain.ts";',
  });
  const after = await packages("after", {
    "chrome/package.json": chrome,
    "chrome/src/apps.ts": "export const appSlugs = [];",
    "chrome/src/components/gate-refusal.tsx":
      "export function isGateRefusal() {}\nexport function GateRefusal() { return <p />; }",
    "events/package.json": events,
    "events/src/index.ts": "export const source = 2;",
    "events/src/server/index.ts":
      'export { drain } from "./drain.ts";\nexport { inBatches as publishInBatches } from "./publisher.ts";',
  });

  expect(await newlyShared(before, after, ["chrome", "events"])).toEqual([
    "@poc/chrome/components/gate-refusal: GateRefusal, isGateRefusal",
    "@poc/events/server: publishInBatches",
  ]);
});

it("leaves out types, tests and what a package keeps to itself", async () => {
  const before = await packages("before", {
    "chrome/package.json": chrome,
    "events/package.json": events,
  });
  const after = await packages("after", {
    "chrome/package.json": chrome,
    "chrome/src/apps.ts":
      "export interface App {}\nexport type Slug = string;\nconst own = 1;\nexport { type Other } from './other';\nexport type { More } from './more';",
    "chrome/src/apps.test.ts": "export const fixture = 1;",
    "events/package.json": events,
    "events/src/outbox.ts": "export const batchSize = 10;",
  });

  expect(await newlyShared(before, after, ["chrome", "events"])).toEqual([]);
});

it("counts all of a package that wasn't there before", async () => {
  const before = await packages("before", {});
  const after = await packages("after", {
    "events/package.json": events,
    "events/src/index.ts":
      "export const { a, b: [c] } = made();\nexport class Bus {}\nexport default function main() {}",
  });

  expect(await newlyShared(before, after, ["events"])).toEqual([
    "@poc/events: a, Bus, c, default",
  ]);
});

it("counts an entry point written in JavaScript", async () => {
  const ui = (exports: Record<string, string>) =>
    JSON.stringify({ name: "@poc/ui", exports });
  const before = await packages("before", { "ui/package.json": ui({}) });
  const after = await packages("after", {
    "ui/package.json": ui({ "./eslint": "./src/eslint/index.js" }),
    "ui/src/eslint/index.js": "export const poc = { rules: {} };",
  });

  expect(await newlyShared(before, after, ["ui"])).toEqual([
    "@poc/ui/eslint: poc",
  ]);
});
