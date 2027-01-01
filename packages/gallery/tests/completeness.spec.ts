import { globSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect, test } from "@playwright/test";
import { examples } from "./examples.ts";
import { exceptions } from "./exceptions.ts";

const ui = join(import.meta.dirname, "../../ui");
const manifest = JSON.parse(readFileSync(join(ui, "package.json"), "utf8")) as {
  exports: Record<string, string>;
};

/** Every file `@poc/ui` exports, as `<folder>/<name>`, by its `exports` entry. */
const parts = Object.entries(manifest.exports).flatMap(([entry, target]) =>
  globSync(target, { cwd: ui })
    .filter((file) => !/\.test\.tsx?$/.test(file))
    .map((file) => ({
      entry,
      part: file.replace(/^src\//, "").replace(/\.\w+$/, ""),
    })),
);

const drawn = new Set(examples.map((id) => id.slice(0, id.lastIndexOf("/"))));
const hasExample = (part: string) => drawn.has(basename(part));

test("every part of ui has an example, or a reason for none", () => {
  const missing = parts
    .filter(({ entry, part }) => !exceptions[entry] && !exceptions[part])
    .filter(({ part }) => !hasExample(part))
    .map(({ part }) => part);
  expect(
    missing,
    "Add examples/<name>.tsx for each, or its reason to tests/exceptions.ts",
  ).toEqual([]);
});

test("every exception is for a part that’s there, with no example", () => {
  const needless = Object.keys(exceptions).filter(
    (key) =>
      !parts.some(({ entry, part }) => entry === key || part === key) ||
      hasExample(key),
  );
  expect(needless, "Delete each from tests/exceptions.ts").toEqual([]);
});
