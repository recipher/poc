import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { type Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Country } from "@poc/ui/lib/countries";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import { location, renderAt as renderPage } from "../test/render";

// Team's list says who's behind with their Timesheet (ADR 0076): each Worker's
// Missing days in the last 4 weeks, "N missing", and a filter counting
// them across every Worker the User manages, never their own. On Monday
// 15 June 2026, Spain and Japan Required from Monday 8 June: that week's
// five Working days are Missing for Íñigo and Kenji, unless recorded.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const timesheet = createTimesheetData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
const inigo = worker("Íñigo Fernández");
const kenji = worker("Kenji Watanabe");
const sanne = worker("Sanne Visser");

/** Renders the page at `url` with Time's Policies, Time off and Timesheets. */
const renderAt = (...[url, data, options]: Parameters<typeof renderPage>) =>
  renderPage(url, data, { policies, timeOff, timesheet, ...options });

/** Each of `ids` granted `relations`. */
const on = (ids: readonly string[], relations: readonly string[]): Grants =>
  Object.fromEntries(ids.map((id) => [`worker:${id}`, relations]));
const approving = [
  "can_view",
  "account_approver",
  "can_manage_time",
  "can_decide_time",
];
/** An Approver of Íñigo, Kenji and Sanne, and of nobody else. */
const approver = {
  email: "approver@example.com",
  grants: on([inigo.id, kenji.id, sanne.id], approving),
};
/** Kenji, the Owner of his own Worker, and an Approver of Íñigo's. */
const kenjiApprover = {
  email: kenji.email,
  grants: {
    ...on([inigo.id], approving),
    ...on([kenji.id], ["can_view", "can_manage_time", "owner"]),
  },
};

beforeAll(async () => {
  for (const country of ["ES", "JP"] as Country[]) {
    const added = await policies.addPolicy({
      country,
      region: null,
      accountId: null,
    });
    if (!added.ok) throw new Error(`${country}'s Policy was refused`);
    const set = await policies.setTimesheet(added.value.id, {
      state: "required",
      from: "2026-06-08",
    });
    if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
  }
});

/** The list's region, once it shows. */
const shown = async () =>
  within(await screen.findByRole("region", { name: "Team" }));
/** The listed Worker `name`'s row. */
const row = async (name: string) =>
  (await shown()).findByRole("link", { name: new RegExp(name) });
/** The names of the Workers listed, in order. */
const names = async () =>
  (await (await shown()).findAllByRole("link"))
    .map((link) => link.querySelector(".font-medium")?.textContent)
    .filter(Boolean);

describe("Missing days on Team's list", () => {
  it("says how many each Worker has in the last 4 weeks, and how many in all", async () => {
    renderAt("/team", data, approver);

    expect(within(await row(inigo.name)).getByText("5 missing")).toBeVisible();
    expect(within(await row(kenji.name)).getByText("5 missing")).toBeVisible();
    expect(
      within(await row(sanne.name)).queryByText(/missing/),
    ).not.toBeInTheDocument();
    expect(
      (await shown()).getByRole("checkbox", {
        name: "Only with missing days (10)",
      }),
    ).not.toBeChecked();
  });

  it("counts across every Worker, whatever the search", async () => {
    renderAt(`/team?q=${encodeURIComponent(sanne.name)}`, data, approver);

    expect(await names()).toEqual([sanne.name]);
    expect(
      (await shown()).getByRole("checkbox", {
        name: "Only with missing days (10)",
      }),
    ).toBeVisible();
  });

  it("narrows to Workers with Missing days with missing=1, kept on a Worker's link", async () => {
    renderAt("/team", data, approver);

    fireEvent.click(
      (await shown()).getByRole("checkbox", {
        name: /Only with missing days/,
      }),
    );

    await waitFor(() => expect(location()).toBe("/team?missing=1"));
    await waitFor(async () =>
      expect((await names()).sort()).toEqual([inigo.name, kenji.name].sort()),
    );
    expect(await row(kenji.name)).toHaveAttribute(
      "href",
      `/team/${kenji.id}?missing=1`,
    );
    expect(
      (await shown()).getByRole("checkbox", {
        name: /Only with missing days/,
      }),
    ).toBeChecked();
  });

  it("says when no Worker has Missing days", async () => {
    renderAt(
      `/team?missing=1&q=${encodeURIComponent(sanne.name)}`,
      data,
      approver,
    );

    expect(
      await (await shown()).findByText(/No workers with missing days match/),
    ).toBeVisible();
  });

  it("never counts nor filters to the User's own Worker", async () => {
    renderAt("/team?missing=1", data, kenjiApprover);

    expect(await names()).toEqual([inigo.name]);
    expect(
      (await shown()).getByRole("checkbox", {
        name: "Only with missing days (5)",
      }),
    ).toBeChecked();
  });

  it("shows no count on the User's own Worker's row", async () => {
    renderAt("/team", data, kenjiApprover);

    expect(
      within(await row(kenji.name)).queryByText(/missing/),
    ).not.toBeInTheDocument();
  });

  it("counts a day no longer once it's recorded", async () => {
    const saved = await timesheet.saveDay({
      workerId: inigo.id,
      date: "2026-06-08",
      stretches: [{ start: "09:00", end: "17:00" }],
      notWorked: false,
      version: 0,
    });
    if (!saved.ok) throw new Error(saved.failure);

    renderAt("/team", data, approver);

    expect(within(await row(inigo.name)).getByText("4 missing")).toBeVisible();
    expect(
      (await shown()).getByRole("checkbox", {
        name: "Only with missing days (9)",
      }),
    ).toBeVisible();
  });
});
