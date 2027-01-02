import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { pickDate } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { expectNoToast } from "../test/toasts";
import { location, renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";
import { offCycleKeyOf, regularCycleOf } from "../lib/schedules/schedule-keys";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const pane = () => screen.findByRole("region", { name: "Selected Pay group" });

async function grid() {
  return within(
    await within(await pane()).findByRole("table", { name: "Schedules" }),
  );
}

async function row(label: string) {
  const cell = await (
    await grid()
  ).findByText(label, {
    selector: "[data-pay-period] *, [data-pay-period]",
  });
  return cell.closest("tr")!;
}

async function openAdd() {
  fireEvent.click(
    await within(await pane()).findByRole("button", { name: "Add Off-cycle" }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: /^Add an Off-cycle to /,
  });
  await waitFor(() =>
    expect(within(dialog).getByRole("button", { name: "Add" })).toBeEnabled(),
  );
  return within(dialog);
}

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

  it("adds it and generates its Draft, then shows the Generation, headed by the Off-cycle's name", async () => {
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
      await within(await pane()).findByText("Generated its Draft"),
    ).toBeVisible();
    const generation = within(
      (await within(await pane()).findByText("Generated its Draft")).closest(
        "a",
      )!,
    );
    expect(generation.getByText("Retention payment")).toHaveAttribute(
      "data-cycle",
    );
    expect(generation.getByText("Off-cycle")).toBeVisible();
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
      "It will be added with no Draft for this Pay date:Entities doesn’t hold the Holidays for AD 2027",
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
        new RegExp(`already has a Cycle or Off-cycle called ${cycle!.name}$`),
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

  it("checks its name and Pay date before it's sent", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "VA");
    renderAt(`/schedules/${payGroupId}`, data);

    const dialog = await openAdd();
    const name = dialog.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "x".repeat(101) } });
    fireEvent.blur(name);
    expect(name).toHaveAccessibleDescription(
      "Keep the name to 100 characters or fewer",
    );

    fireEvent.change(name, { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add" }));
    // At once, with no answer to wait for.
    expect(name).toHaveAccessibleDescription("Enter a name");
    expect(name).toHaveFocus();
    expect(dialog.getByLabelText("Pay date")).toHaveAccessibleDescription(
      /Choose a Pay date$/,
    );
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
      name: "Approve 2 Schedules?",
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

  it("shows one saved with no Draft, Periods without a Schedule off, so it can be generated again", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "AL");
    await holdCountryYears(owner, "AL", { 2026: {} });
    const added = await data.addOffCycle(payGroupId, {
      name: "Summer bonus",
      payDate: "2027-01-16",
      milestoneSetId: null,
    });
    if (!added.ok) throw new Error(added.failure);
    renderAt(`/schedules/${payGroupId}`, data);

    expect(
      await screen.findByRole("switch", { name: "Periods without a Schedule" }),
    ).not.toBeChecked();
    expect(await row("Summer bonus")).toHaveAttribute("data-status", "none");
  });
});

