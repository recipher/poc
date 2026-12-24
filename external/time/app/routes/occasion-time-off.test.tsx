import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { shortDayText } from "../lib/days";
import type { OccasionSetting, TypeSettings } from "../lib/policies";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { ownerGrants, toolFixtures, type Worker } from "../test/tool-fixtures";

// Asking for, recording and deciding leave for an Occasion (ADR 0103) on
// My time off and Team, neither of which ever says "Occasion" or "Case".
// Each case takes its own Worker.

const team = await toolFixtures();
const { time, policies, approver } = team;
const today = "2026-06-15";

const perOccasion = (
  setting: Partial<OccasionSetting> = {},
  approval = true,
): TypeSettings => ({
  approval,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3, deadline: null, mostBlocks: null },
    ...setting,
  },
});

let bereavement: { id: string };
let caring: { id: string };
let marriage: { id: string };

beforeAll(async () => {
  bereavement = await team.offered("Bereavement leave", "leave", perOccasion());
  caring = await team.offered(
    "Caring leave",
    "leave",
    perOccasion({ unit: "weeks" }),
  );
  marriage = await team.offered(
    "Marriage leave",
    "leave",
    perOccasion({
      unit: "calendarDays",
      gives: { allowance: 15, deadline: null, mostBlocks: null },
    }),
  );
  await team.offered("Injury", "absence", perOccasion({}, false));
});

/** The 15th of the month a date picker opens at. */
const thisMonth = new Date();
const fifteenth = `${thisMonth.getFullYear()}-${String(
  thisMonth.getMonth() + 1,
).padStart(2, "0")}-15`;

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

/** Two days of Bereavement leave for something on `date`. */
const asked = (worker: Worker, date: string, firstDay = "2026-07-06") =>
  team.added(
    worker,
    {
      typeId: bereavement.id,
      firstDay,
      lastDay: firstDay,
      newOccasion: { date },
    },
    today,
  );

/** The form, once `button` opens it, with `type` chosen in it. */
async function formOf(button: string, type: string) {
  fireEvent.click(await screen.findByText(button, { selector: "button" }));
  const form = within(await screen.findByRole("form", { name: "Time off" }));
  await chooseOption(form, "Type", new RegExp(`^${type}`));
  return form;
}

/** Clicks a first and a last day on the calendar, for the form it opens. */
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

const dateLabel = "The day it happens or began";

/** Picks the 15th of this month as the day it happens or began. */
async function dated(form: ReturnType<typeof within>) {
  fireEvent.click(form.getByLabelText(dateLabel));
  const grid = await screen.findByRole("grid");
  fireEvent.click(within(grid).getByRole("button", { name: / 15th, / }));
}

const saysNeither = () =>
  expect(document.body.textContent).not.toMatch(/\bcase\b|occasion/i);

