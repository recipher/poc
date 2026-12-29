// @vitest-environment node
import {
  type Author,
  type TimeOffDetail,
  type TimeOffEvent,
  type TimeOffRecord,
  timeOffDetailTypes,
  timeSource,
} from "@poc/events";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { describe, expect, it } from "vitest";

import { timeOffNotifications } from "./time-off.ts";

const sam = { id: "auth0|sam", name: "Sam Ortiz", email: "Sam@Example.com" };
const priya = {
  id: "auth0|priya",
  name: "Priya Shah",
  email: "priya@example.com",
};
const system = { id: "system", name: "System", email: "" };

const workerId = "01KH00000000000000000000W1";
const timeOffId = "01KH00000000000000000000F1";
const eventId = "01KH0000000000000000000ET1";

/**
 * A fake FGA's ListUsers: who holds each relation on each object, as
 * `relation object` keys. Everyone else holds nothing. It records what it
 * was asked.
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
  "administrator platform:poc": ["alice@example.com", "sam@example.com"],
};

/** Sam's Annual leave, 3 to 7 March 2027, as Requested. */
const annualLeave: TimeOffRecord = {
  id: timeOffId,
  workerId,
  typeId: "01KH00000000000000000000T1",
  state: "requested",
  firstDay: "2027-03-03",
  lastDay: "2027-03-07",
  startsAfternoon: false,
  endsMorning: false,
  days: 5,
  version: 1,
  updatedAt: "2027-02-01T10:00:00.000Z",
  updatedBy: sam,
};

/** A Time off Event, by Sam unless said otherwise. */
function event(
  kind: "added" | "changed",
  {
    by = sam,
    timeOff = {},
    before,
    reason,
    typeName = "Annual leave",
    unit,
  }: {
    by?: Author;
    timeOff?: Partial<TimeOffRecord>;
    before?: Record<string, unknown>;
    reason?: string;
    typeName?: string | null;
    unit?: TimeOffDetail["unit"];
  } = {},
): TimeOffEvent {
  return {
    source: timeSource,
    detailType: timeOffDetailTypes[kind],
    detail: {
      id: eventId,
      by,
      timeOff: { ...annualLeave, updatedBy: by, ...timeOff },
      ...(before ? { before } : {}),
      ...(reason ? { reason } : {}),
      ...(typeName === null ? {} : { typeName }),
      ...(unit ? { unit } : {}),
    },
  };
}

const forApprover = {
  app: "time",
  path: `/team/${workerId}?timeoff=${timeOffId}`,
  timeOffId,
};
const forWorker = {
  app: "time",
  path: `/my-time-off?timeoff=${timeOffId}`,
  timeOffId,
};

