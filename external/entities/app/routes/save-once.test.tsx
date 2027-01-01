import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { addMilestoneSet } from "../test/milestone-sets";
import { ukPayrollTeam } from "../test/operations-teams";
import { recipherPayroll } from "../test/payroll-providers";
import { renderAt } from "../test/render";

const db = await testDb<DB>();
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@ours.test" },
  memoryPublisher<EntitiesEvent>(),
  { ownDomains: ["ours.test"] },
);
const milestoneSet = await addMilestoneSet(await testDb<DB>({ owner: true }), {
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
  ])("can't be pressed again on %s", async (_, url) => {
    renderAt(url, data);
    const save = await screen.findByRole("button", { name: "Save" });

    expect(
      await pressedOnce(save, () => expect(save).not.toBeInTheDocument()),
    ).toEqual([false]);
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
