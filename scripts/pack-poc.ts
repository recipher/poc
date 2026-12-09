/**
 * Packs `@poc/frame`, `@poc/chrome`, `@poc/auth`, `@poc/ui`, `@poc/db`,
 * `@poc/history`, `@poc/events`, `@poc/fga` (ADR 0036) and `@poc/stub` into
 * tarballs an External App can vendor, as one snapshot of one commit. `@poc/stub`, the e2e stand-in for Auth0, is
 * a dev dependency (ADR 0029).
 *
 *   npm run pack:poc -- <out-dir>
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

const [outArg] = process.argv.slice(2);
if (!outArg) fail("usage: npm run pack:poc -- <out-dir>");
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
} finally {
  await rm(staging, { recursive: true, force: true });
}
