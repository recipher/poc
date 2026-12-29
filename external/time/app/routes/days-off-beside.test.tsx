import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { type Counting, noCarryOver } from "../lib/policies";
import { pagesOf } from "../test/occasion-pages";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { toolFixtures, type Worker } from "../test/tool-fixtures";

// Leave in calendar days that stops just short of days off (ADR 0119), as
// the Worker asks for it and as their Approver decides it. Each case takes
// its own Worker.

const team = await toolFixtures();
const today = "2026-06-15";
const { asOwner, asApprover } = pagesOf(team, today);

const perLeaveYear = {
  per: "leaveYear",
  unit: "calendarDays",
  allowance: 30,
  carryOver: noCarryOver,
} as const satisfies Counting;

/** Every way of counting in calendar days, and what new leave of it is for. */
const ways = [
  ["per Leave year", perLeaveYear, {}],
  ["that doesn't count", { per: "none", unit: "calendarDays" }, {}],
  [
    "for an Arrival",
    {
      per: "arrival",
      unit: "calendarDays",
      allowance: 10,
      allowanceForSeveral: null,
      window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
      mostBlocks: null,
    },
    { newArrival: { kind: "birth", children: 1, expectedDate: "2026-08-03" } },
  ],
  [
    "for an Occasion",
    {
      per: "occasion",
      unit: "calendarDays",
      proRate: false,
      gives: { allowance: 10, deadline: null, mostBlocks: null },
    },
    { newOccasion: { date: "2026-08-03" } },
  ],
] as const;

const offered = async (name: string, counting: Counting) =>
  (
    await team.offered(name, "leave", {
      approval: true,
      backdating: "unlimited",
      counting,
    })
  ).id;

/** The form's "What it counts", once `days` are clicked and `type` chosen. */
async function asking(worker: Worker, days: [string, string], type: string) {
  renderAt("/my-time-off/2026", team.time, asOwner(worker));
  for (const day of days) {
    fireEvent.click(
      await screen.findByRole("button", { name: new RegExp(`^${day}`) }),
    );
  }
  const form = within(await screen.findByRole("form", { name: "Time off" }));
  await chooseOption(form, "Type", new RegExp(`^${type}`));
  return form.getByRole("region", { name: "What it counts" });
}

/** The requests of `worker` to decide, as their Approver sees them. */
async function toDecide(worker: Worker) {
  renderAt(`/team/${worker.id}/2026`, team.time, asApprover(worker));
  return screen.findByRole("region", { name: "To decide" });
}

afterEach(cleanup);

