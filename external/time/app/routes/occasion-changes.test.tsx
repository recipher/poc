import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { Grants } from "@poc/fga/testing";
import { beforeAll, describe, expect, it } from "vitest";

import type { OccasionCase } from "../lib/cases";
import { shortDayText } from "../lib/days";
import type { OccasionSetting, TypeSettings } from "../lib/policies";
import { contextOf, renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { ownerGrants, toolFixtures, type Worker } from "../test/tool-fixtures";
import { action as myTimeAction } from "./my-time";
import { action as teamWorkerAction } from "./team-worker-time-off";

// Changing what leave is for, an Occasion's Case, or its date (ADR 0103) on
// My time off and Team, neither of which ever says "Occasion" or "Case", and
// approving stopped once where it changed. Each case takes its own Worker.

const team = await toolFixtures();
const { time, policies, approver } = team;
const today = "2026-06-15";
const date = "2026-07-01";

const aCase = (
  name: string,
  rest: Partial<OccasionCase> = {},
): OccasionCase => ({
  name,
  allowance: 3,
  deadline: null,
  mostBlocks: null,
  ...rest,
});
const cases = [
  aCase("Marriage", { allowance: 10 }),
  aCase("Death of a parent", {
    allowance: 1,
    deadline: { by: "start", count: 4, unit: "weeks" },
  }),
];
const byCase = (setting: Partial<OccasionSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { cases },
    ...setting,
  },
});

let family: string;

beforeAll(async () => {
  family = (await team.offered("Family leave", "leave", byCase())).id;
});

const asOwner = (worker: Worker) => ({
  email: worker.email,
  grants: ownerGrants(worker),
  policies,
  timeOff: team.timeOffOf(worker),
  today,
});
const approverGrants = (worker: Worker): Grants => ({
  [`worker:${worker.id}`]: ["can_view", "can_manage_time", "can_decide_time"],
});
const asApprover = (worker: Worker) => ({
  email: "approver@example.com",
  grants: approverGrants(worker),
  policies,
  timeOff: approver,
  today,
});

/** Two days of `typeId` asked for, for a Marriage on `date`. */
const asked = (worker: Worker, typeId = family) =>
  team.added(
    worker,
    {
      typeId,
      firstDay: "2026-07-07",
      lastDay: "2026-07-08",
      newOccasion: { date, caseName: "Marriage" },
    },
    today,
  );
const occasionOf = async (worker: Worker) =>
  (await approver.occasions(worker.id, today))[0]!;

/** Opens the dialog from the card's row, by its button's `label`. */
async function dialogOf(label = "Change") {
  fireEvent.click(
    await screen.findByRole("button", { name: new RegExp(`^${label}: `) }),
  );
  return within(
    await screen.findByRole("dialog", {
      name: label === "Change" ? "Change what it’s for" : "What it’s for",
    }),
  );
}
type Opened = Awaited<ReturnType<typeof dialogOf>>;
const does = (dialog: Opened) =>
  dialog.getByRole("region", { name: "What it does" });
const saysNeither = () =>
  expect(document.body.textContent).not.toMatch(/\bcases?\b|occasion/i);

