import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { useNudges } from "@poc/nudge/react-router";
import type { Country } from "@poc/ui/lib/countries";
import { findToast } from "@poc/ui/testing";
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
import { enterTime } from "../test/time-picker";
import { setUpDay } from "../test/set-up-day.ts";
import { worker } from "../test/worker.ts";

// My timesheet (ADR 0077): who has it, the Week sheet, and recording a
// day on it. Each case takes its own Worker or week.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());

const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const sanne = worker("Sanne Visser");
const inigo = inCountry("ES");
const archived = inCountry("SN");
const switchedOff = inCountry("UY");
const nobody = inCountry("BO");
const kenji = inCountry("JP");

const userOf = (worker: { name: string; email: string }) => ({
  id: `auth0|${worker.email}`,
  name: worker.name,
  email: worker.email,
});

/** The User who owns `worker`'s Worker, and no other, saving their Timesheet. */
const ownerOf = (worker: { id: string; name: string; email: string }) => ({
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
  timesheet: createTimesheetData(
    db,
    userOf(worker),
    memoryPublisher<TimeEvent>(),
  ),
});

async function setTimesheet(country: Country, timesheet: Timesheet) {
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
  const set = await policies.setTimesheet(id, timesheet);
  if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
}

beforeAll(async () => {
  // From today, so nothing of Inigo's is Missing to crowd the Week sheet.
  await setTimesheet("ES", { state: "required", from: "2026-06-15" });
  await setTimesheet("NL", { state: "optional" });
  await setTimesheet("SN", { state: "required", from: "2026-01-05" });
  await setTimesheet("UY", { state: "optional" });
  await setTimesheet("JP", { state: "required", from: "2026-06-08" });
  await createTimesheetData(db, userOf(switchedOff), memoryPublisher()).saveDay(
    {
      workerId: switchedOff.id,
      date: "2026-06-01",
      stretches: [{ start: "09:00", end: "17:00" }],
      notWorked: false,
      version: 0,
    },
    new Date("2026-06-15T10:00:00Z"),
  );
  await setTimesheet("UY", { state: "off" });
  await owner
    .updateTable("workerCopies")
    .set({ archived: true })
    .where("id", "=", archived.id)
    .execute();
});

afterEach(() => {
  vi.useRealTimers();
});

const row = (label: string) =>
  screen.getByRole("row", { name: new RegExp(`^${label}\\b`) });

/** The row for the day named `label` once the open row has saved and closed. */
async function savedRow(label: string) {
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument(),
  );
  return row(label);
}

/** Fills the open row's Stretch at `index` with `start` and `end`. */
function fillStretch(index: number, start: string, end: string) {
  enterTime(screen.getAllByLabelText("Start")[index]!, start);
  enterTime(screen.getAllByLabelText("End")[index]!, end);
}

/** My timesheet's Section in the App header, once the page shows. */
const timesheetShown = () =>
  screen.findByRole("link", { name: "My timesheet", current: "page" });

