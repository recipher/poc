// @vitest-environment node
import { maintenanceReader, writerPaused } from "@poc/auth/maintenance";
import {
  fileRequestDetailTypes,
  filesReminderDetailTypes,
  transferDetailTypes,
} from "@poc/events";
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

  it("nudges the owning App's pages about the record a Note was added to", () => {
    const by = { id: "auth0|jane", name: "Jane", email: "jane@example.com" };
    expect(
      forwardedNudge({
        source: "poc.worker",
        "detail-type": "Worker note added",
        detail: { id: "01JNOTE000000000000000000A", by, worker: workerId },
      }),
    ).toEqual({ app: "worker", nudge: { kind: "worker", id: workerId } });
    expect(
      forwardedNudge({
        source: "poc.account",
        "detail-type": "Account note added",
        detail: { id: "01JNOTE000000000000000000B", by, account: accountId },
      }),
    ).toEqual({ app: "account", nudge: { kind: "account", id: accountId } });
  });

  it("nudges nobody about a Note added from another App's source", () => {
    const by = { id: "auth0|jane", name: "Jane", email: "jane@example.com" };
    expect(
      forwardedNudge({
        source: "poc.account",
        "detail-type": "Worker note added",
        detail: { id: "01JNOTE000000000000000000D", by, account: accountId },
      }),
    ).toBeUndefined();
  });

  it("nudges nobody about a Note added with no record id", () => {
    expect(
      forwardedNudge({
        source: "poc.worker",
        "detail-type": "Worker note added",
        detail: { id: "01JNOTE000000000000000000C" },
      }),
    ).toBeUndefined();
  });

  it("nudges nobody about an Account announced, which changes no Account", () => {
    expect(
      forwardedNudge({
        ...accountChanged,
        "detail-type": "Account announced",
      }),
    ).toBeUndefined();
  });

  it("nudges nobody about a Worker announced, which changes no Worker", () => {
    expect(
      forwardedNudge({ ...workerAdded, "detail-type": "Worker announced" }),
    ).toBeUndefined();
  });

  const timeOffId = "01JTIMEOFF0000000000000000";
  const timeOffEvent = (detailType: string) => ({
    source: "poc.time",
    "detail-type": detailType,
    detail: {
      id: "01JEVENT00000000000000000T",
      timeOff: { id: timeOffId, workerId },
    },
  });

  it("nudges Time's pages about the Worker whose Time off an Event announces", () => {
    for (const detailType of ["Time off added", "Time off changed"]) {
      expect(forwardedNudge(timeOffEvent(detailType))).toEqual({
        app: "time",
        nudge: { kind: "worker", id: workerId },
      });
    }
  });

  it("nudges nobody about a Time off announced, which changes no Time off", () => {
    expect(forwardedNudge(timeOffEvent("Time off announced"))).toBeUndefined();
  });

  it("nudges nobody about a Type's Events", () => {
    for (const detailType of [
      "Type added",
      "Type changed",
      "Type archived",
      "Type restored",
      "Type announced",
    ]) {
      expect(
        forwardedNudge({
          source: "poc.time",
          "detail-type": detailType,
          detail: { id: "01JEVENT00000000000000000U", type: { id: workerId } },
        }),
      ).toBeUndefined();
    }
  });

  it("nudges nobody about a Carry-over expiring, which changes nothing on a page (ADR 0074)", () => {
    expect(
      forwardedNudge({
        source: "poc.time",
        "detail-type": "Carry-over expiring",
        detail: {
          id: "01JEVENT00000000000000000X",
          carryOverId: "01JCARRYOVER00000000000000",
          workerId,
        },
      }),
    ).toBeUndefined();
  });

  it("nudges nobody about a Requirement not yet booked, which changes nothing on a page", () => {
    expect(
      forwardedNudge({
        source: "poc.time",
        "detail-type": "Requirement not yet booked",
        detail: {
          id: "01JEVENT00000000000000000R",
          workerId,
          lastStart: "2027-09-10",
        },
      }),
    ).toBeUndefined();
  });

  it.each(["Time off awaiting approval", "Approval workflow changed"])(
    "nudges nobody about %s, which changes no Time off (ADR 0126)",
    (detailType) => {
      expect(
        forwardedNudge({
          source: "poc.time",
          "detail-type": detailType,
          detail: { id: "01JEVENT00000000000000000A", timeOff: { workerId } },
        }),
      ).toBeUndefined();
    },
  );

  it("nudges nobody about Timesheet missing, which changes nothing on a page (ADR 0079)", () => {
    expect(
      forwardedNudge({
        source: "poc.time",
        "detail-type": "Timesheet missing",
        detail: {
          id: "01JEVENT00000000000000000M",
          workerId,
          dates: ["2026-06-11"],
        },
      }),
    ).toBeUndefined();
  });

  const timesheetDayChanged = (timesheetDay: Record<string, unknown>) => ({
    source: "poc.time",
    "detail-type": "Timesheet day changed",
    detail: { id: "01JEVENT00000000000000000Y", timesheetDay },
  });

  it("nudges Time's pages about the Worker whose Timesheet day was saved", () => {
    expect(
      forwardedNudge(timesheetDayChanged({ workerId, date: "2027-03-03" })),
    ).toEqual({ app: "time", nudge: { kind: "worker", id: workerId } });
  });

  const workingPatternEvent = (
    detailType: string,
    workingPattern: Record<string, unknown>,
  ) => ({
    source: "poc.time",
    "detail-type": detailType,
    detail: {
      id: "01JEVENT00000000000000000P",
      workingPattern,
      recounted: 0,
    },
  });

  it("nudges Time's pages about the Worker whose Working pattern an Event announces", () => {
    for (const detailType of [
      "Working pattern added",
      "Working pattern changed",
      "Working pattern removed",
    ]) {
      expect(
        forwardedNudge(
          workingPatternEvent(detailType, {
            id: "01JPATTERN0000000000000000",
            workerId,
          }),
        ),
      ).toEqual({ app: "time", nudge: { kind: "worker", id: workerId } });
    }
  });

  it("nudges nobody about a Working pattern Event with no Worker", () => {
    expect(
      forwardedNudge(
        workingPatternEvent("Working pattern added", {
          id: "01JPATTERN0000000000000000",
        }),
      ),
    ).toBeUndefined();
  });

  it("nudges nobody about a Timesheet day changed with no Worker", () => {
    expect(
      forwardedNudge(timesheetDayChanged({ date: "2027-03-03" })),
    ).toBeUndefined();
  });

  it("nudges nobody about a Time off Event with no Worker", () => {
    expect(
      forwardedNudge({
        source: "poc.time",
        "detail-type": "Time off changed",
        detail: {
          id: "01JEVENT00000000000000000V",
          timeOff: { id: timeOffId },
        },
      }),
    ).toBeUndefined();
  });

  it("nudges nobody about a Time off Event from another source", () => {
    expect(
      forwardedNudge({
        ...timeOffEvent("Time off added"),
        source: "poc.worker",
      }),
    ).toBeUndefined();
  });

  const payRunId = "01JPAYRUN00000000000000000";
  const trackBy = { id: "system", name: "System", email: "" };

  it.each([
    "Pay run added",
    "Pay run changed",
    "Milestone changed",
    "Note added",
  ])("nudges Track's pages about the Pay run a %s names", (detailType) => {
    expect(
      forwardedNudge({
        source: "poc.track",
        "detail-type": detailType,
        detail: { id: "01JEVENT00000000000000000X", by: trackBy, payRunId },
      }),
    ).toEqual({ app: "track", nudge: { kind: "pay-run", id: payRunId } });
  });

  it("nudges nobody about a Track Event with no Pay run, or one Track doesn't send", () => {
    expect(
      forwardedNudge({
        source: "poc.track",
        "detail-type": "Pay run added",
        detail: { id: "01JEVENT00000000000000000Y", by: trackBy },
      }),
    ).toBeUndefined();
    expect(
      forwardedNudge({
        source: "poc.track",
        "detail-type": "Pay run archived",
        detail: { id: "01JEVENT00000000000000000Z", by: trackBy, payRunId },
      }),
    ).toBeUndefined();
  });

  it("nudges nobody about a Pay run announced, which changes no Pay run", () => {
    expect(
      forwardedNudge({
        source: "poc.track",
        "detail-type": "Pay run announced",
        detail: { id: "01JEVENT000000000000000010", by: trackBy, payRunId },
      }),
    ).toBeUndefined();
  });

  const filesId = "01JF1LES000000000000000000";

  it.each([
    ...Object.values(transferDetailTypes).map(
      (detailType) => [detailType, "transferId", "transfer"] as const,
    ),
    ...Object.values(fileRequestDetailTypes).map(
      (detailType) => [detailType, "fileRequestId", "file-request"] as const,
    ),
  ])(
    "nudges Files' pages about what a %s names, by its id alone",
    (detailType, names, kind) => {
      const event = {
        source: "poc.files",
        "detail-type": detailType,
        detail: { id: "01JEVENT000000000000000011", [names]: filesId },
      };
      expect(forwardedNudge(event)).toEqual({
        app: "files",
        nudge: { kind, id: filesId },
      });
      expect(
        forwardedNudge({ ...event, detail: { id: filesId } }),
      ).toBeUndefined();
    },
  );

  it.each(Object.values(filesReminderDetailTypes))(
    "nudges nobody about a reminder, %s, which changes no record",
    (detailType) => {
      expect(
        forwardedNudge({
          source: "poc.files",
          "detail-type": detailType,
          detail: {
            id: "01JEVENT000000000000000012",
            transferId: filesId,
            fileRequestId: filesId,
          },
        }),
      ).toBeUndefined();
    },
  );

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

  it("publishes a Time off Event as a Nudge on Time's topic", async () => {
    const nudger = memoryNudger();

    await forwarderHandler(nudger)({
      source: "poc.time",
      "detail-type": "Time off changed",
      detail: {
        id: "01JEVENT00000000000000000W",
        timeOff: { id: "01JTIMEOFF0000000000000000", workerId },
      },
    });

    expect(nudger.nudged).toEqual([
      { app: "time", nudge: { kind: "worker", id: workerId } },
    ]);
  });

  const shellPaused = (value: object) =>
    writerPaused(
      "shell",
      maintenanceReader({ fetch: async () => JSON.stringify(value) }),
    );
  const entry = { since: "2026-12-10T09:00:00Z" };

  it("drops every Nudge while the whole suite is under Maintenance", async () => {
    const nudger = memoryNudger();
    vi.spyOn(console, "log").mockImplementation(() => {});

    const forward = forwarderHandler(nudger, {
      paused: shellPaused({ suite: entry }),
    });
    await forward(accountChanged);
    await forward(workerAdded);

    expect(nudger.nudged).toEqual([]);
  });

  it("still nudges while only an App is under Maintenance", async () => {
    const nudger = memoryNudger();

    await forwarderHandler(nudger, {
      paused: shellPaused({ apps: { account: entry, worker: entry } }),
    })(accountChanged);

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