describe("the dialog", () => {
  it("says what another choice gives, its Deadline and what's over before it's saved, then keeps it with its History", async () => {
    const worker = await team.aWorker();
    await asked(worker);
    renderAt("/my-time-off/2026", time, asOwner(worker));
    const dialog = await dialogOf();
    expect(does(dialog)).toHaveTextContent(/^Gives 10 days\.No last day/);

    await chooseOption(dialog, "What is it for?", "Death of a parent");

    expect(does(dialog)).toHaveTextContent("Gives 1 day, not 10 days.");
    expect(does(dialog)).toHaveTextContent("Start it by 28 Jul 2026.");
    expect(does(dialog)).toHaveTextContent(
      "1 day more than the 1 day given for this.",
    );
    expect(does(dialog)).toHaveTextContent(
      "Time off already here for it stays as it is.",
    );
    expect(await occasionOf(worker)).toMatchObject({ version: 1 });
    saysNeither();
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));

    expect(
      await screen.findByRole("listitem", {
        name: "Death of a parent, 1 Jul 2026",
      }),
    ).toHaveTextContent("1 day over");
    const again = await dialogOf();
    expect(again.getByRole("region", { name: "History" })).toHaveTextContent(
      `Changed from “Marriage” (10 days) to “Death of a parent” (1 day), by ${worker.name}, `,
    );
    saysNeither();
  });

  it("says what a new date makes late, and is opened from Time off too", async () => {
    const worker = await team.aWorker();
    const { id } = await team.added(
      worker,
      {
        typeId: family,
        firstDay: "2026-07-07",
        lastDay: "2026-07-07",
        newOccasion: { date: "2026-06-20", caseName: "Death of a parent" },
      },
      today,
    );
    renderAt(`/team/${worker.id}/2026?timeoff=${id}`, time, asApprover(worker));
    fireEvent.click(
      await screen.findByRole("button", { name: "Change what it’s for" }),
    );
    const dialog = within(
      await screen.findByRole("dialog", { name: "Change what it’s for" }),
    );
    fireEvent.click(dialog.getByLabelText("The day it happens or began"));
    const grid = await screen.findByRole("grid");
    fireEvent.click(within(grid).getByRole("button", { name: / 8th, / }));

    expect(does(dialog)).toHaveTextContent("Start it by 5 Jul 2026.");
    expect(does(dialog)).toHaveTextContent(
      "Starts after 5 Jul 2026, the last day to start it.",
    );
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(async () =>
      expect(await occasionOf(worker)).toMatchObject({
        date: "2026-06-08",
        awaiting: 1,
      }),
    );
    saysNeither();
  });

  it("says why it can only change the date while the Type counts in another unit, or another way", async () => {
    const { id: typeId } = await team.offered("Moved", "leave", byCase());
    const worker = await team.aWorker();
    await asked(worker, typeId);
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      typeId,
      byCase({
        unit: "calendarDays",
        gives: { cases: [cases[0]!] },
      }),
    );
    renderAt("/my-time-off/2026", time, asOwner(worker));
    const dialog = await dialogOf();
    expect(
      dialog.getByText(
        "What it’s for can’t be changed now: it counts in Working days, and Moved now counts in calendar days. To correct it, cancel its time off and enter it again for something new.",
      ),
    ).toBeVisible();
    expect(dialog.queryByLabelText("What is it for?")).toBeNull();
    expect(dialog.getByLabelText("The day it happens or began")).toBeVisible();
    saysNeither();

    cleanup();
    await policies.setPolicyType(id, typeId, {
      approval: true,
      backdating: "unlimited",
      counting: { per: "none" },
    });
    renderAt("/my-time-off/2026", time, asOwner(worker));
    expect(
      (await dialogOf()).getByText(
        "What it’s for can’t be changed now: Moved no longer gives a fresh amount each time.",
      ),
    ).toBeVisible();
    saysNeither();
  });

  it("only gives the History to a Worker once it's Approved, and to anyone while they're Archived", async () => {
    const worker = await team.aWorker();
    const { id } = await asked(worker);
    await team.approved(worker, id, today);
    renderAt("/my-time-off/2026", time, asOwner(worker));
    const dialog = await dialogOf("History");
    expect(
      dialog.getByText(
        "Some of its time off is Approved, so only an Approver can change it.",
      ),
    ).toBeVisible();
    expect(dialog.queryByRole("button", { name: "Save" })).toBeNull();
    saysNeither();

    cleanup();
    renderAt(`/team/${worker.id}/2026`, time, asApprover(worker));
    expect(
      (await dialogOf()).getByRole("button", { name: "Save" }),
    ).toBeVisible();

    cleanup();
    await team.archived(worker);
    renderAt(`/team/${worker.id}/2026`, time, asApprover(worker));
    expect(
      (await dialogOf("History")).getByText(
        "They’re Archived, so nobody can change it.",
      ),
    ).toBeVisible();
  });
});