describe("leave in calendar days that stops just short of days off", () => {
  it.each(ways)(
    "says so in the form and on the request, %s",
    async (way, counting, itsFor) => {
      const worker = await team.aWorker();
      const type = `Leave ${way}`;
      const typeId = await offered(type, counting);

      expect(
        await asking(
          worker,
          ["Monday 10 August 2026", "Friday 14 August 2026"],
          type,
        ),
      ).toHaveTextContent(
        "Stops short of days you don’t work: Sat 8 Aug and Sun 9 Aug just before it, Sat 15 Aug and Sun 16 Aug just after it.",
      );
      cleanup();

      await team.added(
        worker,
        { typeId, firstDay: "2026-08-10", lastDay: "2026-08-14", ...itsFor },
        today,
      );
      expect(await toDecide(worker)).toHaveTextContent(
        "Stops short of days they don’t work: Sat 8 Aug and Sun 9 Aug just before it, Sat 15 Aug and Sun 16 Aug just after it.",
      );
    },
  );

  it("keeps the days it passes over inside the leave apart from those beside it", async () => {
    const worker = await team.aWorker();
    await offered("Licencia", {
      ...perLeaveYear,
      dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
    });

    const counts = within(
      await asking(
        worker,
        ["Saturday 8 August 2026", "Friday 14 August 2026"],
        "Licencia",
      ),
    );

    expect(counts.getByText(/^Not counted/)).toHaveTextContent(
      /^Not counted: 1 Sunday$/,
    );
    expect(counts.getByText(/^Stops short/)).toHaveTextContent(
      /^Stops short of days you don’t work: Sat 15 Aug and Sun 16 Aug just after it\.$/,
    );
  });

  it("says nothing of leave that takes them in, or in Working days", async () => {
    const [whole, working] = [await team.aWorker(), await team.aWorker()];
    const typeId = await offered("Whole weeks", perLeaveYear);
    const inDays = await offered("Working days", {
      ...perLeaveYear,
      unit: "days",
    });

    expect(
      await asking(
        whole,
        ["Saturday 8 August 2026", "Sunday 16 August 2026"],
        "Whole weeks",
      ),
    ).not.toHaveTextContent("Stops short");
    cleanup();
    expect(
      await asking(
        working,
        ["Monday 10 August 2026", "Friday 14 August 2026"],
        "Working days",
      ),
    ).not.toHaveTextContent("Stops short");
    cleanup();

    await team.added(
      whole,
      { typeId, firstDay: "2026-08-08", lastDay: "2026-08-16" },
      today,
    );
    expect(await toDecide(whole)).not.toHaveTextContent("Stops short");
    cleanup();
    await team.added(
      working,
      { typeId: inDays, firstDay: "2026-08-10", lastDay: "2026-08-14" },
      today,
    );
    expect(await toDecide(working)).not.toHaveTextContent("Stops short");
  });

  it("knows the Holidays beside a request outside the Leave year shown, and beside one starting it", async () => {
    // The Workers' Country has no Holidays of its own but these.
    const holidays = {
      "2025-12-31": 2025,
      "2026-01-01": 2026,
      "2028-12-22": 2028,
    };
    await team.owner
      .insertInto("holidayCountryYears")
      .values(
        Object.entries(holidays).map(([date, year]) => ({
          country: "TO",
          year,
          version: 1,
          holidays: JSON.stringify([{ name: "Feast", date, regions: [] }]),
        })),
      )
      .execute();
    const worker = await team.aWorker();
    const typeId = await offered("Far off", perLeaveYear);

    expect(
      await asking(
        worker,
        ["Friday 2 January 2026", "Friday 2 January 2026"],
        "Far off",
      ),
    ).toHaveTextContent("Wed 31 Dec and Thu 1 Jan just before it");
    cleanup();

    // Tuesday to Thursday, a Holiday on the Friday after.
    await team.added(
      worker,
      { typeId, firstDay: "2028-12-19", lastDay: "2028-12-21" },
      today,
    );
    expect(await toDecide(worker)).toHaveTextContent(
      "Stops short of days they don’t work: Fri 22 Dec to Sun 24 Dec just after it.",
    );
  });

  it("goes by the Working week of the Worker's Country", async () => {
    const worker = await team.aWorker();
    await team.owner
      .updateTable("workerCopies")
      .set({ country: "IL" })
      .where("id", "=", worker.id)
      .execute();
    // Sunday to Thursday, as Holidays keeps it.
    await team.owner
      .insertInto("workingWeekCopies")
      .values({
        id: "01KH0000000000000000000WK1",
        country: "IL",
        days: [1, 2, 3, 4, 7],
        removed: false,
        version: 1,
      })
      .execute();
    const typeId = await offered("Sunday to Thursday", perLeaveYear);

    expect(
      await asking(
        worker,
        ["Sunday 9 August 2026", "Thursday 13 August 2026"],
        "Sunday to Thursday",
      ),
    ).toHaveTextContent(
      "Stops short of days you don’t work: Fri 7 Aug and Sat 8 Aug just before it, Fri 14 Aug and Sat 15 Aug just after it.",
    );
    cleanup();

    await team.added(
      worker,
      { typeId, firstDay: "2026-08-09", lastDay: "2026-08-13" },
      today,
    );
    expect(await toDecide(worker)).toHaveTextContent(
      "Stops short of days they don’t work: Fri 7 Aug and Sat 8 Aug just before it, Fri 14 Aug and Sat 15 Aug just after it.",
    );
  });

  it("says so on the request opened, until it's decided", async () => {
    const worker = await team.aWorker();
    const typeId = await offered("Opened", perLeaveYear);
    const { id } = await team.added(
      worker,
      { typeId, firstDay: "2026-08-11", lastDay: "2026-08-14" },
      today,
    );
    const opened = async () => {
      cleanup();
      renderAt(`/my-time-off/2026?timeoff=${id}`, team.time, asOwner(worker));
      return screen.findByRole("region", { name: "Opened time off" });
    };

    expect(await opened()).toHaveTextContent(
      "Stops short of days you don’t work: Sat 15 Aug and Sun 16 Aug just after it.",
    );

    const decided = await team.approver.decideTimeOff(
      { workerId: worker.id, id, decision: "approved" },
      today,
    );
    expect(decided.ok).toBe(true);
    expect(await opened()).not.toHaveTextContent("Stops short");
  });
});
