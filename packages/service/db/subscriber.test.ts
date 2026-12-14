// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handler } from "./subscriber.ts";

/** What EventBridge hands a subscriber, around an Event's detail. */
const envelope = (source: string, detailType: string, detail: object) => ({
  version: "0",
  id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
  "detail-type": detailType,
  source,
  account: "123456789012",
  time: "2026-12-20T10:00:01Z",
  region: "eu-west-2",
  resources: [],
  detail,
});

beforeEach(() => {
  // Nothing answers here: the subscriber mustn't need its database for
  // Events it doesn't keep.
  process.env.SST_RESOURCE_ServiceDatabase = JSON.stringify({
    host: "localhost",
    port: 1,
    database: "service",
    user: "service_app",
    password: "service_app",
    ssl: false,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ServiceSubscriber", () => {
  it("acknowledges an Event from the Shell it doesn't know yet, as from a publisher a deploy ahead", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(
      handler(envelope("poc.shell", "Page printed", { id: "01KH0000000000" })),
    ).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"Page printed"'),
    );
  });

  it("refuses a Page viewed that isn't one, so it's retried, then dropped", async () => {
    await expect(
      handler(envelope("poc.shell", "Page viewed", { id: "01KH0000000000" })),
    ).rejects.toThrow();
  });
});

describe("ServiceSubscriber under Maintenance", () => {
  const entry = { since: "2026-12-10T09:00:00Z" };
  const pageViewed = envelope("poc.shell", "Page viewed", {
    id: "00000000-0000-4000-8000-000000000031",
    revision: 1,
    sid: "sid-maintenance",
    user: "auth0|bob",
    impersonator: null,
    app: "worker",
    location: "/workers",
    title: "Workers",
    via: "navigation",
    tab: "tab-1",
    time: "2026-12-20T10:00:00.000Z",
    received: "2026-12-20T10:00:01.000Z",
  });
  const sessionEnded = envelope("poc.shell", "Session ended", {
    id: "00000000-0000-4000-8000-000000000032",
    sid: "sid-maintenance",
    at: "2026-12-20T11:00:00.000Z",
  });

  /** The handler of a new container, reading the switch at `value`. */
  async function subscriber(value: object) {
    vi.stubEnv("POC_MAINTENANCE", JSON.stringify(value));
    vi.resetModules();
    return (await import("./subscriber.ts")).handler;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["Service's entry", { apps: { service: entry } }],
    ["the suite's entry", { suite: entry }],
  ])(
    "drops Page views and Session ended under %s, writing nothing",
    async (_, value) => {
      vi.spyOn(console, "log").mockImplementation(() => {});
      const paused = await subscriber(value);

      // Acknowledged without reaching the database, which doesn't answer.
      await expect(paused(pageViewed)).resolves.toBeUndefined();
      await expect(paused(sessionEnded)).resolves.toBeUndefined();
    },
  );

  it("writes while only another App is under Maintenance", async () => {
    const running = await subscriber({ apps: { worker: entry } });

    await expect(running(pageViewed)).rejects.toThrow();
  });
});