describe("an Off-cycle's panel", () => {
  async function withOffCycle(country: Country) {
    const added = await addSchedulablePayGroup(owner, data, country);
    await holdCountryYears(owner, country, { 2026: {}, 2027: {} });
    const offCycle = await data.addOffCycle(added.payGroupId, {
      name: "Retention payment",
      payDate: "2027-01-16",
      milestoneSetId: null,
    });
    if (!offCycle.ok) throw new Error(offCycle.failure);
    const { id } = offCycle.value.offCycle;
    return {
      ...added,
      offCycleId: id,
      key: offCycleKeyOf(added.payGroupId, id),
    };
  }

  async function openPanel(name = "Retention payment") {
    fireEvent.click(
      await within(await pane()).findByRole("button", {
        name: `${name} settings`,
      }),
    );
    return within(await screen.findByRole("dialog", { name }));
  }

  it("shows its name, picked and moved Pay date and Milestone set, with Edit, Generate again and Archive", async () => {
    const { payGroupId } = await withOffCycle("MC");
    renderAt(`/schedules/${payGroupId}`, data);

    const panel = await openPanel();

    expect(panel.getByText("Retention payment")).toBeVisible();
    expect(
      panel.getByText("Pay date: Sat 16 Jan 2027, moved to Fri 15 Jan 2027"),
    ).toBeVisible();
    expect(
      panel.getByText("Milestone set: Default (Off-cycle (internal))"),
    ).toBeVisible();
    expect(
      panel.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["Edit", "Generate again", "Archive"]);
  });

  it("works the moved Pay date out from the picked one, not from its Out of date Draft", async () => {
    const { payGroupId, offCycleId } = await withOffCycle("SI");
    await data.editOffCycle(payGroupId, offCycleId, {
      name: "Retention payment",
      payDate: "2027-01-24",
      milestoneSetId: null,
    });
    renderAt(`/schedules/${payGroupId}`, data);

    expect(
      (await openPanel()).getByText(
        "Pay date: Sun 24 Jan 2027, moved to Fri 22 Jan 2027",
      ),
    ).toBeVisible();
  });

  it("shows no move for a picked Pay date that's a Working day", async () => {
    const { payGroupId, offCycleId } = await withOffCycle("LI");
    await data.editOffCycle(payGroupId, offCycleId, {
      name: "Retention payment",
      payDate: "2027-01-20",
      milestoneSetId: null,
    });
    renderAt(`/schedules/${payGroupId}`, data);

    expect(
      (await openPanel()).getByText("Pay date: Wed 20 Jan 2027"),
    ).toBeVisible();
  });

  it("edits it in the Add dialog, saved with Save, leaving its Draft Out of date", async () => {
    const { payGroupId, key } = await withOffCycle("SM");
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click((await openPanel()).getByRole("button", { name: "Edit" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Edit Retention payment" }),
    );
    await waitFor(() =>
      expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    expect(dialog.getByLabelText("Name")).toHaveValue("Retention payment");
    await fillIn(dialog, "Retention bonus", "2027-02-10");
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved Retention bonus")).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Edit Retention payment" }),
      ).toBeNull(),
    );
    await waitFor(async () =>
      expect(await row("Retention bonus")).toHaveAttribute(
        "data-out-of-date",
        "true",
      ),
    );
    expect((await data.listOffCycleSchedules(key)).draft?.outOfDate).toBe(true);
  });

  it("stays open with what was typed when it couldn't be saved", async () => {
    const { payGroupId } = await withOffCycle("LI");
    vi.spyOn(data, "editOffCycle").mockRejectedValueOnce(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click((await openPanel()).getByRole("button", { name: "Edit" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Edit Retention payment" }),
    );
    const save = dialog.getByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.change(dialog.getByLabelText("Name"), {
      target: { value: "Retention bonus" },
    });
    fireEvent.click(save);

    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Couldn’t save Retention bonus: something went wrong. Try again.",
    );
    await waitFor(() => expect(save).toBeEnabled());
    expect(dialog.getByLabelText("Name")).toHaveValue("Retention bonus");
  });

  it("renames one whose picked Pay date has passed, keeping that date", async () => {
    const { payGroupId } = await withOffCycle("SK");
    vi.setSystemTime(new Date("2027-01-17T12:00:00Z"));
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click((await openPanel()).getByRole("button", { name: "Edit" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Edit Retention payment" }),
    );
    await waitFor(() =>
      expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    fireEvent.change(dialog.getByLabelText("Name"), {
      target: { value: "Retention bonus" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved Retention bonus")).toBeVisible();
  });

  it("generates it again, showing the Generation", async () => {
    const { payGroupId } = await withOffCycle("AD");
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click(
      (await openPanel()).getByRole("button", { name: "Generate again" }),
    );

    await waitFor(() =>
      expect(location()).toMatch(
        new RegExp(`^/schedules/${payGroupId}/generations/[0-9A-Z]{26}`),
      ),
    );
    expect(
      await within(await pane()).findByText("Nothing changed"),
    ).toBeVisible();
  });

  it("refuses Generate again while its picked Pay date is past", async () => {
    const { payGroupId } = await withOffCycle("BA");
    vi.setSystemTime(new Date("2027-01-17T12:00:00Z"));
    renderAt(`/schedules/${payGroupId}`, data);

    const panel = await openPanel();

    expect(
      panel.getByRole("button", { name: "Generate again" }),
    ).toBeDisabled();
    expect(
      panel.getByText("Its Pay date has passed: choose a new one to generate"),
    ).toBeVisible();
  });

  it("Archives it, leaving its Live Schedule Live, read-only and marked Archived under Show Archived, then Restores it", async () => {
    const { payGroupId, key } = await withOffCycle("GE");
    const { draft } = await data.listOffCycleSchedules(key);
    await data.approveSchedules(payGroupId, [draft!.id]);
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click(
      (await openPanel()).getByRole("button", { name: "Archive" }),
    );
    const confirm = within(
      await screen.findByRole("dialog", {
        name: "Archive Retention payment?",
      }),
    );
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      "It calls the Off-cycle off. A Live Schedule stays Live, read-only. To restore it, turn on Show Archived.",
    );
    fireEvent.click(confirm.getByRole("button", { name: "Archive" }));

    expect(await screen.findByText("Archived Retention payment")).toBeVisible();
    await waitFor(async () =>
      expect(
        within(await pane()).queryByRole("button", {
          name: "Retention payment settings",
        }),
      ).toBeNull(),
    );
    fireEvent.click(
      within(await pane()).getByRole("switch", { name: "Show Archived" }),
    );
    const archived = await row("Retention payment");
    expect(archived).toHaveAttribute("data-status", "live");
    expect(
      within(archived.querySelector<HTMLElement>("[data-cycle]")!).getByText(
        "Archived",
      ),
    ).toBeInTheDocument();
    expect(within(archived).queryByRole("checkbox")).toBeNull();

    const panel = await openPanel();
    expect(
      panel.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["Restore"]);
    fireEvent.click(panel.getByRole("button", { name: "Restore" }));

    expect(await screen.findByText("Restored Retention payment")).toBeVisible();
    expect((await data.listPayGroupOffCycles(payGroupId))[0]?.archived).toBe(
      false,
    );
  });

  it("says in the dialog why it couldn't be Archived, and that it discards its Draft", async () => {
    const { payGroupId, legalEntityId } = await withOffCycle("MD");
    renderAt(`/schedules/${payGroupId}`, data);
    fireEvent.click(
      (await openPanel()).getByRole("button", { name: "Archive" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Retention payment?",
    });
    expect(dialog).toHaveTextContent(
      "It discards its Draft Schedule, which restoring won’t bring back.",
    );
    await data.archiveLegalEntity(legalEntityId);
    fireEvent.click(within(dialog).getByRole("button", { name: "Archive" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This Pay group’s Legal Entity has been Archived, so its Off-cycles can’t be changed.",
    );
    await expectNoToast();
  });

  it("is offered to generate again when approving refuses its Out of date Draft", async () => {
    const { payGroupId, offCycleId } = await withOffCycle("KZ");
    await data.editOffCycle(payGroupId, offCycleId, {
      name: "Retention payment",
      payDate: "2027-02-10",
      milestoneSetId: null,
    });
    renderAt(`/schedules/${payGroupId}`, data);

    fireEvent.click(
      await within(await pane()).findByRole("button", {
        name: "Approve 1: 1 new, 0 replace Live",
      }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", {
          name: "Approve 1 Schedule?",
        }),
      ).getByRole("button", { name: "Approve" }),
    );
    const refusal = await within(screen.getByRole("dialog")).findByRole(
      "alert",
    );
    expect(refusal).toHaveTextContent(
      "Off-cycle Retention payment is Out of date: generate it again to approve it.",
    );
    fireEvent.click(
      within(refusal).getByRole("button", { name: "Generate again" }),
    );

    await waitFor(() =>
      expect(location()).toMatch(
        new RegExp(`^/schedules/${payGroupId}/generations/[0-9A-Z]{26}`),
      ),
    );
    expect(
      (await within(await pane()).findAllByText("Generated its Draft"))[0],
    ).toBeVisible();
  });

  it("offers no actions on an Archived Pay group's", async () => {
    const { legalEntityId, payGroupId } = await withOffCycle("MD");
    const second = await data.addPayGroup(legalEntityId, {
      name: "Second",
      frequency: "monthly",
      periodStart: null,
      rule: { kind: "last-day" },
      payrollProviderId: null,
      milestoneSetId: null,
    });
    if (!second.ok) throw new Error(second.failure);
    await data.archivePayGroup(legalEntityId, payGroupId);
    renderAt(`/schedules/${payGroupId}`, data);

    expect((await openPanel()).queryByRole("button")).toBeNull();
  });
});
