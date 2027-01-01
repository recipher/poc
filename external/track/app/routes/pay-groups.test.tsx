import { testDb } from "@poc/db/testing";
import { canViewLegalEntities } from "@poc/fga";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import {
  accountEvent,
  accountRecord,
  legalEntityEvent,
  legalEntityRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import {
  chips,
  fieldsOf,
  linksIn,
  openFilters,
  removeFilter,
  rowsIn,
} from "../test/list.ts";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const administrator = trackDataOf(db);

const ownerGrants = { "account:01KH0000000000000000000AC1": ["owner"] };

const shellOrigin = "https://poc.example";

const acme = accountRecord({ name: "Acme Construction" });
const globex = accountRecord({ name: "Globex" });
const acmeLtd = legalEntityRecord({
  legalName: "Acme Payroll Ltd",
  accountId: acme.id,
});
const globexLtd = legalEntityRecord({
  legalName: "Globex UK Ltd",
  accountId: globex.id,
});
const monthly = payGroupRecord({
  legalEntityId: acmeLtd.id,
  name: "Monthly staff",
  frequency: "monthly",
});
const weekly = payGroupRecord({
  legalEntityId: globexLtd.id,
  name: "Weekly crew",
  frequency: "weekly",
});
const archived = payGroupRecord({
  legalEntityId: acmeLtd.id,
  name: "Old contractors",
  archived: true,
});
await receive(db, accountEvent("Account added", acme));
await receive(db, accountEvent("Account added", globex));
await receive(db, legalEntityEvent("Legal Entity added", acmeLtd));
await receive(db, legalEntityEvent("Legal Entity added", globexLtd));
for (const payGroup of [monthly, weekly, archived]) {
  await receive(db, payGroupEvent("Pay group added", payGroup));
}

async function payRunOf(payGroupId: string, payDate: string) {
  const [, month] = payDate.split("-");
  const schedule = scheduleRecord({
    payGroupId,
    payDate,
    periodFirstDay: `2027-${month}-01`,
    periodLastDay: payDate,
  });
  await receive(db, scheduleEvent(schedule));
  return (await db
    .selectFrom("payRuns")
    .select("id")
    .where("scheduleId", "=", schedule.id)
    .executeTakeFirstOrThrow())!.id;
}

const january = await payRunOf(monthly.id, "2027-01-29");
const february = await payRunOf(monthly.id, "2027-02-26");
const march = await payRunOf(monthly.id, "2027-03-26");
await payRunOf(weekly.id, "2027-01-08");
await payRunOf(archived.id, "2027-01-29");
for (const { id } of (await administrator.readPayRun(january))!.milestones) {
  await administrator.moveMilestone(january, id, { state: "completed" });
}
const [inputs] = (await administrator.readPayRun(march))!.milestones;
await administrator.moveMilestone(march, inputs!.id, {
  state: "blocked",
  reason: "Waiting on inputs",
});

beforeEach(() => {
  // Before the Milestones' planned dates, so none is Overdue.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

const listedRows = async () => (await rowsIn("Pay groups")).map(fieldsOf);

describe("the Pay groups list", () => {
  it("lists the Pay groups with a Pay run, by name, with their Legal Entity, frequency and latest Pay run's status", async () => {
    renderAt("/pay-groups", { db });

    expect(await listedRows()).toEqual([
      ["Monthly staff", "Acme Payroll Ltd", "Monthly", "Blocked"],
      ["Weekly crew", "Globex UK Ltd", "Weekly", "Not started"],
    ]);
  });

  it("shows only the Archived once Show Archived is on, in place of the history entry", async () => {
    renderAt("/pay-groups", { db });
    await listedRows();

    await openFilters();
    fireEvent.click(screen.getByRole("switch", { name: "Show Archived" }));

    await waitFor(async () =>
      expect(await listedRows()).toEqual([
        [
          "Old contractors",
          "Acme Payroll Ltd",
          "Monthly",
          "Not started",
          "Archived",
        ],
      ]),
    );
    expect(location()).toBe("/pay-groups?archived");
    expect(chips()).toEqual(["Archived"]);

    removeFilter("Archived");
    await waitFor(() => expect(location()).toBe("/pay-groups"));
    expect(screen.queryByText("Old contractors")).toBeNull();
  });

  it("names a filter in use that holds no Archived Pay group", async () => {
    renderAt(`/pay-groups?archived&legal-entity=${globexLtd.id}`, { db });

    expect(await screen.findByText("No Pay groups match")).toBeVisible();
    expect(
      screen.getByText("Filters in use: Globex UK Ltd, Archived."),
    ).toBeVisible();
    fireEvent.click(
      within(screen.getByText("No Pay groups match").parentElement!).getByRole(
        "button",
        { name: "Clear filters" },
      ),
    );
    await waitFor(() => expect(location()).toBe("/pay-groups"));
    expect(await listedRows()).toHaveLength(2);
  });

  it("searches by name, as the search says", async () => {
    renderAt("/pay-groups?q=globex", { db });

    expect(await listedRows()).toEqual([
      ["Weekly crew", "Globex UK Ltd", "Weekly", "Not started"],
    ]);
    expect(
      screen.getByRole("searchbox", { name: "Search Pay groups" }),
    ).toHaveValue("globex");
  });

  it("filters by Account", async () => {
    renderAt(`/pay-groups?account=${acme.id}`, { db });
    expect((await listedRows()).map(([name]) => name)).toEqual([
      "Monthly staff",
    ]);
    expect(chips()).toEqual(["Acme Construction"]);
  });

  it("offers no Account filter to a User who sees only one Account", async () => {
    renderAt("/pay-groups", {
      db,
      grants: { [`account:${acme.id}`]: [canViewLegalEntities] },
    });

    expect((await listedRows()).map(([name]) => name)).toEqual([
      "Monthly staff",
    ]);
    await openFilters();
    expect(
      screen.getByRole("combobox", { name: "Legal Entity" }),
    ).toBeVisible();
    expect(screen.queryByRole("combobox", { name: "Account" })).toBeNull();
  });

  it("filters by Legal Entity", async () => {
    renderAt(`/pay-groups?legal-entity=${globexLtd.id}`, { db });
    expect((await listedRows()).map(([name]) => name)).toEqual(["Weekly crew"]);
    expect(chips()).toEqual(["Globex UK Ltd"]);
  });

  it("says when nothing matches", async () => {
    renderAt("/pay-groups?q=nothing", { db });

    expect(await screen.findByText("No Pay groups match")).toBeVisible();
    expect(screen.getByText("You searched for “nothing”.")).toBeVisible();
  });

  it("shows anyone but an Administrator no Pay groups yet, and no filters", async () => {
    renderAt("/pay-groups", { db, grants: ownerGrants });

    expect(await screen.findByText("No Pay groups yet")).toBeVisible();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("region", { name: "Pay groups" })).toBeNull();
  });
});

describe("a Pay group's page", () => {
  it("heads it with its name, linking to it and its Legal Entity in Entities and its Account in Account", async () => {
    renderAt(`/pay-groups/${monthly.id}`, { db, shellOrigin });

    const header = (
      await screen.findByRole("heading", { level: 2, name: "Monthly staff" })
    ).closest("header")!;
    expect(
      within(header).getByRole("link", { name: "Acme Payroll Ltd" }),
    ).toHaveAttribute("href", `${shellOrigin}/entities/entities/${acmeLtd.id}`);
    expect(
      within(header).getByRole("link", { name: "Acme Construction" }),
    ).toHaveAttribute("href", `${shellOrigin}/account/accounts/${acme.id}`);
    expect(
      within(header).getByRole("link", { name: "Schedule in Entities" }),
    ).toHaveAttribute(
      "href",
      `${shellOrigin}/entities/schedules/${monthly.id}`,
    );
  });

  it("lists its Pay runs, active by Pay date ascending, then historical descending", async () => {
    renderAt(`/pay-groups/${monthly.id}`, { db });

    const list = await screen.findByRole("list", {
      name: "Pay runs of Monthly staff",
    });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) =>
          [...item.querySelectorAll("[data-field]")].map(
            (field) => field.textContent,
          ),
        ),
    ).toEqual([
      [
        "Regular",
        "26 Feb 2027",
        "Not started",
        "Next: Inputs due, 18 Jan 2027",
      ],
      ["Regular", "26 Mar 2027", "Blocked", "Next: Inputs due, 18 Jan 2027"],
      ["Regular", "29 Jan 2027", "Completed"],
    ]);
  });

  it("opens a Pay run with the list beside it kept to the Pay group", async () => {
    renderAt(`/pay-groups/${monthly.id}`, { db });

    const list = await screen.findByRole("list", {
      name: "Pay runs of Monthly staff",
    });
    fireEvent.click(within(list).getAllByRole("link")[2]!);

    const payRuns = await linksIn("Pay runs");
    expect(location()).toBe(
      `/pay-runs/${january}?pay-group=${monthly.id}&view=all`,
    );
    expect(payRuns.map((link) => link.getAttribute("href"))).toEqual(
      [february, march, january].map(
        (id) => `/pay-runs/${id}?pay-group=${monthly.id}&view=all`,
      ),
    );
    expect(
      screen.getByRole("link", { name: "Back to Monthly staff" }),
    ).toHaveAttribute("href", `/pay-groups/${monthly.id}`);
  });

  it("is not found for a Pay group Track holds no Pay run of", async () => {
    renderAt(`/pay-groups/${testId("P")}`, { db });
    expect(
      await screen.findByRole("heading", { name: "Pay group not found" }),
    ).toBeVisible();
  });

  it("is not found to anyone but an Administrator", async () => {
    renderAt(`/pay-groups/${monthly.id}`, { db, grants: ownerGrants });
    expect(
      await screen.findByRole("heading", { name: "Pay group not found" }),
    ).toBeVisible();
  });
});

describe("a Pay run's header", () => {
  it("links to its Legal Entity and Pay group's Schedule in Entities, and its Account in Account", async () => {
    renderAt(`/pay-runs/${february}`, { db, shellOrigin });

    const header = (
      await screen.findByRole("heading", { level: 2, name: "Monthly staff" })
    ).closest("header")!;
    expect(
      within(header).getByRole("link", { name: "Acme Payroll Ltd" }),
    ).toHaveAttribute("href", `${shellOrigin}/entities/entities/${acmeLtd.id}`);
    expect(
      within(header).getByRole("link", { name: "Acme Construction" }),
    ).toHaveAttribute("href", `${shellOrigin}/account/accounts/${acme.id}`);
    expect(
      within(header).getByRole("link", { name: "Monthly staff" }),
    ).toHaveAttribute(
      "href",
      `${shellOrigin}/entities/schedules/${monthly.id}`,
    );
  });
});
