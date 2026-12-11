import { describe, expect, it } from "vitest";

import {
  maintenanceReader,
  parseMaintenanceSwitch,
  writerPaused,
} from "./maintenance.before-planned.fixture";

// Planned Maintenance (ADR 0054) against the reader as External Apps
// vendored it before Planned Maintenance: a pinned copy of
// `maintenance.ts` from then, which drops the switch's unknown keys. So an
// announcement under `planned` never shuts an App early, nor pauses its
// writers, that runs an older reader.

const at = "2026-12-15T18:00:00Z";
const planned = JSON.stringify({
  planned: {
    suite: { at, until: "2026-12-15T20:00:00Z", message: "Upgrading Aurora." },
    apps: { holidays: { at }, entities: { at }, worker: { at } },
  },
});

describe("the reader from before Planned Maintenance", () => {
  it("reads a switch holding only what's planned as nothing under Maintenance", () => {
    expect(parseMaintenanceSwitch(planned)).toEqual({});
  });

  it.each(["holidays", "entities", "worker"] as const)(
    "puts %s under no Maintenance, and pauses none of its writers",
    async (slug) => {
      const reader = maintenanceReader({ fetch: async () => planned });

      expect(await reader.app(slug)).toBeUndefined();
      expect(await reader.shell()).toBeUndefined();
      expect(await writerPaused(slug, reader)()).toBe(false);
      expect(await writerPaused("shell", reader)()).toBe(false);
    },
  );
});
