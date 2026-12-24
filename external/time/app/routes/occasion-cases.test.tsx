import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { memoryPublisher } from "@poc/events/server";
import { beforeAll, describe, expect, it } from "vitest";

import { createEntitlementsData } from "../data/entitlements.server";
import type { OccasionCase } from "../lib/cases";
import { shortDayText } from "../lib/days";
import type { TypeSettings } from "../lib/policies";
import { renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { ownerGrants, toolFixtures, type Worker } from "../test/tool-fixtures";

// Leave for an Occasion with a Case (ADR 0103) on My time off, Team and
// Entitlements: picked in the form, and said wherever the Worker and their
// Approvers see what it's for, never as a "Case" or an "Occasion" on the
// Worker's page. Each case takes its own Worker.

const team = await toolFixtures();
const { db, alice, time, policies, approver } = team;
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const today = "2026-06-15";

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
const byCase = (cases: readonly OccasionCase[]): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: { per: "occasion", unit: "days", proRate: false, gives: { cases } },
});

let family: { id: string };

beforeAll(async () => {
  family = await team.offered(
    "Family leave",
    "leave",
    byCase([
      aCase("Marriage", { allowance: 10 }),
      aCase("Death of a parent"),
      aCase("Birth of a grandchild", { allowance: 1 }),
    ]),
  );
  await team.offered(
    "Moving leave",
    "leave",
    byCase([aCase("Moving home", { allowance: 1 })]),
  );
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

/** A day of Family leave for `caseName` on `date`. */
const asked = (
  worker: Worker,
  caseName: string,
  date: string,
  firstDay = "2026-07-06",
) =>
  team.added(
    worker,
    {
      typeId: family.id,
      firstDay,
      lastDay: firstDay,
      newOccasion: { date, caseName },
    },
    today,
  );

async function formFor(type: string) {
  for (const day of ["Monday 13 July 2026", "Monday 13 July 2026"]) {
    fireEvent.click(
      await screen.findByRole("button", { name: new RegExp(`^${day}`) }),
    );
  }
  const form = within(await screen.findByRole("form", { name: "Time off" }));
  await chooseOption(form, "Type", new RegExp(`^${type}`));
  return form;
}
type Form = Awaited<ReturnType<typeof formFor>>;

async function dated(form: Form) {
  fireEvent.click(form.getByLabelText("The day it happens or began"));
  const grid = await screen.findByRole("grid");
  fireEvent.click(within(grid).getByRole("button", { name: / 15th, / }));
}
const request = (form: Form) =>
  fireEvent.click(form.getByRole("button", { name: "Request leave" }));
const occasionsOf = (worker: Worker) => approver.occasions(worker.id, today);
const saysNeither = () =>
  expect(document.body.textContent).not.toMatch(/\bcases?\b|occasion/i);
const same = "There’s already one with the same date. Is this another?";

describe("the form", () => {
  it("asks what it's for in the Policy's order, nothing picked, and says what that gives", async () => {
    const worker = await team.aWorker();
    renderAt("/my-time-off/2026", time, asOwner(worker));
    const form = await formFor("Family leave");
    const what = form.getByRole("combobox", { name: "What is it for?" });
    expect(what).toHaveTextContent("Choose");
    await dated(form);

    request(form);

    expect(await form.findByText("Say what it’s for")).toBeVisible();
    expect(await occasionsOf(worker)).toEqual([]);
    fireEvent.click(what);
    fireEvent.keyDown(what, { key: "Enter" });
    const list = within(await screen.findByRole("listbox"));
    expect(
      list.getAllByRole("option").map(({ textContent }) => textContent),
    ).toEqual(["Marriage", "Death of a parent", "Birth of a grandchild"]);
    fireEvent.click(list.getByRole("option", { name: "Death of a parent" }));
    expect(
      form.getByRole("region", { name: "What it counts" }),
    ).toHaveTextContent(/2 days/);
    saysNeither();
    request(form);
    await waitFor(async () =>
      expect(await occasionsOf(worker)).toMatchObject([
        { date: fifteenth, setting: { caseName: "Death of a parent" } },
      ]),
    );
  });

  it("picks nothing even from a list of one", async () => {
    const worker = await team.aWorker();
    renderAt("/my-time-off/2026", time, asOwner(worker));

    const form = await formFor("Moving leave");

    expect(
      form.getByRole("combobox", { name: "What is it for?" }),
    ).toHaveTextContent("Choose");
  });

  it("lists what's here by what it's for, and points out one with the same date and the same thing alone", async () => {
    const worker = await team.aWorker();
    await asked(worker, "Marriage", fifteenth);
    renderAt("/my-time-off/2026", time, asOwner(worker));
    const form = await formFor("Family leave");
    expect(
      form.getByLabelText(new RegExp(`^Marriage, ${shortDayText(fifteenth)}`)),
    ).not.toBeChecked();
    fireEvent.click(form.getByLabelText("No, something new"));
    await dated(form);
    expect(form.queryByText(same)).toBeNull();

    await chooseOption(form, "What is it for?", "Death of a parent");
    expect(form.queryByText(same)).toBeNull();
    await chooseOption(form, "What is it for?", "Marriage");

    expect(form.getByText(same)).toBeVisible();
    saysNeither();
  });
});

describe("what it's for", () => {
  it("leads its row, and its Time off when opened, with its History", async () => {
    const worker = await team.aWorker();
    const { id } = await asked(worker, "Marriage", "2026-05-02");
    renderAt(`/my-time-off/2026?timeoff=${id}`, time, asOwner(worker));

    expect(
      await screen.findByRole("listitem", {
        name: "Marriage, 2 May 2026",
        // Behind the Time off opened.
        hidden: true,
      }),
    ).toHaveTextContent(/^Marriage9 days left.*2 May 2026 · 1 day awaiting/);
    const detail = await screen.findByRole("region", {
      name: "What it’s for",
    });
    expect(detail).toHaveTextContent("Marriage · 2 May 2026");
    expect(detail).toHaveTextContent(
      /Added for “Marriage”, with the date 2 May 2026/,
    );
    saysNeither();
  });

  it("leads its request's card, asking if it's more of one for the same thing, whatever its date", async () => {
    const worker = await team.aWorker();
    const first = await asked(worker, "Marriage", "2026-05-02");
    await team.approved(worker, first.id, today);
    const other = await asked(
      worker,
      "Birth of a grandchild",
      "2026-05-09",
      "2026-07-07",
    );
    await team.approved(worker, other.id, today);
    await asked(worker, "Marriage", "2026-05-09", "2026-07-08");
    renderAt(`/team/${worker.id}/2026`, time, asApprover(worker));

    const card = await screen.findByRole("region", { name: "To decide" });
    expect(card).toHaveTextContent("Marriage · 9 May 2026");
    expect(card).toHaveTextContent(
      "Is this new, or more of the one from 2 May 2026 (1 day booked · 9 days left)?",
    );
    expect(card).toHaveTextContent("1 other of this Type");
    expect(card).toHaveTextContent("Birth of a grandchild, 9 May 2026: ");
    // Its date is another's, but not of the same thing.
    expect(card).not.toHaveTextContent(same);
    saysNeither();
  });

  it("is on Entitlements, for Administrators", async () => {
    const worker = await team.aWorker();
    await asked(worker, "Marriage", "2026-05-02");
    cleanup();
    renderAt(`/entitlements?q=${encodeURIComponent(worker.name)}`, time, {
      email: alice.email,
      policies,
      entitlements,
      today,
    });

    fireEvent.click(
      await screen.findByRole("button", {
        name: new RegExp(
          `^Adjust ${worker.name}’s Family leave, Marriage, 2 May 2026`,
        ),
      }),
    );

    expect(
      await screen.findByRole("dialog", {
        name: `Adjust ${worker.name}’s Family leave, Marriage, 2 May 2026`,
      }),
    ).toBeVisible();
  });
});
