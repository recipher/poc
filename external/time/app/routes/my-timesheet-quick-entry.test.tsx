import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import { expectNoToast, findToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver, type Timesheet } from "../lib/policies";
import { location, renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// Quick entry on My timesheet's Week sheet: the Month view, Same as <day>
// and Copy last week. Each case takes its own Worker or week.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());

const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const inigo = inCountry("ES");

const userOf = (worker: { name: string; email: string }) => ({
  id: `auth0|${worker.email}`,
  name: worker.name,
  email: worker.email,
});

const publisher = memoryPublisher<TimeEvent>();
const timesheet = createTimesheetData(db, userOf(inigo), publisher);

/** The User who owns Iñigo's Worker, and no other, saving his Timesheet. */
const asInigo = {
  email: inigo.email,
  grants: { [`worker:${inigo.id}`]: ["can_view", "owner"] } as Grants,
  timesheet,
};

async function setTimesheet(country: Country, setting: Timesheet) {
  const existing = await policies.policyAt({
    country,
    region: null,
    accountId: null,
  });
  const id = existing
    ? existing.id
    : await policies
        .addPolicy({ country, region: null, accountId: null })
        .then((added) => {
          if (!added.ok) throw new Error(`${country} was refused`);
          return added.value.id;
        });
  const set = await policies.setTimesheet(id, setting);
  if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
}

const stretch = (start: string, end: string) => ({ start, end });

async function recorded(
  date: string,
  day: { stretches?: { start: string; end: string }[]; notWorked?: boolean },
) {
  const saved = await timesheet.saveDay(
    {
      workerId: inigo.id,
      date,
      stretches: day.stretches ?? [],
      notWorked: day.notWorked ?? false,
      version: 0,
    },
    new Date("2026-06-15T10:00:00Z"),
  );
  if (!saved.ok) throw new Error(`${date} was refused: ${saved.failure}`);
}

beforeAll(async () => {
  await setTimesheet("ES", { state: "required", from: "2026-01-05" });
});

afterEach(() => {
  vi.useRealTimers();
});

/** The Week sheet's row for the day named `label`, such as "Mon 8 Jun". */
const row = (label: string) =>
  screen.getByRole("row", { name: new RegExp(`^${label}\\b`) });

describe("the Month view", () => {
  it("shows every day of the month with its totals, and the month's", async () => {
    await recorded("2026-03-02", { stretches: [stretch("09:00", "17:00")] });
    await recorded("2026-03-31", { stretches: [stretch("09:00", "12:30")] });

    renderAt("/my-timesheet?month=2026-03", data, asInigo);

    expect(
      await screen.findByRole("heading", { name: "March 2026" }),
    ).toBeInTheDocument();
    const days = screen
      .getAllByRole("row")
      .map((each) => each.querySelector("th")?.textContent)
      .filter((label) => label !== "Day" && label !== "Total");
    expect(days).toHaveLength(31);
    expect(days[0]).toBe("Sun 1 Mar");
    expect(days[30]).toBe("Tue 31 Mar");
    expect(within(row("Mon 2 Mar")).getAllByRole("cell")[1]).toHaveTextContent(
      "8h",
    );
    expect(within(row("Tue 31 Mar")).getByText("3h 30m")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /^Total/ })).toHaveTextContent(
      "11h 30m",
    );
  });

  it("moves a month back and forward with the arrows", async () => {
    renderAt("/my-timesheet?month=2026-03", data, asInigo);

    await screen.findByRole("heading", { name: "March 2026" });
    fireEvent.click(screen.getByRole("link", { name: "Next month" }));
    await screen.findByRole("heading", { name: "April 2026" });
    expect(location()).toBe("/my-timesheet?month=2026-04");
    fireEvent.click(screen.getByRole("link", { name: "Previous month" }));
    await screen.findByRole("heading", { name: "March 2026" });
    fireEvent.click(screen.getByRole("link", { name: "Previous month" }));
    await screen.findByRole("heading", { name: "February 2026" });
  });

  it("switches between the Week and the Month the shown days are in", async () => {
    renderAt("/my-timesheet?week=2026-03-30", data, asInigo);

    await within(
      await screen.findByRole("region", { name: "Week sheet" }),
    ).findByText("Mon 30 Mar");
    fireEvent.click(screen.getByRole("link", { name: "Month" }));
    await screen.findByRole("heading", { name: "March 2026" });
    expect(location()).toBe("/my-timesheet?month=2026-03");
    fireEvent.click(screen.getByRole("link", { name: "Week" }));
    await within(
      await screen.findByRole("region", { name: "Week sheet" }),
    ).findByText("Mon 23 Feb");
    expect(location()).toBe("/my-timesheet?week=2026-02-23");
  });
});

