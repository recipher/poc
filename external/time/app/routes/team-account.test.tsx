import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import { location, renderAt as renderPage } from "../test/render";
import { worker } from "../test/worker.ts";

// Team's list filtered to one Account: each Account's heading
// narrows the list to it, and the list so filtered offers Export, an
// Account's Timesheet export, from `/timesheet-export?account=`.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const timesheet = createTimesheetData(db, alice, memoryPublisher());

const kenji = worker("Kenji Watanabe");
const brightside = kenji.accountId!;
const brightsiders = seededWorkers
  .filter((worker) => worker.accountId === brightside)
  .map(({ name }) => name)
  .sort((a, b) => a.localeCompare(b));

const renderAt = (url: string) =>
  renderPage(url, data, { policies, timeOff, timesheet, today: "2026-06-15" });

const shown = async () =>
  within(await screen.findByRole("region", { name: "Team" }));
const names = async () =>
  (await (await shown()).findAllByRole("link"))
    .map((link) => link.querySelector(".font-medium")?.textContent)
    .filter(Boolean);

describe("Team's list filtered to one Account", () => {
  it("offers no Export unfiltered, and narrows to an Account by its heading", async () => {
    renderAt("/team");
    const list = await shown();
    const heading = await list.findByRole("link", {
      name: "Only Brightside Homes",
    });
    expect(heading).toHaveAttribute("href", `/team?account=${brightside}`);
    expect(
      list.queryByRole("button", { name: "Export" }),
    ).not.toBeInTheDocument();

    fireEvent.click(heading);

    await waitFor(() => expect(location()).toBe(`/team?account=${brightside}`));
    await waitFor(async () =>
      expect([...(await names())].sort((a, b) => a!.localeCompare(b!))).toEqual(
        brightsiders,
      ),
    );
  });

  it("offers Export of the Account's Timesheets, and a way back to all", async () => {
    renderAt(`/team?account=${brightside}`);
    const list = await shown();
    const filter = within(await list.findByRole("group", { name: "Account" }));
    expect(filter.getByText("Brightside Homes")).toBeVisible();
    expect(filter.getByRole("link", { name: "All accounts" })).toHaveAttribute(
      "href",
      "/team",
    );
    // A Worker's link keeps the filter.
    expect(
      list.getByRole("link", { name: new RegExp(kenji.name) }),
    ).toHaveAttribute("href", `/team/${kenji.id}?account=${brightside}`);

    fireEvent.click(filter.getByRole("button", { name: "Export" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Export timesheet" }),
    );
    const form = dialog.getByLabelText("From").closest("form")!;
    expect(form.getAttribute("action")).toBe("/timesheet-export");
    expect(
      Object.fromEntries(new FormData(form) as unknown as [string, string][]),
    ).toEqual({
      account: brightside,
      from: "2026-05-01",
      to: "2026-05-31",
    });
  });

  it("narrows to the Unallocated by their heading, with a way back but no Export", async () => {
    renderAt("/team?q=Hannah+Price");
    fireEvent.click(
      await (await shown()).findByRole("link", { name: "Only Unallocated" }),
    );
    await waitFor(() =>
      expect(location()).toBe("/team?q=Hannah+Price&account=unallocated"),
    );

    const list = await shown();
    const filter = within(await list.findByRole("group", { name: "Account" }));
    expect(filter.getByText("Unallocated")).toBeVisible();
    expect(filter.getByRole("link", { name: "All accounts" })).toHaveAttribute(
      "href",
      "/team?q=Hannah+Price",
    );
    expect(
      filter.queryByRole("button", { name: "Export" }),
    ).not.toBeInTheDocument();
  });

  it("offers no Export for an Account Time doesn't hold", async () => {
    renderAt("/team?account=01JZ0000000000000000000000");
    const list = await shown();
    expect(await list.findByText(/No workers/)).toBeVisible();
    expect(
      list.queryByRole("button", { name: "Export" }),
    ).not.toBeInTheDocument();
  });
});