describe("who has My timesheet", () => {
  it("is a Worker whose Timesheet is Required, in the strip, at /my-timesheet", async () => {
    renderAt("/my-timesheet?week=2026-06-08", data, ownerOf(inigo));

    const strip = await screen.findByRole("navigation", { name: "Sections" });
    const link = within(strip).getByRole("link", { name: "My timesheet" });
    expect(link).toHaveAttribute("href", "/my-timesheet");
    expect(link).toHaveAttribute("aria-current", "page");
    expect(
      screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
    ).toEqual(["Time"]);
    expect(screen.getByRole("main")).toHaveTextContent(
      "Click a day to record when you worked.",
    );
  });

  it("is a Worker whose Timesheet is Optional", async () => {
    renderAt("/my-timesheet", data, ownerOf(sanne));

    expect(await timesheetShown()).toBeInTheDocument();
  });

  it("isn't a Worker whose Timesheet is Off with nothing recorded, who goes to /", async () => {
    renderAt("/my-timesheet", data, {
      ...ownerOf(nobody),
      policies,
      timeOff: createTimeOffData(db, userOf(nobody), memoryPublisher()),
    });

    await waitFor(() => expect(location()).toBe("/my-time-off"));
    expect(
      screen.queryByRole("link", { name: "My timesheet" }),
    ).not.toBeInTheDocument();
  });

  it("is read-only for a Worker whose Timesheet is Off with days recorded", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(switchedOff));

    expect(await screen.findByText("09:00–17:00")).toBeInTheDocument();
    expect(screen.getByText(/read-only/i)).toBeInTheDocument();
    fireEvent.click(row("Tue 2 Jun"));
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });

  it("is read-only for an Archived Worker", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(archived));

    expect(await screen.findByText(/read-only/i)).toBeInTheDocument();
    fireEvent.click(row("Tue 2 Jun"));
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });

  it("listens for Nudges about the Worker", async () => {
    renderAt("/my-timesheet", data, ownerOf(inigo));

    await timesheetShown();
    expect(useNudges).toHaveBeenCalledWith({ kinds: ["worker"], id: inigo.id });
  });
});

describe("the Week sheet", () => {
  it("has a row per day, Monday to Sunday, of the week asked for, or today's", async () => {
    renderAt("/my-timesheet", data, ownerOf(inigo));

    await timesheetShown();
    expect(
      screen
        .getAllByRole("row")
        .slice(1, 8)
        .map((each) => each.querySelector("th")?.textContent),
    ).toEqual([
      "Mon 15 Jun",
      "Tue 16 Jun",
      "Wed 17 Jun",
      "Thu 18 Jun",
      "Fri 19 Jun",
      "Sat 20 Jun",
      "Sun 21 Jun",
    ]);
  });

  it("moves a week back and forward with the arrows", async () => {
    renderAt("/my-timesheet?week=2026-06-10", data, ownerOf(inigo));

    await screen.findByText("Mon 8 Jun");
    fireEvent.click(screen.getByRole("link", { name: "Next week" }));
    await screen.findByText("Mon 15 Jun");
    expect(location()).toBe("/my-timesheet?week=2026-06-15");
    fireEvent.click(screen.getByRole("link", { name: "Previous week" }));
    await screen.findByText("Mon 8 Jun");
    fireEvent.click(screen.getByRole("link", { name: "Previous week" }));
    await screen.findByText("Mon 1 Jun");
  });

  it("shows Time off, Holidays and non-Working days on their rows", async () => {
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
    const timeOff = createTimeOffData(db, userOf(sanne), memoryPublisher());
    for (const [firstDay, lastDay, endsMorning] of [
      ["2026-04-28", "2026-04-28", false],
      ["2026-04-29", "2026-04-29", true],
    ] as const) {
      const result = await timeOff.addTimeOff(
        {
          workerId: sanne.id,
          typeId: added.value.id,
          firstDay,
          lastDay,
          startsAfternoon: false,
          endsMorning,
        },
        "2026-04-01",
      );
      if (!result.ok) throw new Error(result.failure);
    }

    renderAt("/my-timesheet?week=2026-04-27", data, ownerOf(sanne));

    expect(
      await within(
        await screen.findByRole("row", { name: /^Mon 27 Apr/ }),
      ).findByText("Royal Day"),
    ).toBeInTheDocument();
    expect(
      within(row("Tue 28 Apr")).getByText("Annual leave (Requested)"),
    ).toBeInTheDocument();
    expect(
      within(row("Wed 29 Apr")).getByText(
        "Annual leave, morning off (Requested)",
      ),
    ).toBeInTheDocument();
    expect(row("Sat 2 May")).toHaveAttribute("data-working", "false");
    expect(row("Thu 30 Apr")).toHaveAttribute("data-working", "true");
  });
});

