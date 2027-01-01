/**
 * Re-vendors every `@poc/*` package the platform's `pack:poc` packs (its
 * `PACKAGES` list is the one to change), as one snapshot of one platform
 * commit. `@poc/stub`, the e2e's stand-in for Auth0, is a dev dependency
 * (ADR 0029).
 *
 *   npm run vendor
 *   npm run vendor -- --test
 *   POC_PLATFORM=/path/to/poc npm run vendor
 *
 * It runs the platform's `pack:poc` (in `POC_PLATFORM`, by default `../..`)
 * into a temporary directory, so a refused pack leaves `vendor/` as it was.
 * Then it replaces the tarballs in `vendor/`, points the `file:vendor/…`
 * specifiers at the new ones, runs `npm install`, and runs Holidays' typecheck and
 * lint. CI runs the rest of the checks; `--test` runs them here too.
 * Last, it lists what the packages share that the old snapshot didn't: check
 * whether Holidays has a copy of its own to drop.
 * Commit `vendor/`, `package.json` and the lockfile together.
 *
 * `--packed <dir>` takes what `pack:poc` has already packed there, as the
 * platform's `npm run vendor:external` does to pack once for several Apps.
 */
import { execFileSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** A packed tarball's name: `poc-<name>-0.1.0-<sha>.tgz`. */
const TARBALL = /^poc-([a-z-]+)-0\.1\.0-([0-9a-f]+)\.tgz$/;

/** The vendored packages only the e2e needs, so dev dependencies. */
const DEV_PACKAGES = ["stub"];

const {
  values: { test, packed: prepacked },
} = parseArgs({
  options: { test: { type: "boolean" }, packed: { type: "string" } },
});

const CHECKS = ["typecheck", "lint", ...(test ? ["test", "format:check"] : [])];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR = join(ROOT, "vendor");
const platform = resolve(ROOT, process.env.POC_PLATFORM ?? "../..");

function run(command: string, args: string[], cwd: string) {
  execFileSync(command, args, { cwd, stdio: "inherit" });
}

function fail(message: string): never {
  console.error(`vendor: ${message}`);
  process.exit(1);
}

/** The commit the snapshot being replaced names, if there is one. */
const since = (await readdir(VENDOR).catch(() => []))
  .map((file) => TARBALL.exec(file)?.[2])
  .find(Boolean);

/** What `pack:poc` says is newly shared since then, or why it can't tell. */
let shared: string;

const packed = prepacked
  ? resolve(prepacked)
  : await mkdtemp(join(tmpdir(), "holidays-vendor-"));
try {
  if (!prepacked) {
    try {
      run(
        "npm",
        ["run", "pack:poc", "--", packed, ...(since ? ["--since", since] : [])],
        platform,
      );
    } catch {
      fail(`the platform's pack:poc failed in ${platform}`);
    }
  }

  // Whatever pack:poc packed, so its PACKAGES is the one list to keep.
  const tarballs = new Map<string, string>();
  for (const file of await readdir(packed)) {
    const name = TARBALL.exec(file)?.[1];
    if (name) tarballs.set(name, file);
  }
  if (tarballs.size === 0) fail(`no packed tarballs in ${packed}`);

  // Not there if nothing is, or if the platform's checkout predates it.
  shared = await readFile(join(packed, "newly-shared.txt"), "utf8").catch(
    () => "",
  );

  await rm(VENDOR, { recursive: true, force: true });
  await mkdir(VENDOR);
  for (const file of tarballs.values()) {
    await copyFile(join(packed, file), join(VENDOR, file));
  }

  const manifestPath = join(ROOT, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  for (const [name, file] of tarballs) {
    const field = DEV_PACKAGES.includes(name)
      ? "devDependencies"
      : "dependencies";
    manifest[field][`@poc/${name}`] = `file:vendor/${file}`;
  }
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
} finally {
  if (!prepacked) await rm(packed, { recursive: true, force: true });
}

try {
  run("npm", ["install"], ROOT);
  for (const check of CHECKS) run("npm", ["run", check], ROOT);
} finally {
  // Last, so the checks' output doesn't bury it, and even if one fails.
  if (shared) console.log(`\n${shared}`);
}
