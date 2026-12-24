import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import type {
  OccasionAmount,
  OccasionSetting,
  TypeSettings,
} from "../lib/policies";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { ownerGrants, toolFixtures, type Worker } from "../test/tool-fixtures";

// An Occasion's Deadline and most Blocks (ADR 0103) on its card, the form
// and a request's card: shown, never refused. Each case takes its own
// Worker. Each Occasion is dated 15 December 2026, so 4 weeks end on 11
// January 2027.

const team = await toolFixtures();
const { time, policies, approver } = team;
const date = "2026-12-15";
const today = "2026-12-16";

const four = { count: 4, unit: "weeks" } as const;
let startBy: string;
let finishBy: string;
let inBlocks: string;
let injury: string;

beforeAll(async () => {
  const offered = async (
    name: string,
    gives: Partial<OccasionAmount>,
    {
      family = "leave",
      ...setting
    }: Partial<OccasionSetting> & {
      family?: "leave" | "absence";
    } = {},
  ) =>
    (
      await team.offered(name, family, {
        approval: family === "leave",
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 10, deadline: null, mostBlocks: null, ...gives },
          ...setting,
        },
      })
    ).id;
  startBy = await offered("Starting leave", {
    deadline: { by: "start", ...four },
  });
  finishBy = await offered("Finishing leave", {
    deadline: { by: "finish", ...four },
  });
  inBlocks = await offered("Blocks leave", { mostBlocks: 1 });
  injury = await offered(
    "Injury",
    {
      allowance: 3,
      deadline: { by: "finish", count: 1, unit: "weeks" },
    },
    { family: "absence" },
  );
});

