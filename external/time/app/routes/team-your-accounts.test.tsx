import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import { noCarryOver } from "../lib/policies";
import { chips, removeFilter } from "../test/list";
import { location, renderAt as renderPage } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";
import { worker } from "../test/worker.ts";

// Team at `account=yours`, which Home links to for someone who manages
// Accounts and is on an HR team too (ADR 0108).

const db = await testDb<DB>();
const data = createTimeData(db);
const helen = {
  id: "auth0|helen",
  name: "Helen Ward",
  email: "helenward@recipher.co.uk",
};
const policies = createPoliciesData(db, helen, memoryPublisher());
const timeOff = createTimeOffData(db, helen, memoryPublisher());
const timesheet = createTimesheetData(db, helen, memoryPublisher());

const acme = seededAccount("Acme Construction");
const brightside = seededAccount("Brightside Homes");
const dunmore = seededAccount("Dunmore Estates");
/** Archived here. */
const cobalt = seededAccount("Cobalt Facilities");

const on = (...accounts: string[]) =>
  seededWorkers.filter(
    ({ accountId }) => accountId !== null && accounts.includes(accountId),
  );
/** On Acme, and covered. */
const oliver = worker("Oliver Bennett");
/** Unallocated, and covered. */
const hannah = worker("Hannah Price");
/** On an Account helen doesn't manage, and covered. */
const covered = on(dunmore)[0]!;

const managesTime = (workers: readonly { id: string }[]): Grants =>
  Object.fromEntries(
    workers.map(({ id }) => [
      `worker:${id}`,
      [
        "can_view",
        "can_manage_time",
        "can_decide_time",
        "can_approve_as_workforce_manager",
      ],
    ]),
  );
const covers = managesTime([oliver, hannah, covered]);
const manages = (...accounts: string[]): Grants => ({
  ...managesTime(on(...accounts)),
  ...Object.fromEntries(
    accounts.map((id) => [`account:${id}`, ["can_view", "can_view_workers"]]),
  ),
});
const both = { ...covers, ...manages(acme, brightside, cobalt) };

const renderAt = (url: string, grants: Grants = both) =>
  renderPage(url, data, {
    email: helen.email,
    grants,
    policies,
    timeOff,
    timesheet: {
      ...timesheet,
      missingCounts: async () => ({ [oliver.id]: 2, [hannah.id]: 1 }),
    },
    today: "2026-06-15",
  });

const team = async () =>
  within(await screen.findByRole("region", { name: "Team" }));
const names = async () => {
  const shown = await team();
  await shown.findAllByRole("list", { name: /^(?!Filters)/ });
  return shown
    .getAllByRole("list", { name: /^(?!Filters)/ })
    .flatMap((group) => within(group).getAllByRole("listitem"))
    .map((row) => row.querySelector(".font-medium")!.textContent);
};

beforeAll(async () => {
  await db
    .updateTable("accountCopies")
    .set({ archived: true })
    .where("id", "=", cobalt)
    .execute();
  const annual = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!annual.ok) throw new Error("Annual leave was refused");
  const { id } = await policies.defaultPolicy();
  await policies.setPolicyType(
    id,
    annual.value.id,
    {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    },
    setUpDay,
  );
  for (const workerId of [oliver.id, hannah.id, covered.id]) {
    const added = await timeOff.addTimeOff(
      {
        workerId,
        typeId: annual.value.id,
        firstDay: "2026-07-06",
        lastDay: "2026-07-06",
        startsAfternoon: false,
        endsMorning: false,
      },
      "2026-06-15",
    );
    if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  }
});

describe("Team filtered to your Accounts", () => {
  it("lists every Worker on the Accounts in use you manage, page by page, and nobody only your HR teams cover", async () => {
    renderAt("/team?account=yours");

    const shown = await names();
    fireEvent.click((await team()).getByRole("link", { name: /Next/ }));
    await waitFor(() => expect(location()).toBe("/team?account=yours&page=2"));
    await waitFor(async () => expect(await names()).not.toEqual(shown));
    shown.push(...(await names()));

    expect(shown.sort()).toEqual(
      on(acme, brightside)
        .map(({ name }) => name)
        .sort(),
    );
    expect(shown).toContain(oliver.name);
  });

  it("says so, with a way to clear it, and no Export", async () => {
    renderAt("/team?q=Oliver&account=yours");

    await team();
    expect(chips()).toEqual(["Your Accounts"]);
    expect(
      screen.queryByRole("button", { name: "Export" }),
    ).not.toBeInTheDocument();

    removeFilter("Your Accounts");
    await waitFor(() => expect(location()).toBe("/team?q=Oliver"));
  });

  it("stays while searching, and on a Worker's link", async () => {
    renderAt("/team?account=yours");

    fireEvent.change(
      (await team()).getByRole("searchbox", { name: "Search Workers" }),
      { target: { value: "Oliver Bennett" } },
    );
    await waitFor(() =>
      expect(location()).toBe("/team?account=yours&q=Oliver+Bennett"),
    );
    await waitFor(async () => expect(await names()).toEqual([oliver.name]));
    expect(
      (await team()).getByRole("link", { name: /Oliver Bennett/ }),
    ).toHaveAttribute(
      "href",
      `/team/${oliver.id}?account=yours&q=Oliver+Bennett`,
    );
  });

  it.each([
    ["something to decide", "decide=1"],
    ["Missing days", "missing=1"],
  ])("combines with %s", async (_, only) => {
    renderAt(`/team?account=yours&${only}`);

    expect(await names()).toEqual([oliver.name]);
  });

  it("combines with Archived", async () => {
    const [gone, unmanaged] = [on(brightside)[0]!, covered];
    const archive = (archived: boolean) =>
      db
        .updateTable("workerCopies")
        .set({ archived })
        .where("id", "in", [gone.id, unmanaged.id])
        .execute();
    await archive(true);
    try {
      renderAt("/team?account=yours&archived");

      expect(await names()).toEqual([gone.name]);
    } finally {
      await archive(false);
    }
  });

  it("is of every Account in use for an Administrator, so of no Unallocated Worker", async () => {
    renderAt("/team?account=yours&decide=1", {
      ...covers,
      ...administratorGrants(),
    });

    expect((await names()).sort()).toEqual([oliver.name, covered.name].sort());
  });

  it("matches nobody for someone who manages no Account", async () => {
    renderAt("/team?account=yours", covers);

    expect(await (await team()).findByText("No Workers match")).toBeVisible();
    expect(chips()).toEqual(["Your Accounts"]);
  });
});
