import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import type * as Maintenance from "./maintenance";

// Planned Maintenance (ADR 0054) against the reader each External App has
// vendored: its `@poc/auth` snapshot, as `npm run vendor` packed it, which
// drops the switch's unknown keys. So an announcement under `planned` never
// shuts an App early that runs an older reader.

const external = join(import.meta.dirname, "../../../external");
const unpacked = mkdtempSync(join(tmpdir(), "poc-vendored-auth-"));

afterAll(() => {
  rmSync(unpacked, { recursive: true, force: true });
});

/** The External Apps, by slug, with their vendored `@poc/auth` snapshot. */
const snapshots = readdirSync(external, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => {
    const { dependencies } = JSON.parse(
      readFileSync(join(external, name, "package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    const auth = dependencies["@poc/auth"] ?? "";
    return [name, join(external, name, auth.replace(/^file:/, ""))] as const;
  });

/** The `maintenance` module of the snapshot at `tarball`. */
async function vendoredMaintenance(slug: string, tarball: string) {
  const dir = join(unpacked, slug);
  mkdirSync(dir, { recursive: true });
  execFileSync("tar", [
    "xzf",
    tarball,
    "-C",
    dir,
    "package/src/maintenance.ts",
  ]);
  return (await import(
    join(dir, "package/src/maintenance.ts")
  )) as typeof Maintenance;
}

const at = "2026-12-15T18:00:00Z";
const planned = JSON.stringify({
  planned: {
    suite: { at, until: "2026-12-15T20:00:00Z", message: "Upgrading Aurora." },
    apps: Object.fromEntries(snapshots.map(([slug]) => [slug, { at }])),
  },
});

describe.each(snapshots)("%s's vendored reader", (slug, tarball) => {
  it("reads a switch holding only what's planned as nothing under Maintenance", async () => {
    const { parseMaintenanceSwitch, maintenanceReader, writerPaused } =
      await vendoredMaintenance(slug, tarball);
    const reader = maintenanceReader({ fetch: async () => planned });

    // Re-vendored after Planned Maintenance, it keeps `planned`, but still
    // puts nothing under `suite` or `apps`.
    const { suite, apps } = parseMaintenanceSwitch(planned);
    expect(suite).toBeUndefined();
    expect(apps).toBeUndefined();
    expect(await reader.app(slug)).toBeUndefined();
    expect(await reader.shell()).toBeUndefined();
    expect(await writerPaused(slug as never, reader)()).toBe(false);
  });
});
