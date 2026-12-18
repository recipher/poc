import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";
import { regularCycleOf } from "../lib/schedules/schedule-keys";

// The tests add Legal Entities with Off-cycles and generate their
// Schedules, so they get their own database, each in a Country of its own
// with a small invented calendar.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

/** Today: Friday 11 December 2026. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

/** The chosen Pay group's pane. */
const pane = () => screen.findByRole("region", { name: "Selected pay group" });

/** The Schedules grid. */
async function grid() {
  return within(
    await within(await pane()).findByRole("table", { name: "Schedules" }),
  );
}

/** The grid's row labelled `label`. */
async function row(label: string) {
  const cell = await (
    await grid()
  ).findByText(label, {
    selector: "[data-pay-period] *, [data-pay-period]",
  });
  return cell.closest("tr")!;
}

/** Opens Add off-cycle, once what it offers has loaded. */
async function openAdd() {
  fireEvent.click(
    await within(await pane()).findByRole("button", { name: "Add off-cycle" }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: /^Add an off-cycle to /,
  });
  await waitFor(() =>
    expect(within(dialog).getByRole("button", { name: "Add" })).toBeEnabled(),
  );
  return within(dialog);
}

/** Fills in the dialog's name and Pay date. */
async function fillIn(
  dialog: ReturnType<typeof within>,
  name: string,
  payDate: string,
) {
  fireEvent.change(dialog.getByLabelText("Name"), { target: { value: name } });
  await pickDate(dialog.getByLabelText("Pay date"), payDate);
}

describe("adding an Off-cycle from the Schedules tab", () => {
  it("offers Default, naming the Off-cycle pool's default, and Pay dates from today to the end of next year", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "MC");
    renderAt(`/schedules/${payGroupId}`, data);

    const dialog = await openAdd();

    expect(dialog.getByLabelText("Milestone set")).toHaveTextContent(
      "Default (Off-cycle (internal))",
    );
    await expect(
      pickDate(dialog.getByLabelText("Pay date"), "2026-12-10"),
    ).rejects.toThrow("doesn't offer");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await expect(
      pickDate(dialog.getByLabelText("Pay date"), "2028-01-01"),
    ).rejects.toThrow("doesn't offer");
  });

  it("adds it and generates its Draft, then shows the Generation, headed by the Off-cycle", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SM");
    await holdCountryYears(owner, "SM", { 2026: {}, 2027: {} });
    renderAt(`/schedules/${payGroupId}`, data);

    const dialog = await openAdd();
    await fillIn(dialog, "Retention payment", "2027-01-16");
    expect(dialog.queryByRole("note")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(location()).toMatch(
        new RegExp(`^/schedules/${payGroupId}/generations/[0-9A-Z]{26}`),
      ),
    );
    expect(await screen.findByText("Added Retention payment")).toBeVisible();
    expect(
      await within(await pane()).findByText("Generated its draft"),
    ).toBeVisible();
    expect(within(await pane()).getAllByText("Off-cycle")[0]).toBeVisible();
  });

  it("warns first when Entities doesn't hold a Country-year, then adds it with no Draft, saying why", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "AD");
    await holdCountryYears(owner, "AD", { 2026: {} });
    renderAt(`/schedules/${payGroupId}`, data);

    const dialog = await openAdd();
    await fillIn(dialog, "Retention payment", "2027-01-16");

    expect(
      dialog.getByRole("note", { name: "Before adding" }),
    ).toHaveTextContent(
      "It will be added with no draft for this pay date:Entities doesn’t hold the Holidays for AD 2027",
    );
    fireEvent.click(dialog.getByRole("button", { name: "Add" }));

    expect(
      await within(await pane()).findByText("Nothing generated"),
    ).toBeVisible();
    expect(within(await pane()).getByText(/AD 2027/)).toBeVisible();
  });

  it("refuses a name one of the Pay group's Supplementary cycles has, ignoring case", async () => {
    const added = await addSchedulablePayGroup(owner, data, "BA");
    await addSupplementaryCycle(owner, data, added);
    const [cycle] = await data.listPayGroupCycles(added.payGroupId);
    renderAt(`/schedules/${added.payGroupId}`, data);

    const dialog = await openAdd();
    await fillIn(dialog, cycle!.name.toUpperCase(), "2027-01-16");
    fireEvent.click(dialog.getByRole("button", { name: "Add" }));

    expect(
      await dialog.findByText(
        new RegExp(`already has a cycle or off-cycle called ${cycle!.name}$`),
      ),
    ).toBeVisible();
    expect(await data.listPayGroupOffCycles(added.payGroupId)).toEqual([]);
  });

  it("asks for a name", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "MD");
    renderAt(`/schedules/${payGroupId}`, data);

    const dialog = await openAdd();
    await fillIn(dialog, " ", "2027-01-16");
    fireEvent.click(dialog.getByRole("button", { name: "Add" }));

    expect(await dialog.findByText("Enter a name")).toBeVisible();
  });
});

describe("an Off-cycle on the Schedules tab", () => {
  it("shows its Schedule, labelled by its name, tagged Off-cycle, with a chip of its own, and approves it with the Regular cycle's", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "GE");
    await holdCountryYears(owner, "GE", { 2026: {}, 2027: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2027-01-01",
      to: "2027-01-01",
    });
    const added = await data.addOffCycle(payGroupId, {
      name: "Retention payment",
      payDate: "2027-01-16",
      milestoneSetId: null,
    });
    if (!added.ok) throw new Error(added.failure);
    renderAt(`/schedules/${payGroupId}`, data);

    const offCycle = await row("Retention payment");
    expect(offCycle).toHaveAttribute("data-status", "draft");
    expect(offCycle).toHaveTextContent("Off-cycle");
    // Saturday 16 January moves to Friday 15th.
    expect(
      offCycle.querySelector('[data-milestone="Pay date"]'),
    ).toHaveTextContent("Fri 15 Jan");
    expect(
      within(await pane()).getByRole("button", { name: "Retention payment" }),
    ).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(
      await within(await pane()).findByRole("button", {
        name: "Approve 2: 2 new, 0 replace Live",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Approve 2: 2 new, 0 replace Live",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));

    await waitFor(async () =>
      expect(await row("Retention payment")).toHaveAttribute(
        "data-status",
        "live",
      ),
    );
    expect(await row("Jan 2027")).toHaveAttribute("data-status", "live");
  });
});
