import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import { fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import { noCarryOver } from "../lib/policies";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";
import { worker } from "../test/worker.ts";

// Days drawn by their length, wherever Time off is drawn: the year
// calendar, the Time off dialog, the request form and Team's request card.
// Oliver Bennett, in England, has 7h 30m days until 1 July 2026, then a
// pattern of 8h Mondays, Tuesdays and Thursdays, 4h Wednesdays and no
// Fridays. Annual leave counts in hours, Volunteering in days.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const patterns = createWorkingPatternsData(db, alice, memoryPublisher());

const oliver = worker("Oliver Bennett");
const today = "2026-06-15";

const asOliver = {
  email: oliver.email,
  grants: { [`worker:${oliver.id}`]: ["can_view", "owner"] } as Grants,
  policies,
  timeOff,
  today,
};

/** An Approver of Oliver's. */
const asApprover = {
  email: "approver@example.com",
  grants: {
    [`worker:${oliver.id}`]: [
      "can_view",
      "account_approver",
      "can_manage_time",
      "can_decide_time",
    ],
  } as Grants,
  policies,
  timeOff,
  today,
};

let annual: { id: string };
let volunteering: { id: string };

/** Adds Oliver's Time off, Requested or, given `state`, as that. */
async function add(
  type: { id: string },
  firstDay: string,
  lastDay: string,
  {
    startsAfternoon = false,
    endsMorning = false,
    state,
  }: {
    startsAfternoon?: boolean;
    endsMorning?: boolean;
    state?: "approved";
  } = {},
) {
  const added = await timeOff.addTimeOff(
    {
      workerId: oliver.id,
      typeId: type.id,
      firstDay,
      lastDay,
      startsAfternoon,
      endsMorning,
    },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  if (state) {
    await owner
      .updateTable("timeOff")
      .set({ state })
      .where("id", "=", added.value.id)
      .execute();
  }
  return added.value;
}

beforeAll(async () => {
  const { id: defaultId } = await policies.defaultPolicy();
  for (const [name, settings] of [
    [
      "Annual leave",
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 200 * 60,
          carryOver: noCarryOver,
        },
      },
    ],
    [
      "Volunteering",
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 5, carryOver: noCarryOver },
      },
    ],
  ] as const) {
    const added = await policies.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(`${name} was refused`);
    await policies.setPolicyType(defaultId, added.value.id, settings, setUpDay);
    if (name === "Annual leave") annual = added.value;
    else volunteering = added.value;
  }
  const set = await policies.setStandardDay(defaultId, 450, today);
  if (!set.ok) throw new Error("The Standard day was refused");
  const pattern = await patterns.addPattern(
    {
      workerId: oliver.id,
      from: "2026-07-01",
      weeks: 1,
      minutes: [480, 480, 240, 480, 0, 0, 0],
    },
    today,
  );
  if (!pattern.ok) throw new Error(`Refused: ${pattern.failure}`);
});

/** The calendar's day whose label starts with `day`. */
const dayCell = (day: string) => screen.getByLabelText(new RegExp(`^${day}:`));

/** How much of its cell's height `element` fills, as a percentage. */
const heightOf = (element: Element | null) =>
  (element as HTMLElement | null)?.style.height;

describe("the year calendar", () => {
  it("takes Working days from the Working pattern, faint where it works none, and marks the month it starts", async () => {
    renderAt("/my-time-off/2026", data, asOliver);

    const july = await screen.findByRole("region", { name: "July 2026" });
    expect(
      within(july).getByText("Working pattern changes 1 Jul"),
    ).toBeVisible();
    expect(
      within(screen.getByRole("region", { name: "June 2026" })).queryByText(
        /Working pattern changes/,
      ),
    ).not.toBeInTheDocument();
    const friday = dayCell("Friday 3 July 2026");
    expect(friday).toHaveAccessibleName(
      "Friday 3 July 2026: Not a Working day",
    );
    expect(friday.closest("li")).toHaveClass("day-non-working");
    expect(dayCell("Friday 26 June 2026")).toHaveAccessibleName(
      "Friday 26 June 2026: Working day, 7 hours 30 minutes",
    );
    expect(dayCell("Saturday 4 July 2026")).toHaveAccessibleName(
      "Saturday 4 July 2026: Weekend",
    );
  });
});

