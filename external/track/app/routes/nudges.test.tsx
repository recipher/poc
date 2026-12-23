import { testDb } from "@poc/db/testing";
import { useNudges } from "@poc/nudge/react-router";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useRevalidator } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import {
  legalEntityEvent,
  legalEntityRecord,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { renderAt } from "../test/render";

// Track's pages hear `pay-run` Nudges, which the platform's forwarder
// publishes from Track's Events (ADR 0068): the Pay run page, on every
// tab, for its own Pay run; the lists, and the Pay group page, for any.

const db = await testDb<DB>();
const track = trackDataOf(db);

/** A Pay run of a fresh Pay group, received: its id and Pay group's. */
async function payRunReceived(name = `Staff ${testId("X")}`) {
  const legalEntity = legalEntityRecord({ legalName: `${name} Ltd` });
  const payGroup = payGroupRecord({ legalEntityId: legalEntity.id, name });
  await receive(db, legalEntityEvent("Legal Entity added", legalEntity));
  await receive(db, payGroupEvent("Pay group added", payGroup));
  await receive(db, scheduleEvent(scheduleRecord({ payGroupId: payGroup.id })));
  const payRun = (await track.listPayRuns()).find(
    (listed) => listed.payGroup.id === payGroup.id,
  )!;
  return { id: payRun.id, payGroupId: payGroup.id };
}

beforeEach(() => {
  vi.mocked(useNudges).mockReset();
});

describe("the Pay run page", () => {
  it.each(["", "/notes", "/changes"])(
    "listens for Nudges about its own Pay run on %o",
    async (tab) => {
      const { id } = await payRunReceived();
      renderAt(`/pay-runs/${id}${tab}`, { db });

      await screen.findByRole("navigation", { name: "Pay run" });
      expect(useNudges).toHaveBeenCalledWith({ kinds: ["pay-run"], id });
    },
  );

  it("keeps what's typed in an open reason dialog when a Nudge revalidates it", async () => {
    const { id } = await payRunReceived();
    // What hearing a Nudge does: revalidate the page's loaders.
    let revalidate = () => {};
    vi.mocked(useNudges).mockImplementation(() => {
      const revalidator = useRevalidator();
      revalidate = () => void revalidator.revalidate();
    });
    renderAt(`/pay-runs/${id}`, { db });

    const table = await screen.findByRole("table", { name: "Milestones" });
    fireEvent.keyDown(
      within(table).getByRole("button", { name: "State of Payroll approved" }),
      { key: "Enter" },
    );
    fireEvent.click(
      within(await screen.findByRole("menu")).getByRole("menuitemradio", {
        name: "Blocked…",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Mark Payroll approved Blocked",
    });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Reason" }), {
      target: { value: "Waiting on the bank" },
    });
    // Another User's write, heard as a Nudge, while the dialog is open.
    const inputsDue = (await track.readPayRun(id))!.milestones.find(
      ({ name }) => name === "Inputs due",
    )!;
    await track.moveMilestone(id, inputsDue.id, { state: "completed" });
    revalidate();

    // The page has the write, and the dialog what was typed.
    await waitFor(() =>
      expect(
        within(
          within(
            screen.getByRole("table", { name: "Milestones", hidden: true }),
          )
            .getAllByRole("row", { hidden: true })
            .find((row) => row.textContent?.includes("Inputs due"))!,
        ).getByText("Completed", { exact: false }),
      ).toBeDefined(),
    );
    expect(
      within(
        screen.getByRole("dialog", { name: "Mark Payroll approved Blocked" }),
      ).getByRole("textbox", { name: "Reason" }),
    ).toHaveValue("Waiting on the bank");
  });
});

describe("the lists", () => {
  it("the Pay runs list listens for Nudges about any Pay run", async () => {
    await payRunReceived();
    renderAt("/pay-runs", { db });

    await screen.findByRole("group", { name: "Pay runs view" });
    expect(useNudges).toHaveBeenCalledWith({ kinds: ["pay-run"] });
  });

  it("the Pay groups list listens for Nudges about any Pay run", async () => {
    await payRunReceived();
    renderAt("/pay-groups", { db });

    await screen.findByRole("list", { name: "Pay groups" });
    expect(useNudges).toHaveBeenCalledWith({ kinds: ["pay-run"] });
  });

  it("a Pay group's page listens for Nudges about any Pay run", async () => {
    const { payGroupId } = await payRunReceived("Nudged staff");
    renderAt(`/pay-groups/${payGroupId}`, { db });

    await screen.findByRole("list", { name: "Pay runs of Nudged staff" });
    expect(useNudges).toHaveBeenCalledWith({ kinds: ["pay-run"] });
    expect(useNudges).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: expect.anything() }),
    );
  });
});
