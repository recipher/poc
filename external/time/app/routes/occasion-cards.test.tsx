import { memoryPublisher } from "@poc/events/server";
import { administratorGrants } from "@poc/fga/testing";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { createEntitlementsData } from "../data/entitlements.server";
import { createWorkingPatternsData } from "../data/working-patterns.server";
import {
  doesNotCount,
  type OccasionSetting,
  type TypeSettings,
} from "../lib/policies";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { ownerGrants, toolFixtures, type Worker } from "../test/tool-fixtures";

// What's left for each Occasion (ADR 0103) on its card, the form and a
// request's card, none of which ever says "Occasion" or "Case". Each case
// takes its own Worker.

const team = await toolFixtures();
const { time, policies, approver } = team;
const patterns = createWorkingPatternsData(
  team.db,
  team.alice,
  memoryPublisher(),
);
const today = "2026-06-15";

const perOccasion = (setting: Partial<OccasionSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3, deadline: null, mostBlocks: null },
    ...setting,
  },
});

let bereavement: string;
let caring: string;
let marriage: string;
let scaled: string;
let unlimited: string;

beforeAll(async () => {
  const offered = async (name: string, setting?: Partial<OccasionSetting>) =>
    (await team.offered(name, "leave", perOccasion(setting))).id;
  bereavement = await offered("Bereavement leave");
  caring = await offered("Caring leave", {
    unit: "weeks",
    gives: { allowance: 1, deadline: null, mostBlocks: null },
  });
  marriage = await offered("Marriage leave", {
    unit: "calendarDays",
    gives: { allowance: 15, deadline: null, mostBlocks: null },
  });
  scaled = await offered("Scaled leave", { proRate: true });
  unlimited = await offered("Emergency leave", {
    gives: { allowance: null, deadline: null, mostBlocks: null },
  });
});

const asOwner = (worker: Worker) => ({
  email: worker.email,
  grants: ownerGrants(worker),
  policies,
  timeOff: team.timeOffOf(worker),
  today,
});
const asApprover = (worker: Worker) => ({
  email: "approver@example.com",
  grants: {
    [`worker:${worker.id}`]: ["can_view", "can_manage_time", "can_decide_time"],
  } as ReturnType<typeof ownerGrants>,
  policies,
  timeOff: approver,
  today,
});

/** Leave of `typeId` asked for, for something on `date`, or one already here. */
const asked = (
  worker: Worker,
  typeId: string,
  [firstDay, lastDay = firstDay]: [string, string?],
  itsFor: { date: string } | { id: string },
) =>
  team.added(
    worker,
    {
      typeId,
      firstDay,
      lastDay,
      ...("id" in itsFor ? { occasionId: itsFor.id } : { newOccasion: itsFor }),
    },
    today,
  );

/** A pattern of `days` days a week from `from`. */
async function works(worker: Worker, days: number, from: string) {
  const added = await patterns.addPattern(
    {
      workerId: worker.id,
      from,
      weeks: 1,
      minutes: Array.from({ length: 7 }, (_, day) => (day < days ? 480 : 0)),
    },
    today,
  );
  if (!added.ok) throw new Error(`Refused: ${added.failure}`);
}

/** Opens the page at `url` afresh, in place of any before. */
function opened(url: string, as: Parameters<typeof renderAt>[2]) {
  cleanup();
  renderAt(url, time, as);
}

/** The rows of the Type `name`'s card, each its text by date. */
async function rowsOf(name: string) {
  const card = within(
    await screen.findByRole("region", { name: "Balances" }),
  ).getByRole("listitem", { name });
  return within(card)
    .getAllByRole("listitem")
    .map((row) =>
      [...row.querySelectorAll(":scope > :not(button)")]
        .map((part) => part.textContent)
        .join("|"),
    );
}

/** The form, once its days are clicked and `type` chosen. */
async function picked(first: string, last: string, type: string) {
  for (const day of [first, last]) {
    fireEvent.click(
      await screen.findByRole("button", { name: new RegExp(`^${day}`) }),
    );
  }
  const form = within(await screen.findByRole("form", { name: "Time off" }));
  await chooseOption(form, "Type", new RegExp(`^${type}`));
  return form;
}

const saysNeither = () =>
  expect(document.body.textContent).not.toMatch(/\bcase\b|occasion/i);

