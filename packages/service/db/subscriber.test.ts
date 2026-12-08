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
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ServiceSubscriber", () => {
  it("acknowledges an Event from the Shell it doesn't know yet, as from a publisher a deploy ahead", async () => {
    await expect(
      handler(envelope("poc.shell", "Page printed", { id: "01KH0000000000" })),
    ).resolves.toBeUndefined();

    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('"Page printed"'),
    );
  });

  it("refuses a Page viewed that isn't one, so it's retried, then dropped", async () => {
    await expect(
      handler(envelope("poc.shell", "Page viewed", { id: "01KH0000000000" })),
    ).rejects.toThrow();
  });
});
