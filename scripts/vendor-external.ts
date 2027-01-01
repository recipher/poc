/**
 * Re-vendors several External Apps from one commit.
 *
 *   npm run vendor:external -- [--test] [<slug>…]
 *
 * With no slugs, every App in `external/`. It packs before it changes any
 * App, since the first one's new tarballs make the tree dirty and `pack:poc`
 * refuses that. Then it runs each App's own `npm run vendor`, one at a time,
 * as each uses every core. One that fails doesn't stop the rest: they're
 * listed at the end. `--test` is passed on.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXTERNAL = join(ROOT, "external");

function fail(message: string): never {
  console.error(`vendor:external: ${message}`);
  process.exit(1);
}

/** The commit an App's snapshot names, or "" if it has none. */
function snapshotOf(slug: string): string {
  const vendor = join(EXTERNAL, slug, "vendor");
  if (!existsSync(vendor)) return "";
  for (const file of readdirSync(vendor)) {
    const sha = /^poc-[a-z-]+-0\.1\.0-([0-9a-f]+)\.tgz$/.exec(file)?.[1];
    if (sha) return sha;
  }
  return "";
}

const {
  values: { test },
  positionals,
} = parseArgs({
  options: { test: { type: "boolean" } },
  allowPositionals: true,
});

const all = readdirSync(EXTERNAL).filter((slug) =>
  existsSync(join(EXTERNAL, slug, "scripts/vendor.ts")),
);
const unknown = positionals.filter((slug) => !all.includes(slug));
if (unknown.length > 0) {
  fail(`no External App ${unknown.join(", ")}: there are ${all.join(", ")}`);
}
const slugs = positionals.length > 0 ? [...new Set(positionals)] : all;

const packs = await mkdtemp(join(tmpdir(), "vendor-external-"));
const failed: string[] = [];
try {
  // One pack for each snapshot being replaced, usually the same for every
  // App: what's newly shared is told since that one.
  const packedSince = new Map<string, string>();
  for (const since of new Set(slugs.map(snapshotOf))) {
    const packed = join(packs, since || "first");
    try {
      execFileSync(
        "node",
        ["scripts/pack-poc.ts", packed, ...(since ? ["--since", since] : [])],
        { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] },
      );
    } catch {
      await rm(packs, { recursive: true, force: true });
      fail("pack:poc failed, so no App was changed");
    }
    packedSince.set(since, packed);
  }

  for (const slug of slugs) {
    console.log(`\n== ${slug}`);
    const packed = packedSince.get(snapshotOf(slug))!;
    try {
      execFileSync(
        "npm",
        [
          "run",
          "vendor",
          "--",
          "--packed",
          packed,
          ...(test ? ["--test"] : []),
        ],
        { cwd: join(EXTERNAL, slug), stdio: "inherit" },
      );
    } catch {
      failed.push(slug);
    }
  }
} finally {
  await rm(packs, { recursive: true, force: true });
}
if (failed.length > 0) fail(`failed for ${failed.join(", ")}`);