describe("a Type's card", () => {
  it("has a row for each thing dated in the Leave year with Standing leave, wherever that is, and no total", async () => {
    const worker = await team.aWorker();
    const first = await asked(
      worker,
      bereavement,
      ["2026-06-08", "2026-06-09"],
      { date: "2026-06-05" },
    );
    await team.approved(worker, first.id, today);
    // Dated in 2025, taken in 2026; and dated in 2026, asked for in 2027.
    await asked(worker, bereavement, ["2026-07-06"], { date: "2025-12-31" });
    await asked(worker, bereavement, ["2027-01-04", "2027-01-08"], {
      date: "2026-12-30",
    });
    const declined = await asked(worker, bereavement, ["2026-07-13"], {
      date: "2026-06-10",
    });
    await approver.decideTimeOff(
      {
        id: declined.id,
        workerId: worker.id,
        decision: "declined",
        reason: "",
      },
      today,
    );
    await asked(worker, unlimited, ["2026-07-14"], { date: "2026-07-01" });

    for (const [page, as] of [
      ["/my-time-off", asOwner(worker)],
      [`/team/${worker.id}`, asApprover(worker)],
    ] as const) {
      opened(`${page}/2026`, as);
      expect(await rowsOf("Bereavement leave")).toEqual([
        "5 Jun 20261 day left||2 days taken",
        "30 Dec 20262 days over||5 days awaiting a decision",
      ]);
      expect(await rowsOf("Emergency leave")).toEqual([
        "1 Jul 2026No fixed amount||1 day awaiting a decision",
      ]);
      expect(
        screen.getAllByText("A fresh amount each time").length,
      ).toBeGreaterThan(0);
      saysNeither();
    }

    opened("/my-time-off/2025", asOwner(worker));
    expect(await rowsOf("Bereavement leave")).toEqual([
      "31 Dec 20252 days left||1 day awaiting a decision",
    ]);
  });

  it("says calendar days", async () => {
    const worker = await team.aWorker();
    await works(worker, 3, "2026-01-05");
    await asked(worker, marriage, ["2026-07-06", "2026-07-15"], {
      date: "2026-07-04",
    });
    opened("/my-time-off/2026", asOwner(worker));

    const [row] = await rowsOf("Marriage leave");
    expect(row).toContain("5 calendar days left");
    expect(row).toContain("10 calendar days awaiting");
  });

  it("follows the Working pattern on the date, corrected or not, and never a later one", async () => {
    const worker = await team.aWorker();
    await asked(worker, scaled, ["2026-06-08"], { date: "2026-06-05" });
    const left = async () => {
      opened("/my-time-off/2026", asOwner(worker));
      return (await rowsOf("Scaled leave"))[0];
    };

    expect(await left()).toContain("2 days left");
    await works(worker, 2, "2026-06-08");
    expect(await left()).toContain("2 days left");
    // 6/5 of 3 days is 3.6, up to 4.
    await works(worker, 6, "2026-06-01");
    expect(await left()).toContain("3 days left");
  });
});

describe("the form", () => {
  const counts = (form: ReturnType<typeof within>) =>
    form.getByRole("region", { name: "What it counts" });

  it("says what the days leave of the one chosen, and warns of more without refusing", async () => {
    const worker = await team.aWorker();
    await asked(worker, bereavement, ["2026-07-06"], { date: "2025-05-02" });
    opened("/my-time-off/2026", asOwner(worker));
    const form = await picked(
      "Monday 13 July 2026",
      "Wednesday 15 July 2026",
      "Bereavement leave",
    );
    expect(counts(form)).not.toHaveTextContent(/of 3 days|more than/);

    fireEvent.click(
      form.getByLabelText(/1 day awaiting a decision · 2 days left$/),
    );

    expect(counts(form)).toHaveTextContent("Uses all 3 days.");
    expect(counts(form)).toHaveTextContent(
      "1 day more than the 3 days given for this.",
    );
    expect(form.getByRole("button", { name: "Request leave" })).toBeEnabled();
    saysNeither();
  });

  it("says what something new leaves once it has its day", async () => {
    const worker = await team.aWorker();
    await works(worker, 6, "2020-01-06");
    opened("/my-time-off/2026", asOwner(worker));
    const form = await picked(
      "Monday 13 July 2026",
      "Tuesday 14 July 2026",
      "Scaled leave",
    );
    expect(counts(form)).not.toHaveTextContent("Leaves");

    fireEvent.click(form.getByLabelText("The day it happens or began"));
    fireEvent.click(
      within(await screen.findByRole("grid")).getByRole("button", {
        name: / 15th, /,
      }),
    );

    expect(counts(form)).toHaveTextContent("Leaves 2 days of 4 days.");
  });
});