describe("the Expected column", () => {
  /** The Total and Expected of the row named `label`, as it shows them. */
  const totalAndExpected = (label: string) => {
    const [, total, expected] = within(row(label)).getAllByRole("cell");
    return [total!.textContent, expected!.textContent];
  };

  it("sits greyed to the right of Total, a Missing day or one to come showing its Expected and no Total", async () => {
    renderAt("/my-timesheet?week=2026-06-15", data, ownerOf(kenji));

    await screen.findByText("Mon 15 Jun");
    expect(
      screen.getAllByRole("columnheader").map((each) => each.textContent),
    ).toEqual(["Day", "Worked", "Total", "Expected"]);
    expect(totalAndExpected("Tue 16 Jun")).toEqual(["", "8h"]);
    expect(totalAndExpected("Sat 20 Jun")).toEqual(["", ""]);
    expect(within(row("Tue 16 Jun")).getAllByRole("cell")[2]).toHaveClass(
      "text-muted-foreground",
    );
    expect(
      within(screen.getByRole("row", { name: /^Total/ })).getAllByRole(
        "cell",
      )[2],
    ).toHaveTextContent("40h");

    fireEvent.click(screen.getByRole("link", { name: "Previous week" }));
    await screen.findByRole("row", { name: /^Wed 10 Jun\b/ });
    expect(totalAndExpected("Wed 10 Jun")).toEqual(["", "8h"]);
  });

  it("is blank on a Holiday", async () => {
    renderAt("/my-timesheet?week=2026-04-27", data, ownerOf(sanne));

    await screen.findByText("Royal Day");
    expect(totalAndExpected("Mon 27 Apr")).toEqual(["", ""]);
    expect(totalAndExpected("Thu 30 Apr")[1]).toBe("8h");
  });

  it("totals a Month's every day in its footer, days to come included", async () => {
    renderAt("/my-timesheet?month=2026-07", data, ownerOf(kenji));

    await screen.findByText("Wed 1 Jul");
    expect(
      within(screen.getByRole("row", { name: /^Total/ })).getAllByRole(
        "cell",
      )[2],
    ).toHaveTextContent("176h");
  });

  it("shows on a read-only Timesheet", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(archived));

    expect(await screen.findByText(/read-only/i)).toBeInTheDocument();
    expect(totalAndExpected("Tue 2 Jun")).toEqual(["", "8h"]);
  });
});