describe("a request, Time off arriving as Requested", () => {
  it("needs every Approver the Worker's Account gives, worded with who asks, the Type, dates and days", async () => {
    const { users } = fga(team);

    expect(await timeOffNotifications(event("added"), users)).toEqual([
      {
        to: "priya@example.com",
        subject: "A request needs you",
        body: "Sam Ortiz asks for Annual leave, 3–7 March (5 days).",
        data: forApprover,
      },
      {
        to: "tom@example.com",
        subject: "A request needs you",
        body: "Sam Ortiz asks for Annual leave, 3–7 March (5 days).",
        data: forApprover,
      },
    ]);
  });

  it("never needs the Worker themself, though their Account gives them as an Approver", async () => {
    const { users } = fga({
      ...team,
      [`account_approver worker:${workerId}`]: [
        "sam@example.com",
        "priya@example.com",
      ],
    });

    const told = await timeOffNotifications(event("added"), users);

    expect(told.map(({ to }) => to)).toEqual(["priya@example.com"]);
  });

  it("needs every Administrator but the Worker instead, when the Account gives nobody else, and never both", async () => {
    const { users, asked } = fga({
      ...team,
      [`account_approver worker:${workerId}`]: ["sam@example.com"],
    });

    const told = await timeOffNotifications(event("added"), users);

    expect(told).toEqual([
      {
        to: "alice@example.com",
        subject: "A request needs you",
        body: "Sam Ortiz asks for Annual leave, 3–7 March (5 days).",
        data: forApprover,
      },
    ]);
    expect(asked).toContain("administrator platform:poc");
  });

  it("asks nothing of the Administrators while the Account gives an Approver", async () => {
    const { users, asked } = fga(team);

    await timeOffNotifications(event("added"), users);

    expect(asked).not.toContain("administrator platform:poc");
  });

  it("needs the HR team members who cover an Unallocated Worker, and no Administrator", async () => {
    const { users, asked } = fga({
      [`owner worker:${workerId}`]: ["sam@example.com"],
      [`covered_by_hr worker:${workerId}`]: [
        "hana@example.com",
        "hugh@example.com",
      ],
      "administrator platform:poc": ["alice@example.com"],
    });

    const told = await timeOffNotifications(event("added"), users);

    expect(told).toEqual(
      ["hana@example.com", "hugh@example.com"].map((to) => ({
        to,
        subject: "A request needs you",
        body: "Sam Ortiz asks for Annual leave, 3–7 March (5 days).",
        data: forApprover,
      })),
    );
    expect(asked).not.toContain("administrator platform:poc");
  });

  it("needs every Administrator for an Unallocated Worker, whom no HR team covers", async () => {
    const { users } = fga({
      [`owner worker:${workerId}`]: ["sam@example.com"],
      "administrator platform:poc": ["alice@example.com"],
    });

    const told = await timeOffNotifications(event("added"), users);

    expect(told.map(({ to }) => to)).toEqual(["alice@example.com"]);
  });

  it("needs the HR team members who cover the Worker when their Account gives only the Worker themself", async () => {
    const { users } = fga({
      ...team,
      [`account_approver worker:${workerId}`]: ["sam@example.com"],
      [`covered_by_hr worker:${workerId}`]: ["hana@example.com"],
    });

    const told = await timeOffNotifications(event("added"), users);

    expect(told.map(({ to }) => to)).toEqual(["hana@example.com"]);
  });

  it("needs no HR team member while the Account gives an Approver", async () => {
    const { users } = fga({
      ...team,
      [`covered_by_hr worker:${workerId}`]: ["hana@example.com"],
    });

    const told = await timeOffNotifications(event("added"), users);

    expect(told.map(({ to }) => to)).toEqual([
      "priya@example.com",
      "tom@example.com",
    ]);
  });

  it("needs every Administrator when the only HR team member covering the Worker is themself", async () => {
    const { users } = fga({
      ...team,
      [`account_approver worker:${workerId}`]: [],
      [`covered_by_hr worker:${workerId}`]: ["Sam@Example.com"],
    });

    const told = await timeOffNotifications(event("added"), users);

    expect(told.map(({ to }) => to)).toEqual(["alice@example.com"]);
  });

  it("leaves the Author out at every step, telling the next when that's nobody", async () => {
    const { users } = fga({
      ...team,
      [`account_approver worker:${workerId}`]: ["priya@example.com"],
      [`covered_by_hr worker:${workerId}`]: ["priya@example.com"],
      "administrator platform:poc": ["priya@example.com", "alice@example.com"],
    });

    const told = await timeOffNotifications(
      event("added", { by: priya }),
      users,
    );

    expect(
      told
        .filter(({ subject }) => subject === "A request needs you")
        .map(({ to }) => to),
    ).toEqual(["alice@example.com"]);
  });

  it.each([
    ["approved", "Annual leave recorded for an Approver"],
    ["recorded", "Absence, needing no approval"],
  ])("isn't a request when it arrives %s (%s)", async (state) => {
    const { users } = fga(team);

    const told = await timeOffNotifications(
      event("added", { timeOff: { state } }),
      users,
    );

    expect(told).toEqual([]);
  });

  it.each([
    ["withdrawing it", { state: "cancelled" }, { state: "requested" }],
    [
      "giving back days",
      { state: "approved", lastDay: "2027-03-05", days: 3 },
      { lastDay: "2027-03-07", days: 5 },
    ],
    [
      "changing its dates",
      { firstDay: "2027-03-04", days: 4 },
      { firstDay: "2027-03-03", days: 5 },
    ],
  ])("tells no Approver of the Worker %s", async (_, timeOff, before) => {
    const { users } = fga(team);

    const told = await timeOffNotifications(
      event("changed", { timeOff, before }),
      users,
    );

    expect(told).toEqual([]);
  });
});