describe("who's asking", () => {
  const posting = async (
    worker: Worker,
    grants: Grants,
    page: "mine" | "team" = "team",
  ) => {
    const { id } = await occasionOf(worker);
    const args = {
      request: new Request(`http://time.test/team/${worker.id}`, {
        method: "POST",
        body: new URLSearchParams({
          intent: "edit-occasion",
          id,
          occasionDate: "2026-07-02",
        }),
      }),
      params: { workerId: worker.id },
      context: contextOf(time, {
        email: worker.email,
        policies,
        timeOff: approver,
        today,
        grants,
      }),
    };
    return page === "mine"
      ? myTimeAction(args as unknown as Parameters<typeof myTimeAction>[0])
      : teamWorkerAction(
          args as unknown as Parameters<typeof teamWorkerAction>[0],
        );
  };

  it("is asked afresh: the Worker as the Worker on either page, an Approver, and nobody else", async () => {
    const worker = await team.aWorker();
    const { id } = await asked(worker);
    await team.approved(worker, id, today);
    const own: Grants = {
      [`worker:${worker.id}`]: ["can_view", "owner", "can_manage_time"],
    };

    for (const page of ["mine", "team"] as const) {
      expect(await posting(worker, own, page)).toMatchObject({
        data: {
          errors: {
            form: "Some of its time off is Approved, so only an Approver can change it now",
          },
        },
      });
    }
    for (const grants of [
      { [`worker:${worker.id}`]: ["can_view"] },
      { [`worker:${worker.id}`]: ["can_view", "can_manage_time"] },
    ] satisfies Grants[]) {
      await expect(posting(worker, grants)).rejects.toMatchObject({
        init: { status: 403 },
      });
    }
    expect(await occasionOf(worker)).toMatchObject({ date });
    expect(await posting(worker, approverGrants(worker))).toMatchObject({
      ok: true,
    });
    expect(await occasionOf(worker)).toMatchObject({ date: "2026-07-02" });
  });
});

describe("approving", () => {
  const changed = "What this is for has changed. Check it and decide again.";

  it.each(["its card", "the Time off opened"])(
    "is stopped once from %s, which then shows what it's for now",
    async (from) => {
      const worker = await team.aWorker();
      const { id } = await asked(worker);
      const opened = from === "its card" ? "" : `?timeoff=${id}`;
      renderAt(`/team/${worker.id}/2026${opened}`, time, asApprover(worker));
      const place = async () =>
        opened
          ? await screen.findByRole("dialog", { name: "Time off" })
          : await screen.findByRole("region", { name: "To decide" });
      const approve = async () =>
        fireEvent.click(
          within(await place()).getByRole("button", { name: "Approve" }),
        );
      await place();
      const occasion = await occasionOf(worker);
      await team.timeOffOf(worker).editOccasion(
        {
          id: occasion.id,
          workerId: worker.id,
          date: "2026-07-03",
          caseName: "Death of a parent",
        },
        "worker",
      );

      await approve();

      expect(await screen.findByText(changed)).toBeVisible();
      expect(await occasionOf(worker)).toMatchObject({ approved: false });
      await waitFor(async () =>
        expect(await place()).toHaveTextContent(
          `Death of a parent · ${shortDayText("2026-07-03")}`,
        ),
      );
      await approve();
      await waitFor(async () =>
        expect(await occasionOf(worker)).toMatchObject({ approved: true }),
      );
    },
  );

  it("isn't what declining is", async () => {
    const worker = await team.aWorker();
    await asked(worker);
    renderAt(`/team/${worker.id}/2026`, time, asApprover(worker));
    const card = within(
      await screen.findByRole("region", { name: "To decide" }),
    );
    const { id } = await occasionOf(worker);
    await team
      .timeOffOf(worker)
      .editOccasion({ id, workerId: worker.id, date: "2026-07-03" }, "worker");

    fireEvent.click(card.getByRole("button", { name: "Decline" }));
    fireEvent.click(await card.findByRole("button", { name: "Decline it" }));

    await waitFor(async () =>
      expect(await occasionOf(worker)).toMatchObject({ standing: [] }),
    );
  });
});