describe("recording a day", () => {
  it("opens a row into time fields, and keeps one Stretch on Save", async () => {
    renderAt("/my-timesheet?week=2026-06-08", data, ownerOf(inigo));

    fireEvent.click(await screen.findByText("Mon 8 Jun"));
    fillStretch(0, "09:00", "17:30");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Save" }),
      ).not.toBeInTheDocument(),
    );
    expect(
      within(row("Mon 8 Jun")).getByText("09:00–17:30"),
    ).toBeInTheDocument();
    expect(within(row("Mon 8 Jun")).getByText("8h 30m")).toBeInTheDocument();
  });

  it("keeps two Stretches, with the Break between them, and totals the week", async () => {
    renderAt("/my-timesheet?week=2026-06-08", data, ownerOf(inigo));

    fireEvent.click(await screen.findByText("Tue 9 Jun"));
    fillStretch(0, "09:00", "12:30");
    fireEvent.click(screen.getByRole("button", { name: "+ Stretch" }));
    fillStretch(1, "13:15", "17:30");
    expect(screen.getByText("45m Break")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const tuesday = await waitFor(() => {
      const found = row("Tue 9 Jun");
      expect(within(found).getByText("13:15–17:30")).toBeInTheDocument();
      return found;
    });
    expect(within(tuesday).getByText("09:00–12:30")).toBeInTheDocument();
    expect(within(tuesday).getByText("45m Break")).toBeInTheDocument();
    expect(within(tuesday).getByText("7h 45m")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /^Total/ })).toHaveTextContent(
      "16h 15m",
    );
  });

  it("keeps a night shift, shown ending (+1)", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(sanne));

    fireEvent.click(await screen.findByText("Wed 3 Jun"));
    fillStretch(0, "22:00", "06:00");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      within(await savedRow("Wed 3 Jun")).getByText("22:00–06:00 (+1)"),
    ).toBeInTheDocument();
    expect(within(row("Wed 3 Jun")).getAllByRole("cell")[1]).toHaveTextContent(
      "8h",
    );
  });

  it("marks a day Not worked", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(sanne));

    fireEvent.click(await screen.findByText("Thu 4 Jun"));
    fireEvent.click(screen.getByRole("button", { name: "Not worked" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      within(await savedRow("Thu 4 Jun")).getByText("Not worked"),
    ).toBeInTheDocument();
  });

  it("opens one row at a time, and Cancel keeps nothing", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(sanne));

    fireEvent.click(await screen.findByText("Fri 5 Jun"));
    fillStretch(0, "09:00", "10:00");
    fireEvent.click(screen.getByText("Sat 6 Jun"));
    expect(screen.getAllByRole("button", { name: "Save" })).toHaveLength(1);
    expect(
      within(row("Sat 6 Jun")).getByLabelText("Start"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("09:00–10:00")).not.toBeInTheDocument();
  });

  it("labels overlapping Stretches while editing, and says why the server refuses one", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(sanne));

    fireEvent.click(await screen.findByText("Mon 1 Jun"));
    fillStretch(0, "09:00", "13:00");
    fireEvent.click(screen.getByRole("button", { name: "+ Stretch" }));
    fillStretch(1, "12:00", "17:00");
    expect(screen.getByText("overlaps")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText(
        "Two Stretches overlap. Change one so they don’t.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("removes a Stretch from the open row", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(sanne));

    fireEvent.click(await screen.findByText("Tue 2 Jun"));
    fireEvent.click(screen.getByRole("button", { name: "+ Stretch" }));
    expect(screen.getAllByLabelText("Start")).toHaveLength(2);
    fireEvent.click(
      screen.getAllByRole("button", { name: "Remove Stretch" })[1]!,
    );
    expect(screen.getAllByLabelText("Start")).toHaveLength(1);
  });

  it("opens a day from the keyboard, going into its form and back to the day, and says it saved", async () => {
    renderAt("/my-timesheet?week=2026-05-25", data, ownerOf(inigo));

    fireEvent.click(await screen.findByRole("button", { name: "Mon 25 May" }));
    await waitFor(() =>
      expect(row("Mon 25 May")).toContainElement(
        document.activeElement as HTMLElement,
      ),
    );
    fillStretch(0, "09:00", "17:30");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await findToast("status")).toHaveTextContent(
      "Saved Mon 25 May 2026",
    );
    await savedRow("Mon 25 May");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Mon 25 May" })).toHaveFocus(),
    );
  });

  it("can't open a day still to come on the device's clock", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 5, 10, 12));
    renderAt("/my-timesheet?week=2026-06-08", data, ownerOf(inigo));

    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Week sheet" }),
      ).toHaveAttribute("data-today", "2026-06-10"),
    );
    fireEvent.click(screen.getByText("Thu 11 Jun"));
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Wed 10 Jun"));
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("can't open a day before the Worker's Start date", async () => {
    renderAt("/my-timesheet?week=2022-10-10", data, ownerOf(inigo));

    fireEvent.click(await screen.findByText("Fri 14 Oct"));
    expect(
      screen.queryByRole("button", { name: "Save" }),
    ).not.toBeInTheDocument();
  });
});

