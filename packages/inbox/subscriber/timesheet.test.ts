// @vitest-environment node
import {
  type Author,
  type TimesheetDayChangedEvent,
  timesheetDayChangedDetailType,
  type TimesheetMissingEvent,
  timesheetMissingDetailType,
  timeSource,
} from "@poc/events";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { describe, expect, it } from "vitest";

import {
  timesheetDayNotifications,
  timesheetMissingNotifications,
} from "./timesheet.ts";

const sam = { id: "auth0|sam", name: "Sam Ortiz", email: "Sam@Example.com" };
const priya = {
  id: "auth0|priya",
  name: "Priya Shah",
  email: "priya@example.com",
};
const system = { id: "system", name: "System", email: "" };

const workerId = "01KH00000000000000000000W1";
const eventId = "01KH0000000000000000000ET1";

/**
 * A fake FGA's ListUsers: who holds each relation on each object, as
 * `relation object` keys. It records what it was asked.
 */
function fga(holders: Record<string, string[]>) {
  const asked: string[] = [];
  const users: UserLister = {
    async usersOf(object, relation) {
      asked.push(`${relation} ${object}`);
      return holders[`${relation} ${object}`] ?? [];
    },
  };
  return { users, asked };
}

/** Sam is the Worker; Priya and Tom are their Account's Approvers. */
const team = {
  [`owner worker:${workerId}`]: ["sam@example.com"],
  [`account_approver worker:${workerId}`]: [
    "priya@example.com",
    "tom@example.com",
  ],
  "administrator platform:poc": ["alice@example.com"],
};

/** Sam's Wednesday 3 March 2027, saved by Priya unless said otherwise. */
function event({
  by = priya,
  date = "2027-03-03",
  before,
  reason,
}: {
  by?: Author;
  date?: string;
  before?: Record<string, unknown>;
  reason?: string;
} = {}): TimesheetDayChangedEvent {
  return {
    source: timeSource,
    detailType: timesheetDayChangedDetailType,
    detail: {
      id: eventId,
      by,
      timesheetDay: {
        workerId,
        date,
        version: before ? 2 : 1,
        stretches: [{ start: "09:00", end: "17:00" }],
        notWorked: false,
        updatedAt: "2027-03-08T10:00:00.000Z",
        updatedBy: by,
      },
      ...(before ? { before } : {}),
      ...(reason ? { reason } : {}),
    },
  };
}

const forWorker = {
  app: "time",
  path: "/my-timesheet?week=2027-03-01",
  date: "2027-03-03",
};

describe("a Timesheet day saved by someone else", () => {
  it("tells the Worker alone of an Approver's first record, naming who and which day, opening its week in My timesheet", async () => {
    const { users, asked } = fga(team);

    expect(await timesheetDayNotifications(event(), users)).toEqual([
      {
        to: "sam@example.com",
        subject: "Your timesheet",
        body: "Priya Shah recorded your timesheet for 3 March.",
        data: forWorker,
      },
    ]);
    expect(asked).toEqual([`owner worker:${workerId}`]);
  });

  it("tells nobody of the Worker's own save, whatever the case of their email", async () => {
    const { users } = fga(team);

    expect(await timesheetDayNotifications(event({ by: sam }), users)).toEqual(
      [],
    );
  });

  it("tells nobody of System's save, asking FGA nothing", async () => {
    const { users, asked } = fga(team);

    expect(
      await timesheetDayNotifications(event({ by: system }), users),
    ).toEqual([]);
    expect(asked).toEqual([]);
  });
});

describe("the wording", () => {
  const worded = async (options: Parameters<typeof event>[0]) => {
    const { users } = fga(team);
    const [told] = await timesheetDayNotifications(event(options), users);
    return told?.body;
  };

  it("names a Correction and its reason", async () => {
    expect(
      await worded({
        before: { stretches: [{ start: "09:00", end: "18:00" }] },
        reason: "  Left at five, as the door log shows.  ",
      }),
    ).toBe(
      "Priya Shah corrected your timesheet for 3 March. Reason: Left at five, as the door log shows.",
    );
  });

  it("cuts a long reason to 256 characters", async () => {
    const body = await worded({
      before: { notWorked: true },
      reason: "x".repeat(300),
    });

    expect(body).toBe(
      `Priya Shah corrected your timesheet for 3 March. Reason: ${"x".repeat(255)}…`,
    );
  });

  it("calls a change before the Correction line, with no reason, a change", async () => {
    expect(await worded({ before: { notWorked: true } })).toBe(
      "Priya Shah changed your timesheet for 3 March.",
    );
  });

  it("names the year of a day in another year than it was saved in", async () => {
    expect(await worded({ date: "2026-12-30" })).toBe(
      "Priya Shah recorded your timesheet for 30 December 2026.",
    );
  });

  it("opens the week the day is in, from its Monday", async () => {
    const { users } = fga(team);
    const [told] = await timesheetDayNotifications(
      event({ date: "2027-03-07" }),
      users,
    );

    expect(told?.data.path).toBe("/my-timesheet?week=2027-03-01");
  });
});

describe("FGA's silence", () => {
  it("throws, so the Event is retried, never telling nobody", async () => {
    const users: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("down")),
    };

    await expect(timesheetDayNotifications(event(), users)).rejects.toThrow(
      FgaUnavailable,
    );
  });
});

/** Time's reminder of Sam's days newly Missing (ADR 0079). */
function missing(
  dates: string[] = ["2027-03-03", "2027-03-04"],
): TimesheetMissingEvent {
  return {
    source: timeSource,
    detailType: timesheetMissingDetailType,
    detail: { id: eventId, by: system, workerId, dates },
  };
}

describe("Missing days reminded (ADR 0079)", () => {
  it("tells the Worker alone, never an Approver, listing the days, opening the first one's week in My timesheet", async () => {
    const { users, asked } = fga(team);

    expect(await timesheetMissingNotifications(missing(), users)).toEqual([
      {
        to: "sam@example.com",
        subject: "Your timesheet",
        body: "Your timesheet has nothing recorded for 3 March and 4 March.",
        data: {
          app: "time",
          path: "/my-timesheet?week=2027-03-01",
          dates: ["2027-03-03", "2027-03-04"],
        },
      },
    ]);
    expect(asked).toEqual([`owner worker:${workerId}`]);
  });

  it.each([
    [["2027-03-03"], "Your timesheet has nothing recorded for 3 March."],
    [
      ["2027-02-26", "2027-03-01", "2027-03-02"],
      "Your timesheet has nothing recorded for 26 February, 1 March and 2 March.",
    ],
  ])("words %j", async (dates, body) => {
    const { users } = fga(team);
    const [told] = await timesheetMissingNotifications(missing(dates), users);

    expect(told?.body).toBe(body);
  });

  it("names the years of days across a new year", async () => {
    const { users } = fga(team);
    const [told] = await timesheetMissingNotifications(
      missing(["2026-12-31", "2027-01-01"]),
      users,
    );

    expect(told?.body).toBe(
      "Your timesheet has nothing recorded for 31 December 2026 and 1 January 2027.",
    );
  });

  it("tells nobody when the Worker has no Owner", async () => {
    const { users } = fga({
      [`account_approver worker:${workerId}`]: ["priya@example.com"],
    });

    expect(await timesheetMissingNotifications(missing(), users)).toEqual([]);
  });

  it("throws when FGA doesn't answer, so the Event is retried", async () => {
    const users: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("down")),
    };

    await expect(
      timesheetMissingNotifications(missing(), users),
    ).rejects.toThrow(FgaUnavailable);
  });
});
