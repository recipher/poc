import { globSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect, test } from "@playwright/test";
import { undocumented } from "./doc-comments.ts";
import { examples } from "./examples.ts";
import { exceptions, plainShadcn } from "./exceptions.ts";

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
      file,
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

/** The parts that are to have a doc comment, unless they're plain shadcn. */
const documented = parts.filter(({ entry }) =>
  ["./components/*", "./patterns/*", "./hooks/*"].includes(entry),
);
const undocumentedIn = (file: string) =>
  undocumented(file, readFileSync(join(ui, file), "utf8"));

test("every part of our own has a doc comment", () => {
  const missing = documented
    .filter(({ part }) => !plainShadcn.has(part))
    .flatMap(({ file, part }) =>
      undocumentedIn(file).map((name) => `${name} in ${part}`),
    );
  expect(
    missing,
    "Say above each how to use it and when to pick another. Only shadcn’s own, used as it comes, goes in plainShadcn in tests/exceptions.ts",
  ).toEqual([]);
});

test("every plain shadcn part is there, with no doc comment", () => {
  const needless = [...plainShadcn].filter(
    (name) =>
      !documented.some(
        ({ file, part }) => part === name && undocumentedIn(file).length > 0,
      ),
  );
  expect(needless, "Delete each from plainShadcn").toEqual([]);
});

test("the guide lists every pattern, and only those", () => {
  const guide = readFileSync(join(ui, "../../docs/design-system.md"), "utf8");
  const section = guide.split(/^## /m).find((text) => /^Patterns\n/.test(text));
  const listed = [...(section ?? "").matchAll(/^- \*\*`([^`]+)`\*\*/gm)].map(
    ([, name]) => `patterns/${name}`,
  );
  const patterns = parts
    .filter(({ entry }) => entry === "./patterns/*")
    .map(({ part }) => part);
  expect(
    listed.toSorted(),
    "Give each pattern one line under “Patterns” in docs/design-system.md: - **`<file name>`**: what it’s for",
  ).toEqual(patterns.toSorted());
});
