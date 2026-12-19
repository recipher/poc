import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

// A deploy bundles an App's built server from the App's own directory, and
// that build holds the code of every `@poc/*` package the App uses with
// their imports left in. So what such a package imports is resolved from
// the App, not from the package: where npm gave the package a copy of its
// own (an older one being hoisted to the root for something else), the
// deployed server gets the root's, which tests and `sst dev` never run.
// With `jose` that failed the first deploy of the code that needed 6; with
// `cn` it ran 0.2.6 for 0.5.2 unnoticed.
//
// The root `package.json` depends on each such package itself, which makes
// the version the `@poc/*` package asks for the one hoisted: `knip.json`
// lists them, as nothing at the root imports them.

const root = fileURLToPath(new URL("..", import.meta.url));

interface Manifest {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
}

const manifestIn = (directory: string) =>
  JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as Manifest;

/** The platform's workspaces: each package's directory, by its name. */
const workspaces = new Map(
  readdirSync(join(root, "packages"))
    .map((name) => join(root, "packages", name))
    .filter((directory) => existsSync(join(directory, "package.json")))
    .map((directory) => [manifestIn(directory).name, directory]),
);

/** The version of `name` that code in `directory` is given, as Node finds it. */
function versionFrom(directory: string, name: string): string | undefined {
  for (let at = directory; ; at = dirname(at)) {
    const found = join(at, "node_modules", name);
    if (existsSync(join(found, "package.json")))
      return manifestIn(found).version;
    if (at === dirname(at)) return undefined;
  }
}

/** The workspaces `name` uses, itself included, however far down. */
function used(name: string, seen = new Set<string>()): Set<string> {
  if (seen.has(name)) return seen;
  seen.add(name);
  const { dependencies = {} } = manifestIn(workspaces.get(name)!);
  for (const dependency of Object.keys(dependencies)) {
    if (workspaces.has(dependency)) used(dependency, seen);
  }
  return seen;
}

it("gives a package's code the same copy of each dependency in every package that uses it", () => {
  const differing: string[] = [];
  for (const [user, userDirectory] of workspaces) {
    for (const name of used(user)) {
      const directory = workspaces.get(name)!;
      const { dependencies = {} } = manifestIn(directory);
      for (const dependency of Object.keys(dependencies)) {
        if (workspaces.has(dependency)) continue;
        const own = versionFrom(directory, dependency);
        const theirs = versionFrom(userDirectory, dependency);
        if (own !== theirs) {
          differing.push(
            `${dependency}: ${name} has ${own}, and ${user}, which uses it, ${theirs}`,
          );
        }
      }
    }
  }
  expect(differing).toEqual([]);
});