describe("Missing days", () => {
  /** The Missing days listed above the Week sheet. */
  const missing = async () =>
    within(await screen.findByRole("region", { name: "Missing" }))
      .getAllByRole("link")
      .map((link) => link.textContent);

  it("are listed above the Week sheet, each opening its week", async () => {
    renderAt("/my-timesheet", data, ownerOf(kenji));

    expect(await missing()).toEqual([
      "Mon 8 Jun",
      "Tue 9 Jun",
      "Wed 10 Jun",
      "Thu 11 Jun",
      "Fri 12 Jun",
    ]);
    fireEvent.click(
      within(screen.getByRole("region", { name: "Missing" })).getByRole(
        "link",
        { name: "Wed 10 Jun" },
      ),
    );
    await waitFor(() =>
      expect(location()).toBe("/my-timesheet?week=2026-06-08"),
    );
  });

  it("lose a day once it's recorded or marked Not worked", async () => {
    renderAt("/my-timesheet?week=2026-06-08", data, ownerOf(kenji));

    await missing();
    fireEvent.click(within(row("Mon 8 Jun")).getByText("Mon 8 Jun"));
    fillStretch(0, "09:00", "17:00");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await savedRow("Mon 8 Jun");
    fireEvent.click(within(row("Tue 9 Jun")).getByText("Tue 9 Jun"));
    fireEvent.click(screen.getByRole("button", { name: "Not worked" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await savedRow("Tue 9 Jun");

    await waitFor(async () =>
      expect(await missing()).toEqual([
        "Wed 10 Jun",
        "Thu 11 Jun",
        "Fri 12 Jun",
      ]),
    );
  });

  it("aren't listed for a Worker whose Timesheet is Optional", async () => {
    renderAt("/my-timesheet", data, ownerOf(sanne));

    await timesheetShown();
    expect(
      screen.queryByRole("region", { name: "Missing" }),
    ).not.toBeInTheDocument();
  });
});

describe("correcting a day (ADR 0080)", () => {
  // Today is Monday 15 June: Tuesday 2 June's Correction line is long past.
  beforeAll(async () => {
    const saved = await ownerOf(inigo).timesheet.saveDay(
      {
        workerId: inigo.id,
        date: "2026-06-02",
        stretches: [{ start: "09:00", end: "17:00" }],
        notWorked: false,
        version: 0,
      },
      new Date("2026-06-02T18:00:00Z"),
    );
    if (!saved.ok) throw new Error(saved.failure);
  });

  it("says it's changing a recorded day, shows what it says now, and won't save without a reason", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(inigo));

    fireEvent.click(await screen.findByText("Tue 2 Jun"));
    const open = row("Tue 2 Jun");
    expect(
      within(open).getByText("Changing a recorded day"),
    ).toBeInTheDocument();
    expect(within(open).getByText(/It says 09:00–17:00/)).toBeInTheDocument();
    fillStretch(0, "08:00", "17:00");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByText("Say why you’re changing this day."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("saves with a reason, marking the day Changed, with what it said and why on hover", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(inigo));

    fireEvent.click(await screen.findByText("Tue 2 Jun"));
    fillStretch(0, "08:00", "17:00");
    fireEvent.change(screen.getByLabelText("Why"), {
      target: { value: "Came in early" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const tuesday = await savedRow("Tue 2 Jun");
    expect(within(tuesday).getByText("08:00–17:00")).toBeInTheDocument();
    const marker = within(tuesday).getByRole("button", { name: "Changed" });
    fireEvent.focus(marker);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Was 09:00–17:00");
    expect(tooltip).toHaveTextContent("Came in early");
    expect(tooltip).toHaveTextContent(inigo.name);
  });

  it("asks no reason of a first record, however late, nor marks it Changed", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(inigo));

    fireEvent.click(await screen.findByText("Wed 3 Jun"));
    expect(
      screen.queryByText("Changing a recorded day"),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Why")).not.toBeInTheDocument();
    fillStretch(0, "09:00", "17:00");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const wednesday = await savedRow("Wed 3 Jun");
    expect(within(wednesday).getByText("09:00–17:00")).toBeInTheDocument();
    expect(
      within(wednesday).queryByRole("button", { name: "Changed" }),
    ).not.toBeInTheDocument();
  });
});
