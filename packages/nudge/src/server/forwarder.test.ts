// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { forwardedNudge, forwarderHandler } from "./forwarder.ts";
import { memoryNudger } from "./nudger.ts";

const accountId = "01JABCDEFGHJKMNPQRSTVWXYZ0";
const workerId = "01JZYXWVTSRQPNMKJHGFEDCBA0";

const accountChanged = {
  source: "poc.account",
  "detail-type": "Account changed",
  detail: { id: "01JEVENT00000000000000000A", account: { id: accountId } },
};

const workerAdded = {
  source: "poc.worker",
  "detail-type": "Worker added",
  detail: { id: "01JEVENT00000000000000000B", worker: { id: workerId } },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("forwardedNudge", () => {
  it("nudges the owning App's pages about the record an Event announces", () => {
    expect(forwardedNudge(accountChanged)).toEqual({
      app: "account",
      nudge: { kind: "account", id: accountId },
    });
    expect(forwardedNudge(workerAdded)).toEqual({
      app: "worker",
      nudge: { kind: "worker", id: workerId },
    });
  });

  it("nudges nobody about an Event from elsewhere", () => {
    expect(
      forwardedNudge({ source: "poc.other", "detail-type": "x", detail: {} }),
    ).toBeUndefined();
  });
});

describe("the forwarder's handler", () => {
  it("publishes each owning App's Event as a Nudge on its topic", async () => {
    const nudger = memoryNudger();

    await forwarderHandler(nudger)(accountChanged);

    expect(nudger.nudged).toEqual([
      { app: "account", nudge: { kind: "account", id: accountId } },
    ]);
  });

  it("logs and swallows a failed publish, so EventBridge doesn't retry it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const nudger = memoryNudger({ throws: new Error("IoT is down") });

    await expect(
      forwarderHandler(nudger)(accountChanged),
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("account"),
      expect.any(Error),
    );
  });
});