describe("each day's cell", () => {
  /** The part of `day`'s cell drawn as `part`, if it's drawn. */
  const partOf = (day: string, part: string) =>
    dayCell(day).querySelector(`[data-part="${part}"]`);

  it("says a Working day's length, and draws each the same whatever it is", async () => {
    renderAt("/my-time-off/2026", data, asOliver);
    await screen.findByRole("region", { name: "July 2026" });

    for (const [day, length] of [
      ["Monday 6 July 2026", "8 hours"],
      ["Wednesday 8 July 2026", "4 hours"],
      ["Monday 22 June 2026", "7 hours 30 minutes"],
    ] as const) {
      const cell = dayCell(day);
      expect(cell).toHaveAccessibleName(`${day}: Working day, ${length}`);
      expect(cell.closest("li")).toHaveAttribute(
        "title",
        `${day}: Working day, ${length}`,
      );
      expect(cell.querySelector("[data-part]")).toBeNull();
    }
  });

  it("has Time off as a strip on the days it counts, half of it for a Half day", async () => {
    // Tuesday 14 July from the afternoon to Monday 20 July at midday: Friday
    // and the weekend count for nothing.
    await add(annual, "2026-07-14", "2026-07-20", {
      startsAfternoon: true,
      endsMorning: true,
      state: "approved",
    });
    renderAt("/my-time-off/2026", data, asOliver);
    await screen.findByRole("region", { name: "July 2026" });

    expect(partOf("Tuesday 14 July 2026", "morning")).toBeNull();
    expect(partOf("Tuesday 14 July 2026", "afternoon")).toHaveClass(
      "right-0",
      "w-1/2",
    );
    // A short day's strip is as tall as a long one's.
    for (const day of ["Wednesday 15 July 2026", "Thursday 16 July 2026"]) {
      expect(partOf(day, "day")).toHaveClass("inset-x-0", "h-2");
    }
    expect(partOf("Monday 20 July 2026", "morning")).toHaveClass(
      "left-0",
      "w-1/2",
    );
    expect(partOf("Monday 20 July 2026", "afternoon")).toBeNull();
    for (const day of [
      "Friday 17 July 2026",
      "Saturday 18 July 2026",
      "Sunday 19 July 2026",
    ]) {
      expect(dayCell(day).querySelector("[data-part]")).toBeNull();
      // Still the Time off's to open.
      expect(dayCell(day)).toHaveAccessibleName(/Annual leave \(Approved\)$/);
    }
  });

  it("has a dashed strip only while the Time off is Requested", async () => {
    await add(volunteering, "2026-07-27", "2026-07-27");
    await add(volunteering, "2026-07-28", "2026-07-28", { state: "approved" });
    renderAt("/my-time-off/2026", data, asOliver);
    await screen.findByRole("region", { name: "July 2026" });

    expect(
      partOf("Monday 27 July 2026", "day")?.querySelector(".border-dashed"),
    ).not.toBeNull();
    expect(
      partOf("Tuesday 28 July 2026", "day")?.querySelector(".border-dashed"),
    ).toBeNull();
  });

  it("is explained in the key", async () => {
    await add(volunteering, "2026-07-30", "2026-07-30");
    renderAt("/my-time-off/2026", data, asOliver);

    const key = await screen.findByRole("region", { name: "Key" });
    for (const line of [
      "Volunteering",
      "Requested: waiting for a decision",
      "Half day: the left half for the morning, the right for the afternoon",
      "Weekend, or a day the Working pattern doesn’t work",
      "Holiday",
      "Closure",
      "Today",
      "Hover a day to see what it is, and how long a Working day is. A Worked Holiday is a Working day.",
    ]) {
      expect(within(key).getByText(line)).toBeVisible();
    }
  });
});

describe("the key", () => {
  const key = async (year: number) => {
    renderAt(`/my-time-off/${year}`, data, asOliver);
    return within(await screen.findByRole("region", { name: "Key" }));
  };

  it("names only the Types drawn in the Leave year", async () => {
    await add(volunteering, "2027-02-01", "2027-02-01");
    const lines = (await key(2027)).getAllByRole("listitem");

    const offered = (await policies.listTypes()).map(({ name }) => name);
    expect(
      lines
        .map(({ textContent }) => textContent)
        .filter((line) => offered.includes(line)),
    ).toEqual(["Volunteering"]);
  });

  it("still says how Requested and Half days look in a Leave year with none", async () => {
    const lines = await key(2028);

    expect(lines.queryByText("Volunteering")).toBeNull();
    expect(lines.getByText(/^Requested: /)).toBeVisible();
    expect(lines.getByText(/^Half day: /)).toBeVisible();
  });
});

describe("the Time off dialog", () => {
  /** Opens Oliver's Time off with `id` on My time off. */
  const opened = async (id: string) => {
    renderAt(`/my-time-off/2026?timeoff=${id}`, data, asOliver);
    return within(
      await screen.findByRole("region", { name: "Opened Time off" }),
    );
  };

  it("says each day's hours in a sentence, and the days it doesn't count", async () => {
    const { id } = await add(annual, "2026-08-24", "2026-09-04");

    const dialog = await opened(id);
    expect(dialog.getByText(/· 48h$/)).toBeVisible();
    expect(
      dialog.getByText(
        "Mon 8h, Tue 8h, Wed 4h, Thu 8h, Tue 8h, Wed 4h, Thu 8h. Not counted: Fri 28 Aug, not a Working day; Mon 31 Aug, Summer Bank Holiday; Fri 4 Sep, not a Working day.",
      ),
    ).toBeVisible();
  });

  it("says a Half day's half", async () => {
    const { id } = await add(annual, "2026-09-14", "2026-09-15", {
      startsAfternoon: true,
    });

    const dialog = await opened(id);
    expect(dialog.getByText(/· 12h$/)).toBeVisible();
    expect(dialog.getByText("Mon 4h (afternoon), Tue 8h.")).toBeVisible();
  });

  it("reads as so many Working days of one length when every day is alike", async () => {
    const { id } = await add(annual, "2026-06-22", "2026-06-28");

    const dialog = await opened(id);
    expect(dialog.getByText(/· 37h 30m$/)).toBeVisible();
    expect(dialog.getByText("5 Working days of 7h 30m.")).toBeVisible();
  });

  it("says each Working day is one, however long, in a days Type", async () => {
    const { id } = await add(volunteering, "2026-07-06", "2026-07-08");

    const dialog = await opened(id);
    expect(dialog.getByText(/· 3 days$/)).toBeVisible();
    expect(
      dialog.getByText(
        "Volunteering counts in days: each Working day is one, however long.",
      ),
    ).toBeVisible();
  });
});

