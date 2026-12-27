// What the `@poc/*` packages share now that they didn't in an earlier
// snapshot: `pack:poc --since` lists it for an External App re-vendoring, so
// the App can drop its own copy of something that has since become shared.
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, sep } from "node:path";

import ts from "typescript";

/** A test's file, or a fixture's: never part of a snapshot. */
const testFile = /\.(test|fixture)\.tsx?$/;

/**
 * A line for each import path of `names` (directories under a `packages/`)
 * that exports something in `after` it didn't in `before`, as
 * `@poc/events/server: publishInBatches`. Only what runs counts, not types,
 * and a package missing from `before` counts whole. Both are `packages/`
 * directories.
 */
export async function newlyShared(
  before: string,
  after: string,
  names: readonly string[],
): Promise<string[]> {
  const lines: string[] = [];
  for (const name of names) {
    const old = await exportsByPath(join(before, name));
    for (const [path, shared] of await exportsByPath(join(after, name))) {
      const added = [...shared].filter((it) => !old.get(path)?.has(it));
      if (added.length === 0) continue;
      added.sort((a, b) => a.localeCompare(b, "en"));
      lines.push(`${path}: ${added.join(", ")}`);
    }
  }
  return lines.sort((a, b) => a.localeCompare(b, "en"));
}

/** What the package in `directory` exports, by the path it's imported by. */
async function exportsByPath(
  directory: string,
): Promise<Map<string, Set<string>>> {
  const shared = new Map<string, Set<string>>();
  const manifestPath = join(directory, "package.json");
  if (!existsSync(manifestPath)) return shared;
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    name: string;
    exports?: Record<string, string>;
  };
  const files = (await readdir(directory, { recursive: true }))
    .map((file) => `./${file.split(sep).join("/")}`)
    .filter((file) => /^\.\/src\/.*\.tsx?$/.test(file) && !testFile.test(file));
  for (const [key, target] of Object.entries(manifest.exports ?? {})) {
    const [start, end] = target.split("*");
    for (const file of files) {
      let path = key;
      if (end === undefined) {
        if (file !== target) continue;
      } else {
        if (!file.startsWith(start) || !file.endsWith(end)) continue;
        path = key.replace("*", file.slice(start.length, -end.length));
      }
      const names = exportsOf(
        file,
        await readFile(join(directory, file), "utf8"),
      );
      if (names.size > 0) shared.set(manifest.name + path.slice(1), names);
    }
  }
  return shared;
}

/** The names `source` exports that are there when it runs, so no types. */
function exportsOf(file: string, source: string): Set<string> {
  const names = new Set<string>();
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const bind = (name: ts.BindingName) => {
    if (ts.isIdentifier(name)) names.add(name.text);
    else {
      for (const element of name.elements) {
        if (ts.isBindingElement(element)) bind(element.name);
      }
    }
  };
  for (const statement of parsed.statements) {
    if (ts.isExportDeclaration(statement)) {
      const { exportClause, isTypeOnly } = statement;
      if (isTypeOnly) continue;
      if (!exportClause) {
        // Not followed: no package has one, and its line still shows.
        names.add(`* from ${statement.moduleSpecifier?.getText(parsed)}`);
        continue;
      }
      if (ts.isNamespaceExport(exportClause)) names.add(exportClause.name.text);
      else {
        for (const { name, isTypeOnly } of exportClause.elements) {
          if (!isTypeOnly) names.add(name.text);
        }
      }
    } else if (ts.isExportAssignment(statement)) {
      names.add("default");
    } else if (ts.canHaveModifiers(statement)) {
      const modifiers = ts.getModifiers(statement)?.map(({ kind }) => kind);
      if (!modifiers?.includes(ts.SyntaxKind.ExportKeyword)) continue;
      if (modifiers.includes(ts.SyntaxKind.DefaultKeyword)) {
        names.add("default");
      } else if (ts.isVariableStatement(statement)) {
        for (const { name } of statement.declarationList.declarations) {
          bind(name);
        }
      } else if (
        (ts.isFunctionDeclaration(statement) ||
          ts.isClassDeclaration(statement) ||
          ts.isEnumDeclaration(statement)) &&
        statement.name
      ) {
        names.add(statement.name.text);
      }
    }
  }
  return names;
}