describe("the form", () => {
  it("asks only the day when there's nothing of the Type yet, blank, and says who will see it", async () => {
    const worker = await team.aWorker();
    renderAt("/my-time-off/2026", time, asOwner(worker));

    const form = await picked(
      "Monday 6 July 2026",
      "Tuesday 7 July 2026",
      "Bereavement leave",
    );

    expect(
      form.queryByText("Is it for something already here?"),
    ).not.toBeInTheDocument();
    expect(form.getByLabelText(dateLabel)).toHaveTextContent("Pick a date");
    expect(
      form.getByText(
        /^All your Approvers will see what this is for and its date\./,
      ),
    ).toBeVisible();
    saysNeither();

    // Left blank, nothing is asked for.
    fireEvent.click(form.getByRole("button", { name: "Request leave" }));
    expect(
      await form.findByText("Give the day it happens or began"),
    ).toBeVisible();
    expect(await approver.occasions(worker.id, today)).toEqual([]);

    await dated(form);
    fireEvent.click(form.getByRole("button", { name: "Request leave" }));
    await waitFor(async () =>
      expect(await approver.occasions(worker.id, today)).toMatchObject([
        { date: fifteenth, awaiting: 2 },
      ]),
    );
  });

  it("lists what's already here by date, what's taken and what's left, nothing chosen, those with nothing Standing too", async () => {
    const worker = await team.aWorker();
    const first = await asked(worker, "2026-05-02");
    await team.approved(worker, first.id, today);
    const second = await asked(worker, "2026-06-03", "2026-07-07");
    await approver.decideTimeOff(
      {
        id: second.id,
        workerId: worker.id,
        decision: "declined",
        reason: "No",
      },
      today,
    );
    renderAt("/my-time-off/2026", time, asOwner(worker));

    const form = await picked(
      "Monday 13 July 2026",
      "Monday 13 July 2026",
      "Bereavement leave",
    );
    const which = within(
      form.getByRole("group", { name: "Is it for something already here?" }),
    );
    expect(
      which
        .getAllByRole("radio")
        .map((radio) => radio.parentElement!.textContent),
    ).toEqual([
      "2 May 20261 day booked · 2 days left",
      "3 Jun 2026None taken · 3 days left",
      "No, something new",
    ]);
    for (const radio of which.getAllByRole("radio")) {
      expect(radio).not.toBeChecked();
    }
    expect(form.queryByLabelText(dateLabel)).not.toBeInTheDocument();
    saysNeither();

    fireEvent.click(form.getByRole("button", { name: "Request leave" }));
    expect(
      await form.findByText(
        "Say which of these it’s for, or that it’s something new",
      ),
    ).toBeVisible();

    fireEvent.click(which.getByLabelText(/^3 Jun 2026/));
    fireEvent.click(form.getByRole("button", { name: "Request leave" }));
    await waitFor(async () =>
      expect(await approver.occasions(worker.id, today)).toMatchObject([
        { booked: 1 },
        { id: second.occasionId, awaiting: 1 },
      ]),
    );
  });

  it("points out one with the same date, and allows it", async () => {
    const worker = await team.aWorker();
    await asked(worker, fifteenth);
    renderAt("/my-time-off/2026", time, asOwner(worker));
    const form = await picked(
      "Monday 13 July 2026",
      "Monday 13 July 2026",
      "Bereavement leave",
    );
    fireEvent.click(form.getByLabelText("No, something new"));
    const same = "There’s already one with the same date. Is this another?";
    expect(form.queryByText(same)).not.toBeInTheDocument();

    await dated(form);

    expect(await form.findByText(same)).toBeVisible();
    fireEvent.click(form.getByRole("button", { name: "Request leave" }));
    await waitFor(async () =>
      expect(await approver.occasions(worker.id, today)).toHaveLength(2),
    );
  });

  it("counts every calendar day in weeks, offering no Half days", async () => {
    const worker = await team.aWorker();
    renderAt("/my-time-off/2026", time, asOwner(worker));

    const form = await picked(
      "Monday 6 July 2026",
      "Sunday 12 July 2026",
      "Caring leave",
    );

    expect(form.getByLabelText("Weeks")).toBeVisible();
    expect(form.queryByLabelText("From the afternoon")).toBeNull();
    expect(
      form.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent("Counts 1 week, weekends and Holidays included");
  });

  it("counts every calendar day in calendar days, saying so, offering no Half days", async () => {
    const worker = await team.aWorker();
    renderAt("/my-time-off/2026", time, asOwner(worker));

    const form = await picked(
      "Monday 6 July 2026",
      "Wednesday 22 July 2026",
      "Marriage leave",
    );
    await dated(form);

    expect(form.queryByLabelText("Weeks")).toBeNull();
    expect(form.queryByLabelText("From the afternoon")).toBeNull();
    const counts = form.getByRole("region", { name: "What it counts" });
    expect(counts).toHaveTextContent(
      "Counts 17 calendar days, weekends and Holidays included",
    );
    expect(counts).toHaveTextContent(
      "2 calendar days more than the 15 calendar days given for this.",
    );
  });

  it("allows leave in calendar days over only a weekend", async () => {
    const worker = await team.aWorker();
    renderAt("/my-time-off/2026", time, asOwner(worker));

    const form = await picked(
      "Saturday 11 July 2026",
      "Sunday 12 July 2026",
      "Marriage leave",
    );
    await dated(form);
    fireEvent.click(form.getByRole("button", { name: /^(Request|Ask)/ }));

    await waitFor(async () =>
      expect(await approver.occasions(worker.id, today)).toMatchObject([
        { awaiting: 2 },
      ]),
    );
  });

  it("says who'll see it to an Approver recording it", async () => {
    const worker = await team.aWorker();
    renderAt(`/team/${worker.id}/2026`, time, asApprover(worker));

    const form = await formOf("Record time off", "Injury");

    expect(
      form.getByText(
        `${worker.name} and all their Approvers will see what this is for and its date. Nobody else will.`,
      ),
    ).toBeVisible();
    saysNeither();
  });
});

describe("what's asked for", () => {
  it.each(["My time off", "Team"])(
    "opens on %s with the day it's for and that one's History",
    async (page) => {
      const worker = await team.aWorker();
      const { id } = await asked(worker, "2026-05-02");
      if (page === "Team") {
        renderAt(
          `/team/${worker.id}/2026?timeoff=${id}`,
          time,
          asApprover(worker),
        );
      } else {
        renderAt(`/my-time-off/2026?timeoff=${id}`, time, asOwner(worker));
      }

      const itsFor = within(
        await screen.findByRole("region", { name: "What it’s for" }),
      );
      expect(
        itsFor.getByText("For what happens or began on 2 May 2026"),
      ).toBeVisible();
      expect(
        itsFor.getByText(
          new RegExp(`^Added with the date 2 May 2026, by ${worker.name}, `),
        ),
      ).toBeVisible();
      saysNeither();
    },
  );

  it("says calendar days in what's opened, its History and what new dates would count", async () => {
    const worker = await team.aWorker();
    const { id } = await team.added(
      worker,
      {
        typeId: marriage.id,
        firstDay: "2026-07-06",
        lastDay: "2026-07-20",
        newOccasion: { date: "2026-07-04" },
      },
      today,
    );
    renderAt(`/my-time-off/2026?timeoff=${id}`, time, asOwner(worker));

    expect(
      (await screen.findAllByText(/15 calendar days/)).length,
    ).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/15 days/);
    fireEvent.click(
      await screen.findByRole("button", { name: "Change dates" }),
    );
    expect(screen.queryByText("Half days")).toBeNull();
    expect(document.body.textContent).toMatch(/Counts 15 calendar days/);
    saysNeither();
  });

  it("is a card that leads with the day", async () => {
    const worker = await team.aWorker();
    await asked(worker, "2026-05-02");
    await team.added(
      worker,
      {
        typeId: caring.id,
        firstDay: "2026-08-03",
        lastDay: "2026-08-09",
        newOccasion: { date: "2026-05-03" },
      },
      today,
    );
    renderAt(`/team/${worker.id}/2026`, time, asApprover(worker));

    const cards = await screen.findByRole("region", { name: "To decide" });
    for (const date of ["2026-05-02", "2026-05-03"]) {
      expect(cards).toHaveTextContent(
        `For what happens or began on ${shortDayText(date)}`,
      );
    }
    expect(cards).toHaveTextContent("1 week");
    saysNeither();
  });
});
