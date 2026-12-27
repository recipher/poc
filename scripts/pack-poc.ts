/**
 * Packs the `@poc/*` packages an External App vendors (`PACKAGES`, the one
 * list: Holidays' `npm run vendor` takes whatever this packs) into tarballs,
 * as one snapshot of one commit.
 *
 *   npm run pack:poc -- <out-dir> [--since <sha>]
 *
 * With `--since`, the commit an External App's last snapshot names, it also
 * writes `newly-shared.txt` beside the tarballs, for the App to print: what
 * the packages export now that they didn't then (`newly-shared.ts`), or why
 * it can't tell. There's no file when nothing is new.
 *
 * It refuses a dirty working tree, so the snapshot names exactly the commit
 * HEAD points at. Each package is versioned `0.1.0-<sha>` and pins its
 * `@poc/*` dependencies to that same version. The tarballs hold raw `.ts`
 * and `.tsx` source, chosen by each package's `files` list: there's no
 * build step. Each package is staged in a temporary directory, so the
 * working tree is left as it was and the workspace versions stay `0.0.0`.
 */
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { newlyShared } from "./newly-shared.ts";

/** The packages an External App vendors, by directory under `packages/`. */
const PACKAGES = [
  "frame",
  "chrome",
  "auth",
  "ui",
  "db",
  "history",
  "events",
  "fga",
  "stub",
  "nudge",
  "tools",
];

/** The dependency fields a `@poc/*` specifier can appear in. */
const DEPENDENCY_FIELDS = [
  "dependencies",
  "peerDependencies",
  "optionalDependencies",
  "devDependencies",
] as const;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function run(command: string, args: string[], cwd = ROOT): string {
  return execFileSync(command, args, { cwd, encoding: "utf8" }).trim();
}

function fail(message: string): never {
  console.error(`pack:poc: ${message}`);
  process.exit(1);
}

/**
 * What to tell an App whose last snapshot is of the commit `since`: what the
 * packages share now that they didn't then, or why that can't be told, which
 * is never a reason to refuse a pack. Undefined when nothing is new.
 */
async function newlySharedSince(since: string): Promise<string | undefined> {
  const before = await mkdtemp(join(tmpdir(), "pack-poc-since-"));
  try {
    const archive = join(before, "packages.tar");
    run("git", ["archive", "-o", archive, since, "packages"]);
    run("tar", ["-xf", archive, "-C", before]);
    const lines = await newlyShared(
      join(before, "packages"),
      join(ROOT, "packages"),
      PACKAGES,
    );
    if (lines.length === 0) return undefined;
    return [
      `Newly shared since ${since}. If the App has a copy of its own of any, use the shared one:`,
      ...lines.map((line) => `  ${line}`),
    ].join("\n");
  } catch (error) {
    return `Can't tell what's newly shared since ${since}: ${error instanceof Error ? error.message : error}`;
  } finally {
    await rm(before, { recursive: true, force: true });
  }
}

const {
  values: { since },
  positionals: [outArg],
} = parseArgs({
  options: { since: { type: "string" } },
  allowPositionals: true,
});
if (!outArg) fail("usage: npm run pack:poc -- <out-dir> [--since <sha>]");
// npm runs scripts from the root: resolve against where the user ran it.
const outDir = resolve(process.env.INIT_CWD ?? process.cwd(), outArg);

if (run("git", ["status", "--porcelain"]) !== "") {
  fail(
    "the working tree is dirty: commit or stash first, so the snapshot names one commit",
  );
}

const sha = run("git", ["rev-parse", "HEAD"]);
const version = `0.1.0-${sha}`;

await mkdir(outDir, { recursive: true });
const staging = await mkdtemp(join(tmpdir(), "pack-poc-"));

try {
  for (const name of PACKAGES) {
    const source = join(ROOT, "packages", name);
    const stage = join(staging, name);

    // npm's own view of what goes in the tarball, from the `files` list.
    const [listing] = JSON.parse(
      run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], source),
    ) as { files: { path: string }[] }[];
    for (const { path } of listing.files) {
      await mkdir(dirname(join(stage, path)), { recursive: true });
      await cp(join(source, path), join(stage, path));
    }

    const manifestPath = join(stage, "package.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.version = version;
    for (const field of DEPENDENCY_FIELDS) {
      const dependencies: Record<string, string> | undefined = manifest[field];
      for (const dependency of Object.keys(dependencies ?? {})) {
        if (dependency.startsWith("@poc/")) dependencies![dependency] = version;
      }
    }
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    const tarball = run(
      "npm",
      ["pack", "--ignore-scripts", "--pack-destination", outDir],
      stage,
    );
    console.log(join(outDir, tarball.split("\n").at(-1)!));
  }
  if (since) {
    const told = await newlySharedSince(since);
    if (told) await writeFile(join(outDir, "newly-shared.txt"), told);
  }
} finally {
  await rm(staging, { recursive: true, force: true });
}