describe("a request's card", () => {
  const cardOf = async (name: RegExp) =>
    within(await screen.findByRole("region", { name: "To decide" })).getByRole(
      "article",
      { name },
    );

  it("leads with the day, and says what's left before and after, the Worker's others folded", async () => {
    const worker = await team.aWorker();
    await asked(worker, bereavement, ["2026-07-06"], { date: "2024-05-02" });
    const { occasionId } = await asked(worker, bereavement, ["2026-07-07"], {
      date: "2026-06-05",
    });
    await asked(worker, bereavement, ["2026-07-13"], { id: occasionId! });
    opened(`/team/${worker.id}/2026`, asApprover(worker));

    const card = await cardOf(/13 Jul/);

    expect(card).toHaveTextContent(
      /^For what happens or began on 5 Jun 2026Bereavement leave/,
    );
    expect(
      within(card).getByRole("group", { name: "Within what they have" }),
    ).toHaveTextContent("Left: 2 days → 1 day");
    const others = within(card).getByText("1 other of this Type");
    expect(others.closest("details")).not.toHaveAttribute("open");
    expect(others.closest("details")).toHaveTextContent(
      "2 May 2024: 1 day awaiting a decision · 2 days left",
    );
    expect(card).not.toHaveTextContent("Is this new");
    saysNeither();
  });

  it("puts going over in its box, in weeks too", async () => {
    const worker = await team.aWorker();
    await asked(worker, caring, ["2026-07-06", "2026-07-14"], {
      date: "2026-06-05",
    });
    opened(`/team/${worker.id}/2026`, asApprover(worker));

    const box = within(await cardOf(/^Caring leave/)).getByRole("group", {
      name: "1 thing approving it agrees to",
    });
    expect(box).toHaveTextContent(
      "2 days more than the 1 week given for this.",
    );
    expect(box).toHaveTextContent("Left: 1 week → 2 days over");
  });

  it("says calendar days, in its box too", async () => {
    const worker = await team.aWorker();
    await asked(worker, marriage, ["2026-07-06", "2026-07-21"], {
      date: "2026-07-04",
    });
    opened(`/team/${worker.id}/2026`, asApprover(worker));

    const card = await cardOf(/^Marriage leave/);
    expect(card).toHaveTextContent("16 calendar days");
    const box = within(card).getByRole("group", {
      name: "1 thing approving it agrees to",
    });
    expect(box).toHaveTextContent(
      "1 calendar day more than the 15 calendar days given for this.",
    );
    expect(box).toHaveTextContent(
      "Left: 15 calendar days → 1 calendar day over",
    );
  });

  it("asks whether one with the same date is the same", async () => {
    const worker = await team.aWorker();
    await asked(worker, bereavement, ["2026-07-06"], { date: "2026-06-05" });
    await asked(worker, bereavement, ["2026-07-13"], { date: "2026-06-05" });
    opened(`/team/${worker.id}/2026`, asApprover(worker));

    const card = await cardOf(/13 Jul/);

    expect(card).toHaveTextContent(
      "Is this new, or more of the one from 5 Jun 2026 (1 day awaiting a decision · 2 days left)? If it’s the same, decline it and ask them to choose that one.",
    );
    expect(card).not.toHaveTextContent("Within what they have");
    expect(card).not.toHaveTextContent("of this Type");
  });
});

describe("a Policy's setting of 2 weeks", () => {
  it("gives 2 weeks on the card, the form and the request's card", async () => {
    const { id } = await team.offered("Bonding leave", "leave", {
      approval: true,
      backdating: "unlimited",
      counting: doesNotCount,
    });
    opened("/policies/default", {
      email: team.alice.email,
      grants: administratorGrants(),
      policies,
      entitlements: createEntitlementsData(
        team.db,
        team.alice,
        memoryPublisher(),
      ),
      today,
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Bonding / }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("radio", { name: /^Per Occasion/ }));
    fireEvent.click(dialog.getByRole("radio", { name: /^Weeks/ }));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Allowance" }), {
      target: { value: "2" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await screen.findByRole("button", {
      name: /^Bonding leave: 2 weeks an Occasion/,
    });

    const worker = await team.aWorker();
    await asked(worker, id, ["2026-07-06", "2026-07-14"], {
      date: "2026-06-05",
    });
    opened("/my-time-off/2026", asOwner(worker));
    expect(await rowsOf("Bonding leave")).toEqual([
      "5 Jun 20265 days left||1 week 2 days awaiting a decision",
    ]);

    const form = await picked(
      "Monday 20 July 2026",
      "Wednesday 22 July 2026",
      "Bonding leave",
    );
    fireEvent.click(form.getByLabelText(/awaiting a decision · 5 days left$/));
    expect(
      form.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Leaves 2 days of 2 weeks.");

    opened(`/team/${worker.id}/2026`, asApprover(worker));
    const card = within(
      await screen.findByRole("region", { name: "To decide" }),
    ).getByRole("article", { name: /^Bonding leave/ });
    expect(
      within(card).getByRole("group", { name: "Within what they have" }),
    ).toHaveTextContent("Left: 2 weeks → 5 days");
  });
});