describe("the request form", () => {
  /** Clicks `first` and `last` on the calendar, and gives the form. */
  async function pick(first: string, last: string) {
    await screen.findByRole("region", { name: "July 2026" });
    fireEvent.click(dayCell(first));
    fireEvent.click(dayCell(last));
    return within(
      within(
        await screen.findByRole("dialog", { name: "Request Time off" }),
      ).getByRole("form", { name: "Time off" }),
    );
  }

  it("draws a column per weekday, as tall as the day, with its cost, under what it counts and above what it leaves", async () => {
    renderAt("/my-time-off/2026", data, asOliver);
    const asking = await pick(
      "Monday 5 October 2026",
      "Sunday 18 October 2026",
    );
    await chooseOption(asking, "Type", /^Annual leave/);
    fireEvent.click(asking.getByRole("radio", { name: "From the afternoon" }));

    const counts = asking.getByRole("region", { name: "What it counts" });
    const columns = within(counts).getByRole("list", { name: "Each day" });
    expect(
      within(columns)
        .getAllByRole("listitem")
        .map((column) => column.getAttribute("aria-label")),
    ).toEqual([
      "Mon 5 Oct: 4h (afternoon) of 8h",
      "Tue 6 Oct: 8h of 8h",
      "Wed 7 Oct: 4h of 4h",
      "Thu 8 Oct: 8h of 8h",
      "Fri 9 Oct: not counted, not a Working day",
      "Mon 12 Oct: 8h of 8h",
      "Tue 13 Oct: 8h of 8h",
      "Wed 14 Oct: 4h of 4h",
      "Thu 15 Oct: 8h of 8h",
      "Fri 16 Oct: not counted, not a Working day",
    ]);
    const [monday, , wednesday] = within(columns).getAllByRole("listitem");
    expect(within(monday!).getByText("4h")).toBeVisible();
    expect(heightOf(monday!.querySelector('[data-part="length"]'))).toBe(
      "100%",
    );
    expect(monday!.querySelector('[data-part="afternoon"]')).not.toBeNull();
    expect(heightOf(wednesday!.querySelector('[data-part="length"]'))).toBe(
      "50%",
    );

    const said = within(counts).getByText("Counts");
    expect(said).toHaveTextContent("Counts 52h");
    const leaves = within(counts).getByText(
      // Whatever the Allowance pro-rated by the pattern leaves.
      /^Leaves (\d+h)? ?(\d+m)? of Annual leave in the Leave year to 31 Dec 2026\.$/,
    );
    expect(
      said.compareDocumentPosition(columns) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      columns.compareDocumentPosition(leaves) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("counts each Working day as one in a days Type", async () => {
    renderAt("/my-time-off/2026", data, asOliver);
    const asking = await pick("Monday 5 October 2026", "Friday 9 October 2026");
    await chooseOption(asking, "Type", /^Volunteering/);

    const counts = asking.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent("Counts 4 days");
    expect(
      within(counts)
        .getAllByRole("listitem")
        .map((column) => column.getAttribute("aria-label")),
    ).toEqual([
      "Mon 5 Oct: 1 day of 8h",
      "Tue 6 Oct: 1 day of 8h",
      "Wed 7 Oct: 1 day of 4h",
      "Thu 8 Oct: 1 day of 8h",
      "Fri 9 Oct: not counted, not a Working day",
    ]);
  });
});

describe("Team's request card", () => {
  it("draws the same columns, and says what's left before and after, in hours", async () => {
    await add(annual, "2026-11-02", "2026-11-06");
    renderAt(`/team/${oliver.id}/2026`, data, asApprover);

    const card = within(
      await screen.findByRole("article", {
        name: /^Annual leave, 2 Nov 2026 – 6 Nov 2026$/,
      }),
    );
    expect(card.getByText("28h")).toBeVisible();
    expect(
      card
        .getAllByRole("listitem")
        .map((column) => column.getAttribute("aria-label")),
    ).toEqual([
      "Mon 2 Nov: 8h of 8h",
      "Tue 3 Nov: 8h of 8h",
      "Wed 4 Nov: 4h of 4h",
      "Thu 5 Nov: 8h of 8h",
      "Fri 6 Nov: not counted, not a Working day",
    ]);
    expect(card.getByText(/^Left: \d+h( \d+m)? → \d+h( \d+m)?$/)).toBeVisible();
  });
});
