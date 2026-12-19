import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

/** The version of `jose` that code in `directory` is given. */
function joseFrom(directory: string): string {
  const entry = createRequire(`${directory}/index.js`).resolve("jose");
  const root = entry.slice(0, entry.lastIndexOf("/node_modules/jose/"));
  const manifest = JSON.parse(
    readFileSync(`${root}/node_modules/jose/package.json`, "utf8"),
  ) as { version: string };
  return manifest.version;
}

const here = fileURLToPath(new URL(".", import.meta.url));

// An App's built server imports `jose` for this package's credential code,
// and the deploy bundles it from the App's own directory, not from here.
// Where the two resolve to different copies (an older one hoisted to the
// root for `sst`), the deploy fails, or worse, runs the older one. The
// root `package.json` depends on `jose` for this alone: it makes this
// package's version the one hoisted to the root.
it("is given the same jose in an App's build as in this package", () => {
  const apps = fileURLToPath(new URL("../../..", import.meta.url));
  for (const app of ["worker", "account", "shell"]) {
    expect(joseFrom(`${apps}${app}/build/server`), app).toBe(joseFrom(here));
  }
});
