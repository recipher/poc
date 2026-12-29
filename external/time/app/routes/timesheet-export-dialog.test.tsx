import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Grants } from "@poc/fga/testing";
import type { Country } from "@poc/ui/lib/countries";
import { fireEvent, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimesheetData } from "../data/timesheet.server";
import { createTimeData } from "../data/workers.server";
import type { Timesheet } from "../lib/policies";
import { renderAt } from "../test/render";

// The Timesheet export's dialog, on My timesheet and on Team's Timesheet
// tab: From and To defaulting to the previous calendar month, To no later
// than today, downloading the one Worker's CSV.

const db = await testDb<DB>();
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());

const inCountry = (country: string) =>
  seededWorkers.find((worker) => worker.country === country)!;
const inigo = inCountry("ES");
const switchedOff = inCountry("UY");

const userOf = (worker: { name: string; email: string }) => ({
  id: `auth0|${worker.email}`,
  name: worker.name,
  email: worker.email,
});

const ownerOf = (worker: (typeof seededWorkers)[number]) => ({
  email: worker.email,
  grants: { [`worker:${worker.id}`]: ["can_view", "owner"] } as Grants,
  timesheet: createTimesheetData(db, userOf(worker), memoryPublisher()),
});

async function setTimesheet(country: Country, timesheet: Timesheet) {
  const existing = await policies.policyAt({
    country,
    region: null,
    accountId: null,
  });
  const id = existing
    ? existing.id
    : await policies
        .addPolicy({ country, region: null, accountId: null })
        .then((added) => {
          if (!added.ok) throw new Error(`${country} was refused`);
          return added.value.id;
        });
  const set = await policies.setTimesheet(id, timesheet);
  if (!set.ok) throw new Error(`${country}'s Timesheet was refused`);
}

beforeAll(async () => {
  await setTimesheet("ES", { state: "required", from: "2026-06-15" });
  await setTimesheet("UY", { state: "optional" });
  await createTimesheetData(db, userOf(switchedOff), memoryPublisher()).saveDay(
    {
      workerId: switchedOff.id,
      date: "2026-06-01",
      stretches: [{ start: "09:00", end: "17:00" }],
      notWorked: false,
      version: 0,
    },
    new Date("2026-06-15T10:00:00Z"),
  );
  await setTimesheet("UY", { state: "off" });
});

/** Opens the Export dialog, once the page shows. */
async function openExport() {
  fireEvent.click(await screen.findByRole("button", { name: "Export" }));
  return within(
    await screen.findByRole("dialog", { name: "Export timesheet" }),
  );
}

describe("the Timesheet export's dialog", () => {
  it("on My timesheet defaults to the previous calendar month, To no later than today", async () => {
    renderAt("/my-timesheet", data, { ...ownerOf(inigo), today: "2026-06-15" });
    const dialog = await openExport();
    const from = dialog.getByLabelText("From") as HTMLInputElement;
    const to = dialog.getByLabelText("To") as HTMLInputElement;
    expect(from).toHaveValue("2026-05-01");
    expect(to).toHaveValue("2026-05-31");
    expect(from).toHaveAttribute("max", "2026-06-15");
    expect(to).toHaveAttribute("max", "2026-06-15");
    expect(from).toBeRequired();
    expect(to).toBeRequired();

    // To can't be before From.
    fireEvent.change(from, { target: { value: "2026-06-03" } });
    expect(to).toHaveAttribute("min", "2026-06-03");

    const form = from.closest("form")!;
    expect(form).toHaveAttribute("method", "get");
    expect(form.getAttribute("action")).toBe("/timesheet-export");
    expect(
      Object.fromEntries(new FormData(form) as unknown as [string, string][]),
    ).toEqual({ worker: inigo.id, from: "2026-06-03", to: "2026-05-31" });
    expect(dialog.getByRole("button", { name: "Export" })).toBeEnabled();
  });

  it("is on My timesheet read-only after it turns Off", async () => {
    renderAt("/my-timesheet?week=2026-06-01", data, ownerOf(switchedOff));
    const dialog = await openExport();
    expect(
      dialog
        .getByLabelText("From")
        .closest("form")!
        .querySelector('input[name="worker"]'),
    ).toHaveValue(switchedOff.id);
  });

  it("is on Team's Timesheet tab, for that Worker", async () => {
    renderAt(`/team/${inigo.id}/timesheet`, data, {
      policies,
      timeOff: createTimeOffData(db, alice, memoryPublisher()),
      timesheet: createTimesheetData(db, alice, memoryPublisher()),
      today: "2026-01-20",
    });
    const dialog = await openExport();
    expect(dialog.getByLabelText("From")).toHaveValue("2025-12-01");
    expect(dialog.getByLabelText("To")).toHaveValue("2025-12-31");
    expect(
      dialog
        .getByLabelText("From")
        .closest("form")!
        .querySelector('input[name="worker"]'),
    ).toHaveValue(inigo.id);
  });
});