const asOwner = (worker: Worker, on = today) => ({
  email: worker.email,
  grants: ownerGrants(worker),
  policies,
  timeOff: team.timeOffOf(worker),
  today: on,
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

/** Leave of `typeId` asked for, for something new, or one already here. */
const asked = (
  worker: Worker,
  typeId: string,
  [firstDay, lastDay = firstDay]: [string, string?],
  occasionId?: string | null,
) =>
  team.added(
    worker,
    {
      typeId,
      firstDay,
      lastDay,
      ...(occasionId ? { occasionId } : { newOccasion: { date } }),
    },
    today,
  );

function opened(url: string, as: ReturnType<typeof asOwner>) {
  cleanup();
  renderAt(url, time, as);
}

/** The only row of the Type `name`'s card. */
const rowOf = async (name: string) =>
  within(
    within(await screen.findByRole("region", { name: "Balances" })).getByRole(
      "listitem",
      { name },
    ),
  ).getByRole("listitem");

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

const counts = (form: ReturnType<typeof within>) =>
  form.getByRole("region", { name: "What it counts" });

const saysNeither = () =>
  expect(document.body.textContent).not.toMatch(/\bcase\b|occasion/i);

describe("a card's row", () => {
  it("gives the Deadline while something is left, which lapses once it's passed", async () => {
    const worker = await team.aWorker();
    await asked(worker, startBy, ["2026-12-17"]);
    await asked(worker, finishBy, ["2026-12-18"]);

    opened("/my-time-off/2026", asOwner(worker));
    expect(await rowOf("Starting leave")).toHaveTextContent(
      "15 Dec 20269 days left1 day awaiting a decision · Start it by 11 Jan 2027",
    );
    expect(await rowOf("Finishing leave")).toHaveTextContent(
      "Take it by 11 Jan 2027",
    );

    opened("/my-time-off/2026", asOwner(worker, "2027-01-12"));
    expect(await rowOf("Starting leave")).toHaveTextContent(
      "9 days lapsed1 day awaiting a decision · Last day to start it was 11 Jan 2027",
    );
    saysNeither();
  });

  it("says what's late, and more Blocks than usual", async () => {
    const worker = await team.aWorker();
    await asked(worker, finishBy, ["2027-01-11", "2027-01-13"]);
    const { occasionId } = await asked(worker, inBlocks, ["2026-12-21"]);
    await asked(worker, inBlocks, ["2026-12-23"], occasionId);

    opened("/my-time-off/2026", asOwner(worker));
    expect(await rowOf("Finishing leave")).toHaveTextContent(
      "2 days after 11 Jan 2027, the last day to take it.",
    );
    expect(await rowOf("Blocks leave")).toHaveTextContent(
      "Taken in 2 Blocks: usually up to 1.",
    );
  });
});

describe("a card's row that takes no more", () => {
  it("gives no Deadline, nor says anything lapsed", async () => {
    const setting = (counting: TypeSettings["counting"]) => ({
      approval: true,
      backdating: "unlimited" as const,
      counting,
    });
    const type = await team.offered(
      "Changed leave",
      "leave",
      setting({
        per: "occasion",
        unit: "days",
        proRate: false,
        gives: {
          allowance: 10,
          deadline: { by: "finish", ...four },
          mostBlocks: null,
        },
      }),
    );
    const worker = await team.aWorker();
    await asked(worker, type.id, ["2026-12-17"]);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(id, type.id, setting({ per: "none" }));

    for (const on of [today, "2027-01-12"]) {
      opened("/my-time-off/2026", asOwner(worker, on));
      const row = await rowOf("Changed leave");
      expect(row).toHaveTextContent("No more can be taken");
      expect(row).not.toHaveTextContent(/lapsed|last day|take it by/i);
    }
  });
});

describe("parental bereavement leave, 2 weeks to finish within 56 weeks", () => {
  it("counts its weeks, then has what's left lapse after the 56th", async () => {
    const type = await team.offered("Parental bereavement leave", "leave", {
      approval: true,
      backdating: "unlimited",
      counting: {
        per: "occasion",
        unit: "weeks",
        proRate: false,
        gives: {
          allowance: 2,
          deadline: { by: "finish", count: 56, unit: "weeks" },
          mostBlocks: 2,
        },
      },
    });
    const worker = await team.aWorker();
    await asked(worker, type.id, ["2026-12-21", "2026-12-27"]);

    // 392 days from 15 December 2026, that day the first.
    opened("/my-time-off/2026", asOwner(worker));
    expect(await rowOf("Parental bereavement leave")).toHaveTextContent(
      /1 week left.*Take it by 10 Jan 2028/,
    );
    opened("/my-time-off/2026", asOwner(worker, "2028-01-11"));
    expect(await rowOf("Parental bereavement leave")).toHaveTextContent(
      /1 week lapsed.*Last day to take it was 10 Jan 2028/,
    );
  });
});

describe("the form", () => {
  it("says when leave is late or makes more Blocks than usual, and still sends it", async () => {
    const worker = await team.aWorker();
    await asked(worker, finishBy, ["2026-12-17"]);
    await asked(worker, inBlocks, ["2026-12-18"]);
    opened("/my-time-off/2027", asOwner(worker));

    const form = await picked(
      "Monday 11 January 2027",
      "Tuesday 12 January 2027",
      "Finishing leave",
    );
    fireEvent.click(form.getByLabelText(/^15 Dec 2026/));
    expect(counts(form)).toHaveTextContent("Leaves 7 days of 10 days.");
    expect(counts(form)).toHaveTextContent(
      "1 day after 11 Jan 2027, the last day to take it.",
    );

    await chooseOption(form, "Type", /^Blocks leave/);
    fireEvent.click(form.getByLabelText(/^15 Dec 2026/));
    expect(counts(form)).toHaveTextContent(
      "Taken in 2 Blocks: usually up to 1.",
    );
    saysNeither();
    fireEvent.click(form.getByRole("button", { name: "Request leave" }));

    await expect
      .poll(async () =>
        (await approver.occasions(worker.id, today))
          .filter(({ typeId }) => typeId === inBlocks)
          .map(({ awaiting }) => awaiting),
      )
      .toEqual([3]);
  });
});

describe("a request's card", () => {
  const boxOf = async (name: RegExp) =>
    within(
      within(
        await screen.findByRole("region", { name: "To decide" }),
      ).getByRole("article", { name }),
    );

  it("puts what's late and more Blocks than usual in its box", async () => {
    const worker = await team.aWorker();
    await asked(worker, startBy, ["2027-01-12"]);
    const { occasionId } = await asked(worker, inBlocks, ["2026-12-21"]);
    await asked(worker, inBlocks, ["2026-12-23"], occasionId);
    opened(`/team/${worker.id}/2026`, asApprover(worker));

    const agrees = { name: "1 thing approving it agrees to" };
    expect(
      (await boxOf(/^Starting leave/)).getByRole("group", agrees),
    ).toHaveTextContent("Starts after 11 Jan 2027, the last day to start it.");
    expect(
      (await boxOf(/^Blocks leave.*23 Dec/)).getByRole("group", agrees),
    ).toHaveTextContent("Taken in 2 Blocks: usually up to 1.");
    saysNeither();
  });

  it("flags nothing in time, though it's for a piece that runs past a day to start by", async () => {
    const worker = await team.aWorker();
    await asked(worker, startBy, ["2027-01-11", "2027-01-13"]);
    opened(`/team/${worker.id}/2026`, asApprover(worker));

    expect(
      (await boxOf(/^Starting leave/)).getByRole("group", {
        name: "Within what they have",
      }),
    ).toHaveTextContent("Left: 10 days → 7 days");
  });
});

describe("Open Absence", () => {
  it("counts its days so far on the card, over and late once they are", async () => {
    const worker = await team.aWorker();
    const added = await team.timeOffOf(worker).addOpenAbsence(
      {
        workerId: worker.id,
        typeId: injury,
        firstDay: date,
        startsAfternoon: false,
        newOccasion: { date },
      },
      today,
    );
    expect(added.ok).toBe(true);

    opened("/my-time-off/2026", asOwner(worker));
    expect(await rowOf("Injury")).toHaveTextContent(
      "1 day left1 day taken · 1 day booked · Take it by 21 Dec 2026",
    );

    // Tuesday 15 to Wednesday 23 December, 7 Working days, 2 past the 21st.
    opened("/my-time-off/2026", asOwner(worker, "2026-12-23"));
    const row = await rowOf("Injury");
    expect(row).toHaveTextContent("4 days over6 days taken · 1 day booked");
    expect(row).toHaveTextContent(
      "2 days after 21 Dec 2026, the last day to take it.",
    );
  });

  it("counts through today in the form, late and all", async () => {
    const worker = await team.aWorker();
    await asked(worker, injury, [date]);
    opened("/my-time-off/2026", asOwner(worker, "2026-12-23"));

    const form = await picked(
      "Friday 18 December 2026",
      "Friday 18 December 2026",
      "Injury",
    );
    fireEvent.click(form.getByLabelText(/^15 Dec 2026/));
    fireEvent.click(
      form.getByRole("checkbox", { name: "I don’t know when I’ll be back" }),
    );

    // Friday 18 to Wednesday 23 December, 4 Working days.
    expect(counts(form)).toHaveTextContent("Uses all 3 days.");
    expect(counts(form)).toHaveTextContent(
      "2 days more than the 3 days given for this.",
    );
    expect(counts(form)).toHaveTextContent(
      "2 days after 21 Dec 2026, the last day to take it.",
    );
  });
});
