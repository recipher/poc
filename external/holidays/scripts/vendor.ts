/**
 * Re-vendors `@poc/frame`, `@poc/chrome`, `@poc/auth`, `@poc/ui`, `@poc/db`,
 * `@poc/history`, `@poc/events` and `@poc/fga` (ADR 0036) from the platform, and `@poc/stub`, the
 * e2e's stand-in for Auth0, as a dev dependency (ADR 0029), as one snapshot
 * of one platform commit.
 *
 *   npm run vendor
 *   POC_PLATFORM=/path/to/poc npm run vendor
 *
 * It runs the platform's `pack:poc` (in `POC_PLATFORM`, by default `../..`)
 * into a temporary directory, so a refused pack leaves `vendor/` as it was.
 * Then it replaces the tarballs in `vendor/`, points the `file:vendor/…`
 * specifiers at the new ones, runs `npm install`, and runs Holidays' checks.
 * Commit `vendor/`, `package.json` and the lockfile together.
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

/** The packages Holidays vendors, by their names under `@poc/`. */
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

/** The vendored packages only the e2e needs, so dev dependencies. */
const DEV_PACKAGES = ["stub"];

const CHECKS = ["typecheck", "lint", "test", "format:check"];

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

const packed = await mkdtemp(join(tmpdir(), "holidays-vendor-"));
try {
  try {
    run("npm", ["run", "pack:poc", "--", packed], platform);
  } catch {
    fail(`the platform's pack:poc failed in ${platform}`);
  }

  const tarballs = new Map<string, string>();
  for (const file of await readdir(packed)) {
    const name = PACKAGES.find((name) => file.startsWith(`poc-${name}-`));
    if (name && file.endsWith(".tgz")) tarballs.set(name, file);
  }
  const missing = PACKAGES.filter((name) => !tarballs.has(name));
  if (missing.length > 0) {
    fail(`pack:poc didn't pack ${missing.map((n) => `@poc/${n}`).join(", ")}`);
  }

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
  await rm(packed, { recursive: true, force: true });
}

run("npm", ["install"], ROOT);
for (const check of CHECKS) run("npm", ["run", check], ROOT);