describe("what another User does to a Worker's Time off", () => {
  it.each([
    [
      "approves",
      { state: "approved" },
      { state: "requested" },
      "Priya Shah approved your Annual leave, 3–7 March.",
    ],
    [
      "declines",
      { state: "declined" },
      { state: "requested" },
      "Priya Shah declined your Annual leave, 3–7 March.",
    ],
    [
      "cancels",
      { state: "cancelled" },
      { state: "approved" },
      "Priya Shah cancelled your Annual leave, 3–7 March.",
    ],
    [
      "corrects",
      { state: "approved", lastDay: "2027-03-06", days: 4 },
      { lastDay: "2027-03-07", days: 5 },
      "Priya Shah corrected your Annual leave, now 3–6 March (4 days).",
    ],
    [
      "ends Open Absence of",
      { state: "recorded", lastDay: "2027-03-06", days: 4 },
      { lastDay: null, days: null },
      "Priya Shah ended your Annual leave, 3–6 March (4 days).",
    ],
  ])(
    "tells the Worker (the owner) when an Approver %s it, opening it in My time off",
    async (_, timeOff, before, body) => {
      const { users, asked } = fga(team);

      const told = await timeOffNotifications(
        event("changed", { by: priya, timeOff, before }),
        users,
      );

      expect(told).toEqual([
        {
          to: "sam@example.com",
          subject: "Your Annual leave",
          body,
          data: forWorker,
        },
      ]);
      expect(asked).toEqual([`owner worker:${workerId}`]);
    },
  );

  it.each([
    ["Leave, Approved as recorded", "approved"],
    ["Absence", "recorded"],
  ])(
    "tells the Worker when an Approver records %s for them",
    async (_, state) => {
      const { users } = fga(team);

      const told = await timeOffNotifications(
        event("added", { by: priya, timeOff: { state } }),
        users,
      );

      expect(told).toEqual([
        {
          to: "sam@example.com",
          subject: "Your Annual leave",
          body: "Priya Shah recorded Annual leave for you, 3–7 March (5 days).",
          data: forWorker,
        },
      ]);
    },
  );

  it("tells the Worker of Open Absence recorded for them from its first day", async () => {
    const { users } = fga(team);

    const told = await timeOffNotifications(
      event("added", {
        by: priya,
        typeName: "Sickness",
        timeOff: { state: "recorded", lastDay: null, days: null },
      }),
      users,
    );

    expect(told.map(({ body }) => body)).toEqual([
      "Priya Shah recorded Sickness for you, from 3 March.",
    ]);
  });

  it("gives the reason the Approver typed, in-app and by email alike", async () => {
    const { users } = fga(team);

    const [told] = await timeOffNotifications(
      event("changed", {
        by: priya,
        timeOff: { state: "declined" },
        before: { state: "requested" },
        reason: "  We're short that week  ",
      }),
      users,
    );

    expect(told?.body).toBe(
      "Priya Shah declined your Annual leave, 3–7 March. Reason: We're short that week",
    );
  });

  it("cuts a long reason to 256 characters", async () => {
    const { users } = fga(team);

    const [told] = await timeOffNotifications(
      event("changed", {
        by: priya,
        timeOff: { state: "cancelled" },
        before: { state: "approved" },
        reason: "x".repeat(300),
      }),
      users,
    );

    const reason = told!.body.split("Reason: ")[1]!;
    expect(reason).toHaveLength(256);
    expect(reason).toBe(`${"x".repeat(255)}…`);
  });

  it("never tells the Worker of their own actions, matching emails whatever their case", async () => {
    const { users } = fga(team);

    const told = await timeOffNotifications(
      event("changed", {
        by: sam,
        timeOff: { state: "cancelled" },
        before: { state: "approved" },
      }),
      users,
    );

    expect(told).toEqual([]);
  });

  it("never tells anyone of System's Recount, in hours or days, asking FGA nothing", async () => {
    const { users, asked } = fga(team);

    for (const unit of ["hours", "days"] as const) {
      const told = await timeOffNotifications(
        event("changed", {
          by: system,
          timeOff: { state: "approved", days: 5, minutes: 2250, version: 3 },
          before: { days: 5, minutes: 2400 },
          reason: "Working pattern changed",
          unit,
        }),
        users,
      );
      expect(told).toEqual([]);
    }
    expect(asked).toEqual([]);
  });

  it("never tells anyone of System's, asking FGA nothing", async () => {
    const { users, asked } = fga(team);

    const told = await timeOffNotifications(
      event("changed", {
        by: system,
        timeOff: { state: "cancelled" },
        before: { state: "requested" },
        reason: "Worker archived",
      }),
      users,
    );

    expect(told).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("tells a Worker with no User yet under their email, where it waits for them", async () => {
    // FGA knows a Worker's owner by their email before they ever sign in.
    const { users } = fga({
      ...team,
      [`owner worker:${workerId}`]: ["new.starter@example.com"],
    });

    const told = await timeOffNotifications(
      event("added", { by: priya, timeOff: { state: "approved" } }),
      users,
    );

    expect(told.map(({ to }) => to)).toEqual(["new.starter@example.com"]);
  });
});

describe("the wording", () => {
  const worded = async (
    timeOff: Partial<TimeOffRecord>,
    options: {
      typeName?: string | null;
      unit?: TimeOffDetail["unit"];
    } = {},
  ) => {
    const { users } = fga(team);
    const [told] = await timeOffNotifications(
      event("added", { timeOff, ...options }),
      users,
    );
    return told?.body;
  };

  it.each([
    [
      "one day",
      { firstDay: "2027-03-03", lastDay: "2027-03-03", days: 1 },
      "3 March (1 day)",
    ],
    [
      "a morning",
      {
        firstDay: "2027-03-03",
        lastDay: "2027-03-03",
        endsMorning: true,
        days: 0.5,
      },
      "3 March, morning (half a day)",
    ],
    [
      "an afternoon",
      {
        firstDay: "2027-03-03",
        lastDay: "2027-03-03",
        startsAfternoon: true,
        days: 0.5,
      },
      "3 March, afternoon (half a day)",
    ],
    [
      "half days at its ends",
      { startsAfternoon: true, endsMorning: true, days: 4 },
      "3–7 March (4 days)",
    ],
    [
      "a range across months",
      { firstDay: "2027-02-26", lastDay: "2027-03-03", days: 4.5 },
      "26 February – 3 March (4.5 days)",
    ],
    [
      "a range across years",
      { firstDay: "2027-12-29", lastDay: "2028-01-04", days: 4 },
      "29 December 2027 – 4 January 2028 (4 days)",
    ],
    [
      "a range in another year than it was asked in",
      {
        firstDay: "2028-01-05",
        lastDay: "2028-01-06",
        days: 2,
        updatedAt: "2027-12-01T09:00:00.000Z",
      },
      "5–6 January 2028 (2 days)",
    ],
  ])("names the dates and days of %s", async (_, timeOff, dates) => {
    expect(await worded(timeOff)).toBe(
      `Sam Ortiz asks for Annual leave, ${dates}.`,
    );
  });

  it.each([
    [364, "(52 weeks)"],
    [7, "(1 week)"],
    [12, "(1 week 5 days)"],
    [15, "(2 weeks 1 day)"],
    [3, "(3 days)"],
    [1, "(1 day)"],
  ])("counts %d calendar days of leave in weeks as %s", async (days, count) => {
    const body = await worded(
      { firstDay: "2027-03-01", lastDay: "2027-03-01", days },
      { typeName: "Maternity leave", unit: "weeks" },
    );
    expect(body).toBe(`Sam Ortiz asks for Maternity leave, 1 March ${count}.`);
  });

  it("counts Working days when the unit is days, as when it's missing", async () => {
    expect(await worded({ days: 7 }, { unit: "days" })).toBe(
      "Sam Ortiz asks for Annual leave, 3–7 March (7 days).",
    );
    expect(await worded({ days: 7 })).toBe(
      "Sam Ortiz asks for Annual leave, 3–7 March (7 days).",
    );
  });

  it("counts in weeks in what the Worker is told, too", async () => {
    const { users } = fga(team);
    const told = await timeOffNotifications(
      event("added", {
        by: priya,
        timeOff: { state: "recorded", days: 14 },
        typeName: "Paternity leave",
        unit: "weeks",
      }),
      users,
    );
    expect(told.map(({ body }) => body)).toEqual([
      "Priya Shah recorded Paternity leave for you, 3–7 March (2 weeks).",
    ]);
  });

  it.each([
    [15, "(15 calendar days)"],
    [1, "(1 calendar day)"],
  ])("counts %d of leave in calendar days as %s", async (days, count) => {
    expect(
      await worded(
        { days, minutes: 2400 },
        { typeName: "Marriage leave", unit: "calendarDays" },
      ),
    ).toBe(`Sam Ortiz asks for Marriage leave, 3–7 March ${count}.`);
  });

  it("gives no count in a unit it doesn't know, never calling it Working days", async () => {
    expect(await worded({ days: 14, minutes: 6300 }, { unit: "other" })).toBe(
      "Sam Ortiz asks for Annual leave, 3–7 March.",
    );
  });

  it.each([
    ["approved", 15, "(15 calendar days)"],
    ["declined", 1, "(1 calendar day)"],
  ])(
    "counts calendar days in a decision, too: %s, %d",
    async (state, days, count) => {
      const { users } = fga(team);
      const told = await timeOffNotifications(
        event("changed", {
          by: priya,
          timeOff: { state, days },
          before: { state: "requested" },
          typeName: "Marriage leave",
          unit: "calendarDays",
        }),
        users,
      );
      expect(told.map(({ body }) => body)).toEqual([
        `Priya Shah ${state} your Marriage leave, 3–7 March ${count}.`,
      ]);
    },
  );

  it.each(["weeks", "days", "hours", undefined] as const)(
    "gives no count in a decision on leave in any other unit: %s",
    async (unit) => {
      const { users } = fga(team);
      const told = await timeOffNotifications(
        event("changed", {
          by: priya,
          timeOff: { state: "approved", days: 14, minutes: 2250 },
          before: { state: "requested" },
          unit,
        }),
        users,
      );
      expect(told.map(({ body }) => body)).toEqual([
        "Priya Shah approved your Annual leave, 3–7 March.",
      ]);
    },
  );

  it.each([
    [2250, "(37h 30m)"],
    [240, "(4h)"],
    [45, "(45m)"],
    [4459, "(74h 19m)"],
  ])("counts %d minutes of a Type in hours as %s", async (minutes, count) => {
    expect(await worded({ days: 5, minutes }, { unit: "hours" })).toBe(
      `Sam Ortiz asks for Annual leave, 3–7 March ${count}.`,
    );
  });

  it("counts in hours in what the Worker is told, too", async () => {
    const { users } = fga(team);
    const told = await timeOffNotifications(
      event("changed", {
        by: priya,
        timeOff: { state: "requested", days: 3, minutes: 1350 },
        before: { lastDay: "2027-03-09" },
        unit: "hours",
      }),
      users,
    );
    expect(told.map(({ body }) => body)).toEqual([
      "Priya Shah corrected your Annual leave, now 3–7 March (22h 30m).",
    ]);
  });

  it("counts Working days when the unit is days, though the Event carries minutes", async () => {
    expect(await worded({ days: 5, minutes: 2400 }, { unit: "days" })).toBe(
      "Sam Ortiz asks for Annual leave, 3–7 March (5 days).",
    );
    expect(await worded({ days: 5, minutes: 2400 })).toBe(
      "Sam Ortiz asks for Annual leave, 3–7 March (5 days).",
    );
  });

  it("counts nothing of Open Absence in hours, whose minutes are null", async () => {
    expect(
      await worded(
        { lastDay: null, days: null, minutes: null },
        { unit: "hours" },
      ),
    ).toBe("Sam Ortiz asks for Annual leave, from 3 March.");
  });

  it("calls it Time off when the Event names no Type", async () => {
    expect(await worded({}, { typeName: null })).toBe(
      "Sam Ortiz asks for time off, 3–7 March (5 days).",
    );
  });
});

describe("FGA's silence", () => {
  it("throws, so the Event is retried, never telling nobody", async () => {
    const users: UserLister = {
      usersOf: () => Promise.reject(new FgaUnavailable("down")),
    };

    await expect(timeOffNotifications(event("added"), users)).rejects.toThrow(
      FgaUnavailable,
    );
  });

  it("on who covers the Worker throws, never taken as nobody and telling Administrators", async () => {
    const { users: answering } = fga({
      ...team,
      [`account_approver worker:${workerId}`]: [],
    });
    const users: UserLister = {
      usersOf: (object, relation) =>
        relation === "covered_by_hr"
          ? Promise.reject(new FgaUnavailable("down"))
          : answering.usersOf(object, relation),
    };

    await expect(timeOffNotifications(event("added"), users)).rejects.toThrow(
      FgaUnavailable,
    );
  });
});
