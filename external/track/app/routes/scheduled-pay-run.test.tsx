import { testDb } from "@poc/db/testing";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "../data/receive.server.ts";
import { trackDataOf } from "../test/data.ts";
import { scheduleEvent, scheduleRecord, testId } from "../test/events.ts";
import { location, renderAt } from "../test/render";

const db = await testDb<DB>();

const schedule = scheduleRecord({ payGroupId: testId("P") });
await receive(db, scheduleEvent(schedule));
const payRunId = (await trackDataOf(db).findScheduledPayRun(schedule.id))!;

describe("A Schedule's Pay run", () => {
  it("opens the Pay run's page", async () => {
    renderAt(`/schedules/${schedule.id}`, { db });

    expect(
      await screen.findByRole("table", { name: "Milestones" }),
    ).toBeInTheDocument();
    expect(location()).toBe(`/pay-runs/${payRunId}`);
  });

  it("is not found while Track holds no Pay run for the Schedule", async () => {
    renderAt(`/schedules/${testId("S")}`, { db });

    expect(
      await screen.findByRole("heading", { name: "Pay run not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("The link may be wrong, or you may not have access."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Pay runs" }),
    ).toHaveAttribute("href", "/pay-runs?view=active");
  });

  it("is not found for a User who may not see it", async () => {
    renderAt(`/schedules/${schedule.id}`, {
      db,
      grants: { "account:01KH0000000000000000000AC1": ["owner"] },
    });

    expect(
      await screen.findByRole("heading", { name: "Pay run not found" }),
    ).toBeInTheDocument();
  });

  it("refuses with a Retry when FGA doesn't answer, never Not found", async () => {
    // Its own boundary passes the refusal on to the root's, which React
    // reports as it rethrows.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    renderAt(`/schedules/${schedule.id}`, { db, unavailable: true });

    expect(
      await screen.findByRole("heading", { name: "Error page" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Pay run not found" }),
    ).toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
