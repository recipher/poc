// @vitest-environment node
import {
  type Author,
  type WorkingPatternDetail,
  workingPatternDetailTypes,
  type WorkingPatternEvent,
  timeSource,
} from "@poc/events";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { describe, expect, it } from "vitest";

import { workingPatternNotifications } from "./working-pattern.ts";

const sam = { id: "auth0|sam", name: "Sam Ortiz", email: "Sam@Example.com" };
const priya = {
  id: "auth0|priya",
  name: "Priya Shah",
  email: "priya@example.com",
};
const system = { id: "system", name: "System", email: "" };

const workerId = "01KH00000000000000000000W1";
const patternId = "01KH00000000000000000000P1";
const eventId = "01KH0000000000000000000EP1";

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

/** Sam's four days of 7h 30m from 1 March 2027. */
const fourDays = {
  id: patternId,
  workerId,
  from: "2027-03-01",
  weeks: 1,
  minutes: [450, 450, 450, 450, 0, 0, 0],
};

/** A Working pattern Event, by Priya unless said otherwise. */
function event(
  kind: keyof typeof workingPatternDetailTypes,
  {
    by = priya,
    workingPattern = {},
    before,
    recounted = 2,
  }: {
    by?: Author;
    workingPattern?: Partial<WorkingPatternDetail["workingPattern"]>;
    before?: WorkingPatternDetail["before"];
    recounted?: number;
  } = {},
): WorkingPatternEvent {
  return {
    source: timeSource,
    detailType: workingPatternDetailTypes[kind],
    detail: {
      id: eventId,
      by,
      workingPattern: { ...fourDays, ...workingPattern },
      ...(before ? { before } : {}),
      recounted,
    },
  };
}

const forWorker = {
  app: "time",
  path: "/my-time-off",
  workingPatternId: patternId,
};

describe("a Working pattern Event", () => {
  it("tells the Worker alone of a pattern added for them, opening My time off", async () => {
    const { users, asked } = fga(team);

    expect(await workingPatternNotifications(event("added"), users)).toEqual([
      {
        to: "sam@example.com",
        subject: "Your Working pattern",
        body: "Priya Shah added your Working pattern from 1 March 2027. 2 of your Time off were Recounted.",
        data: forWorker,
      },
    ]);
    expect(asked).toEqual([`owner worker:${workerId}`]);
  });

  it.each([
    [
      "changed",
      { minutes: [480, 480, 480, 480, 0, 0, 0] },
      "Priya Shah changed your Working pattern from 1 March 2027. 2 of your Time off were Recounted.",
    ],
    [
      "removed",
      { ...fourDays },
      "Priya Shah removed your Working pattern from 1 March 2027. 2 of your Time off were Recounted.",
    ],
  ] satisfies [
    "changed" | "removed",
    WorkingPatternDetail["before"],
    string,
  ][])("tells the Worker of their pattern %s", async (kind, before, body) => {
    const { users } = fga(team);

    const told = await workingPatternNotifications(
      event(kind, { before }),
      users,
    );

    expect(told).toEqual([
      {
        to: "sam@example.com",
        subject: "Your Working pattern",
        body,
        data: forWorker,
      },
    ]);
  });

  it("gives the new from date of a pattern moved, and the one it was moved from", async () => {
    const { users } = fga(team);

    const [told] = await workingPatternNotifications(
      event("changed", {
        workingPattern: { from: "2027-04-05" },
        before: { from: "2027-03-01" },
        recounted: 9,
      }),
      users,
    );

    expect(told?.body).toBe(
      "Priya Shah changed your Working pattern, now from 5 April 2027 (was 1 March 2027). 9 of your Time off were Recounted.",
    );
  });

  it.each([
    [1, "1 of your Time off was Recounted"],
    [0, "None of your Time off was Recounted"],
  ])("counts %d Time off Recounted", async (recounted, words) => {
    const { users } = fga(team);

    const [told] = await workingPatternNotifications(
      event("added", { recounted }),
      users,
    );

    expect(told?.body).toBe(
      `Priya Shah added your Working pattern from 1 March 2027. ${words}.`,
    );
  });

  it("gives no Balance figures, nor the pattern's hours", async () => {
    const { users } = fga(team);

    const [told] = await workingPatternNotifications(event("added"), users);

    expect(told?.body).not.toMatch(/\d+h|day|balance|left/i);
  });

  it("never tells the Approver who made the change, nor any other", async () => {
    const { users, asked } = fga({
      ...team,
      [`owner worker:${workerId}`]: ["sam@example.com"],
    });

    const told = await workingPatternNotifications(event("changed"), users);

    expect(told.map(({ to }) => to)).toEqual(["sam@example.com"]);
    expect(asked).not.toContain(`account_approver worker:${workerId}`);
    expect(asked).not.toContain("administrator platform:poc");
  });

  it("tells nobody of a change the Worker made themself, whatever the case of their email", async () => {
    const { users } = fga(team);

    expect(
      await workingPatternNotifications(event("added", { by: sam }), users),
    ).toEqual([]);
  });

  it("tells nobody of System's, asking FGA nothing", async () => {
    const { users, asked } = fga(team);

    expect(
      await workingPatternNotifications(event("added", { by: system }), users),
    ).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("tells a Worker with no User yet under their email, where it waits for them", async () => {
    const { users } = fga({
      [`owner worker:${workerId}`]: ["  New.Starter@Example.com "],
    });

    const told = await workingPatternNotifications(event("added"), users);

    expect(told.map(({ to }) => to)).toEqual(["new.starter@example.com"]);
  });

  it("throws on FGA's silence, so the Event is retried", async () => {
    const users: UserLister = {
      usersOf: async () => {
        throw new FgaUnavailable("down");
      },
    };

    await expect(
      workingPatternNotifications(event("added"), users),
    ).rejects.toThrow(FgaUnavailable);
  });
});
