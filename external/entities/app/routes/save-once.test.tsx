import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { addDays } from "../lib/schedules/days";
import { regularCycleOf } from "../lib/schedules/schedule-keys";
import { createEntitiesData } from "../data/legal-entities.server";
import { addMilestoneSet } from "../test/milestone-sets";
import { ukPayrollTeam } from "../test/operations-teams";
import { recipherPayroll } from "../test/payroll-providers";
import { renderAt } from "../test/render";
import {
  addSchedulablePayGroup,
  addSupplementaryCycle,
  holdCountryYears,
} from "../test/schedules";

const db = await testDb<DB>();
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@ours.test" },
  memoryPublisher<EntitiesEvent>(),
  { ownDomains: ["ours.test"] },
);
const owner = await testDb<DB>({ owner: true });
const paid = await addSchedulablePayGroup(owner, data, "IS");
const { cycleId } = await addSupplementaryCycle(owner, data, paid);
const itsPayGroup = `/entities/${paid.legalEntityId}/pay-groups/${paid.payGroupId}`;
const milestoneSet = await addMilestoneSet(owner, {
  name: "Saved once",
});

/** Presses `button`, then says whether it could be pressed again before `done`. */
async function pressedOnce(button: HTMLElement, done: () => void) {
  const pressable: boolean[] = [];
  const watching = new MutationObserver(() =>
    pressable.push(!button.hasAttribute("disabled")),
  );
  watching.observe(button, { attributeFilter: ["disabled"] });
  fireEvent.click(button);
  await waitFor(done);
  watching.disconnect();
  return pressable;
}

describe("Save, until the saved page shows", () => {
  it.each([
    ["a Legal Entity", "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1/edit"],
    ["a Payroll provider", `/providers/${recipherPayroll}/edit`],
    ["an Operations team", `/teams/${ukPayrollTeam}/edit`],
    ["a Milestone set", `/milestones/${milestoneSet}/edit`],
    ["a Pay group", `${itsPayGroup}/edit`],
    [
      "a Supplementary cycle",
      `${itsPayGroup}/supplementary-cycles/${cycleId}/edit`,
    ],
  ])("can't be pressed again on %s", async (_, url) => {
    renderAt(url, data);
    const save = await screen.findByRole("button", { name: "Save" });

    expect(
      await pressedOnce(save, () => expect(save).not.toBeInTheDocument()),
    ).toEqual([false]);
  });

  it("nor can Generate, on a Cycle's Schedules", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "FI");
    await holdCountryYears(owner, "FI", { 2026: {}, 2027: {}, 2028: {} });
    renderAt(`/schedules/generate?payGroup=${payGroupId}`, data);
    const generate = await screen.findByRole("button", { name: "Generate" });

    expect(
      await pressedOnce(generate, () =>
        expect(generate).not.toBeInTheDocument(),
      ),
    ).toEqual([false]);
  });

  it("nor can an Off-cycle's Save", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "SE");
    await holdCountryYears(owner, "SE", { 2026: {}, 2027: {}, 2028: {} });
    const today = new Date().toISOString().slice(0, 10);
    await data.addOffCycle(payGroupId, {
      name: "Leavers",
      payDate: addDays(today, 30),
      milestoneSetId: null,
    });
    renderAt(`/schedules/${payGroupId}`, data);
    fireEvent.click(
      await screen.findByRole("button", { name: "Leavers settings" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const save = await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());

    expect(
      await pressedOnce(save, () => expect(save).not.toBeInTheDocument()),
    ).toEqual([false]);
  });

  it("nor can Approve", async () => {
    const { payGroupId } = await addSchedulablePayGroup(owner, data, "NO");
    await holdCountryYears(owner, "NO", { 2026: {}, 2027: {}, 2028: {} });
    await data.generateSchedules(regularCycleOf(payGroupId), {
      from: "2027-01-01",
      to: "2027-02-01",
    });
    renderAt(`/schedules/${payGroupId}`, data);
    const open = await screen.findByRole("button", { name: /^Approve 2/ });
    fireEvent.click(open);
    const approve = within(await screen.findByRole("dialog")).getByRole(
      "button",
      { name: "Approve" },
    );
    const pressable: boolean[] = [];
    const watching = new MutationObserver(() =>
      pressable.push(!open.hasAttribute("disabled")),
    );
    watching.observe(open, { attributeFilter: ["disabled"] });
    fireEvent.click(approve);
    await waitFor(() => expect(open).not.toBeInTheDocument());
    watching.disconnect();
    expect(pressable).toEqual([false]);
  });

  it("nor can a member's Add", async () => {
    renderAt(`/teams/${ukPayrollTeam}/members`, data);
    fireEvent.change(
      await screen.findByRole("textbox", { name: "Add a member" }),
      { target: { value: "pam@ours.test" } },
    );
    const add = screen.getByRole("button", { name: "Add member" });

    expect(
      await pressedOnce(add, () => expect(add).not.toBeInTheDocument()),
    ).toEqual([false]);
  });
});
