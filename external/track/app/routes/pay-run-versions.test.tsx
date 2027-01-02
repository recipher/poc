import { testDb } from "@poc/db/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import {
  milestones,
  payGroupEvent,
  payGroupRecord,
  scheduleEvent,
  scheduleRecord,
  testId,
} from "../test/events.ts";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();
const track = trackDataOf(db);

beforeEach(() => {
  // The Milestones are planned in January 2027: none is Overdue yet.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-04T09:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

async function payRunReceived() {
  const payGroup = payGroupRecord({ legalEntityId: testId("N") });
  await receive(db, payGroupEvent("Pay group added", payGroup));
  const schedule = scheduleRecord({ payGroupId: payGroup.id });
  await receive(db, scheduleEvent(schedule));
  const [listed] = (await track.listPayRuns()).filter(
    (payRun) => payRun.payGroup.id === payGroup.id,
  );
  return { payRunId: listed!.id, schedule };
}

const secondVersion = (
  schedule: ReturnType<typeof scheduleRecord>,
  changes: Partial<ReturnType<typeof scheduleRecord>> = {},
) =>
  scheduleRecord({
    ...schedule,
    id: testId("S"),
    number: 2,
    supersededScheduleId: schedule.id,
    payDate: "2027-01-28",
    ...changes,
  });

async function tabs() {
  const bar = await screen.findByRole("navigation", { name: "Pay run" });
  return within(bar)
    .getAllByRole("link")
    .map((tab) => tab.textContent);
}

describe("the Versions tab", () => {
  it("isn't shown while Track keeps no earlier version", async () => {
    const { payRunId } = await payRunReceived();
    renderAt(`/pay-runs/${payRunId}`, { db });

    expect(await tabs()).toEqual(["Milestones", "Notes", "Changes"]);
  });

  it("shows between Notes and Changes once a version is superseded, listing each newest first", async () => {
    const { payRunId, schedule } = await payRunReceived();
    const second = secondVersion(schedule);
    await receive(db, scheduleEvent(second));
    await receive(
      db,
      scheduleEvent(
        scheduleRecord({
          ...second,
          id: testId("S"),
          number: 3,
          payDate: "2027-01-27",
        }),
      ),
    );
    renderAt(`/pay-runs/${payRunId}`, { db });

    expect(await tabs()).toEqual([
      "Milestones",
      "Notes",
      "Versions",
      "Changes",
    ]);
    fireEvent.click(screen.getByRole("link", { name: "Versions" }));

    const table = await screen.findByRole("table", { name: "Versions" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^Version 2.*28 Jan 2027.*Superseded/),
      expect.stringMatching(/^Version 1.*29 Jan 2027.*Superseded/),
    ]);
    expect(
      within(rows[1]!).getByRole("link", { name: "Version 1" }),
    ).toHaveAttribute("href", `/pay-runs/${payRunId}/versions/1`);
  });
});

describe("a version's page", () => {
  it("shows the version read-only, its Milestones as they stood when superseded", async () => {
    const { payRunId, schedule } = await payRunReceived();
    const [inputs, approved] = (await track.readPayRun(payRunId))!.milestones;
    await track.moveMilestone(payRunId, inputs!.id, { state: "completed" });
    await track.moveMilestone(payRunId, approved!.id, {
      state: "blocked",
      reason: "Waiting on the client",
    });
    await receive(db, scheduleEvent(secondVersion(schedule)));
    renderAt(`/pay-runs/${payRunId}/versions/1`, { db });

    expect(
      await screen.findByRole("heading", { name: "Schedule version 1" }),
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Schedule version 1" }),
    ).toHaveTextContent(
      "Pay date29 Jan 2027Pay period1 Jan 2027 – 31 Jan 2027",
    );
    const table = screen.getByRole("table", {
      name: "Milestones of version 1",
    });
    expect(
      within(table)
        .getAllByRole("row")
        .map((row) =>
          within(row)
            .queryAllByRole("cell")
            .map((cell) => cell.textContent),
        )
        .slice(1),
    ).toEqual([
      [
        "Inputs due",
        "",
        "18 Jan 2027",
        "Completed",
        "4 Jan 2027, 09:00, by A User",
        "",
      ],
      [
        "Payroll approved",
        "",
        "25 Jan 2027",
        "Blocked",
        "",
        "Waiting on the client",
      ],
      ["Pay date", "Legal Entity", "29 Jan 2027", "Pending", "", ""],
    ]);
    expect(within(table).queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Versions" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("leads back to the Versions, and a Change to it, keeping the list's search", async () => {
    const { payRunId, schedule } = await payRunReceived();
    await receive(db, scheduleEvent(secondVersion(schedule)));
    renderAt(`/pay-runs/${payRunId}/versions/1?view=all`, { db });

    fireEvent.click(
      await screen.findByRole("link", { name: "Back to Versions" }),
    );
    await waitFor(() =>
      expect(location()).toBe(`/pay-runs/${payRunId}/versions?view=all`),
    );
    fireEvent.click(screen.getByRole("link", { name: "Changes" }));
    const changes = await screen.findByRole("list", { name: "Changes" });
    expect(
      within(changes).getAllByRole("link", { name: "Version 1" })[0],
    ).toHaveAttribute("href", `/pay-runs/${payRunId}/versions/1?view=all`);
  });

  it("says there are none for a Pay run never superseded", async () => {
    const { payRunId } = await payRunReceived();
    renderAt(`/pay-runs/${payRunId}/versions`, { db });

    expect(await screen.findByText("No Versions yet")).toBeVisible();
  });

  it("shows a late version's plan alone", async () => {
    const payGroup = payGroupRecord({ legalEntityId: testId("N") });
    await receive(db, payGroupEvent("Pay group added", payGroup));
    const first = scheduleRecord({ payGroupId: payGroup.id });
    await receive(db, scheduleEvent(secondVersion(first)));
    await receive(db, scheduleEvent(first));
    const [listed] = (await track.listPayRuns()).filter(
      (payRun) => payRun.payGroup.id === payGroup.id,
    );
    renderAt(`/pay-runs/${listed!.id}/versions/1`, { db });

    expect(
      await screen.findByText(
        "This version arrived after a later one, so Track keeps only its plan, not its progress.",
      ),
    ).toBeVisible();
    const table = screen.getByRole("table", {
      name: "Milestones of version 1",
    });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Milestone", "Parties", "Planned"]);
    expect(within(table).getAllByRole("row")).toHaveLength(
      milestones.length + 1,
    );
  });

  it("is not found for a version Track doesn't keep", async () => {
    const { payRunId } = await payRunReceived();
    renderAt(`/pay-runs/${payRunId}/versions/1`, { db });

    expect(
      await screen.findByRole("heading", { name: "Version not found" }),
    ).toBeVisible();
    expect(location()).toBe(`/pay-runs/${payRunId}/versions/1`);
    // The list beside it is of Pay runs.
    expect(screen.queryByText(/Choose another/)).toBeNull();
    expect(
      screen.getByRole("link", { name: "Back to Versions" }),
    ).toHaveAttribute("href", `/pay-runs/${payRunId}/versions`);
  });
});

describe("the Changes tab", () => {
  it("links each supersession Change to the version it superseded", async () => {
    const { payRunId, schedule } = await payRunReceived();
    await receive(
      db,
      scheduleEvent(
        secondVersion(schedule, {
          milestones: milestones.map((milestone) =>
            milestone.side === "pay-date"
              ? { ...milestone, plannedDate: "2027-01-28" }
              : milestone,
          ),
        }),
      ),
    );
    renderAt(`/pay-runs/${payRunId}/changes`, { db });

    const changes = within(
      await screen.findByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    const supersession = changes.find((change) =>
      change.querySelector("header")!.textContent!.startsWith("EditedSystem"),
    )!;
    expect(supersession.querySelector("header")).toHaveTextContent(
      "EditedSystemSchedule version 2Version 1",
    );
    expect(
      within(supersession).getByRole("link", { name: "Version 1" }),
    ).toHaveAttribute("href", `/pay-runs/${payRunId}/versions/1`);
    const payDate = changes.find((change) =>
      change
        .querySelector("header")!
        .textContent!.startsWith("EditedPay dateSystem"),
    )!;
    expect(
      within(payDate).getByRole("link", { name: "Version 1" }),
    ).toBeVisible();
  });
});