describe("Same as <day>", () => {
  it("copies the latest recorded day before an empty day onto it in one click", async () => {
    await recorded("2026-05-25", {
      stretches: [stretch("09:00", "13:00"), stretch("14:00", "18:00")],
    });
    renderAt("/my-timesheet?week=2026-05-25", data, asInigo);

    await screen.findByText("Mon 25 May");
    expect(
      within(row("Mon 25 May")).queryByRole("button", { name: /^Same as/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(row("Wed 27 May")).getByRole("button", {
        name: "Same as Mon 25 May",
      }),
    );

    await waitFor(() =>
      expect(
        within(row("Wed 27 May")).getByText("14:00–18:00"),
      ).toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
    expect(
      within(row("Tue 26 May")).getByRole("button", {
        name: "Same as Mon 25 May",
      }),
    ).toBeInTheDocument();
  });

  it("copies Not worked", async () => {
    await recorded("2026-05-18", { notWorked: true });
    renderAt("/my-timesheet?week=2026-05-18", data, asInigo);

    fireEvent.click(
      within(await screen.findByRole("row", { name: /^Tue 19 May/ })).getByRole(
        "button",
        { name: "Same as Mon 18 May" },
      ),
    );

    await waitFor(() =>
      expect(within(row("Tue 19 May")).getByText("Not worked")).toBeVisible(),
    );
  });

  it("isn't offered on a day all taken by Time off, but is on a Half day", async () => {
    const added = await policies.addType({
      name: "Annual leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Annual leave was refused");
    const { id: defaultId } = await policies.defaultPolicy();
    await policies.setPolicyType(
      defaultId,
      added.value.id,
      {
        approval: true,
        backdating: "unlimited",
        counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
      },
      setUpDay,
    );
    const timeOff = createTimeOffData(db, userOf(inigo), memoryPublisher());
    for (const [day, endsMorning] of [
      ["2026-05-05", false],
      ["2026-05-06", true],
    ] as const) {
      const result = await timeOff.addTimeOff(
        {
          workerId: inigo.id,
          typeId: added.value.id,
          firstDay: day,
          lastDay: day,
          startsAfternoon: false,
          endsMorning,
        },
        "2026-05-01",
      );
      if (!result.ok) throw new Error(result.failure);
    }
    await recorded("2026-05-04", { stretches: [stretch("09:00", "17:00")] });
    renderAt("/my-timesheet?week=2026-05-04", data, asInigo);

    await screen.findByText("Mon 4 May");
    expect(
      within(row("Tue 5 May")).queryByRole("button", { name: /^Same as/ }),
    ).not.toBeInTheDocument();
    expect(
      within(row("Wed 6 May")).getByRole("button", {
        name: "Same as Mon 4 May",
      }),
    ).toBeInTheDocument();
  });

  it("isn't offered on a day still to come on the device's clock", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 13, 12));
    await recorded("2026-05-11", { stretches: [stretch("09:00", "17:00")] });
    renderAt("/my-timesheet?week=2026-05-11", data, asInigo);

    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Week sheet" }),
      ).toHaveAttribute("data-today", "2026-05-13"),
    );
    expect(
      within(row("Wed 13 May")).getByRole("button", { name: /^Same as/ }),
    ).toBeInTheDocument();
    expect(
      within(row("Thu 14 May")).queryByRole("button", { name: /^Same as/ }),
    ).not.toBeInTheDocument();
  });
});

describe("Copy last week", () => {
  it("fills the shown week's empty days from the week before, keeping recorded ones", async () => {
    await recorded("2026-04-06", { stretches: [stretch("09:00", "17:00")] });
    await recorded("2026-04-07", { stretches: [stretch("08:00", "16:00")] });
    await recorded("2026-04-08", { notWorked: true });
    await recorded("2026-04-14", { stretches: [stretch("10:00", "14:00")] });
    publisher.published.length = 0;
    renderAt("/my-timesheet?week=2026-04-13", data, asInigo);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Copy last week into empty days",
      }),
    );

    await waitFor(() =>
      expect(
        within(row("Mon 13 Apr")).getByText("09:00–17:00"),
      ).toBeInTheDocument(),
    );
    expect(
      within(row("Tue 14 Apr")).getByText("10:00–14:00"),
    ).toBeInTheDocument();
    expect(within(row("Wed 15 Apr")).getByText("Not worked")).toBeVisible();
    expect(await findToast("status")).toHaveTextContent(
      "Filled the empty days from last week",
    );
    expect(publisher.published).toHaveLength(2);
  });

  it("says when there's nothing to fill", async () => {
    renderAt("/my-timesheet?week=2026-03-16", data, asInigo);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Copy last week into empty days",
      }),
    );

    expect(
      await screen.findByText("No empty days to fill from last week."),
    ).toBeVisible();
    await expectNoToast();
  });

  it("isn't offered in the Month view", async () => {
    renderAt("/my-timesheet?month=2026-03", data, asInigo);

    await screen.findByRole("heading", { name: "March 2026" });
    expect(
      screen.queryByRole("button", { name: "Copy last week into empty days" }),
    ).not.toBeInTheDocument();
  });
});
