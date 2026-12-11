// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const entry = { since: "2026-12-10T09:00:00Z" };

/**
 * `SettingsOutboxSweep`'s handler, loaded afresh with the Maintenance switch
 * (ADR 0048) at `value`, as a new Lambda container would read it.
 */
async function sweep(value: object) {
  vi.resetModules();
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(value));
  return (await import("./sweep.ts")).handler;
}

beforeEach(() => {
  // Nothing answers here, so a run that reaches the database fails.
  vi.stubEnv(
    "SST_RESOURCE_SettingsDatabase",
    JSON.stringify({
      host: "localhost",
      port: 1,
      database: "settings",
      user: "settings_app",
      password: "settings_app",
      ssl: false,
    }),
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("SettingsOutboxSweep", () => {
  it.each([
    ["Settings' entry", { apps: { settings: entry } }],
    ["the suite's entry", { suite: entry }],
  ])(
    "skips its run under %s, without touching its outbox",
    async (_, value) => {
      await expect((await sweep(value))()).resolves.toBeUndefined();
    },
  );

  it("runs while only another App is under Maintenance", async () => {
    await expect(
      (await sweep({ apps: { account: entry } }))(),
    ).rejects.toThrow();
  });
});
