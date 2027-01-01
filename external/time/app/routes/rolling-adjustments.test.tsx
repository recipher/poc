import { userContext } from "@poc/auth/react-router.server";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import { pickDate } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { beforeAll, describe, expect, it } from "vitest";

import {
  createEntitlementsData,
  entitlementsDataContext,
} from "../data/entitlements.server";
import type { TypeSettings } from "../lib/policies";
import type { RollingSetting } from "../lib/rolling-setting";
import { todayContext } from "../lib/today.server";
import { renderAt } from "../test/render";
import { ownerGrants, toolFixtures, type Worker } from "../test/tool-fixtures";
import { action } from "./entitlements";

// Adjustments to a Rolling period (ADR 0103): an Administrator makes one on
// a date in Entitlements, told which days it will count for, and its Worker
// reads it on their card. Each case takes its own Worker.

const team = await toolFixtures();
const { db, time, policies, approver, alice } = team;
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const today = "2026-06-15";

const settings = (setting: Partial<RollingSetting>): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "rolling",
    unit: "days",
    allowance: 5,
    length: { count: 12, unit: "months" },
    runs: "backward",
    proRate: false,
    ...setting,
  },
});

let carers: string;
let hourly: string;

beforeAll(async () => {
  const offered = async (name: string, setting: Partial<RollingSetting> = {}) =>
    (await team.offered(name, "leave", settings(setting))).id;
  carers = await offered("Carer’s leave");
  hourly = await offered("Hourly leave", {
    unit: "hours",
    allowance: 2400,
    runs: "forward",
  });
});

function opened(worker: Worker) {
  cleanup();
  renderAt(`/entitlements?q=${encodeURIComponent(worker.name)}`, time, {
    email: alice.email,
    policies,
    entitlements,
    today,
  });
}

/** The button that adjusts `worker`'s `type`. */
const cell = async (worker: Worker, type: string) =>
  within(await screen.findByRole("table", { name: "Entitlements" })).getByRole(
    "button",
    { name: new RegExp(`^Adjust ${worker.name}’s ${type}: `) },
  );

/** That dialog, opened from its button. */
async function dialogFor(worker: Worker, type: string) {
  fireEvent.click(await cell(worker, type));
  return within(await screen.findByRole("dialog"));
}
type Dialog = Awaited<ReturnType<typeof dialogFor>>;

const field = (dialog: Dialog, name: string) =>
  within(dialog.getByRole("group", { name: "Amount" })).getByRole(
    "spinbutton",
    { name },
  );
const type = (dialog: Dialog, name: string, value: string) =>
  fireEvent.change(field(dialog, name), { target: { value } });
const dates = (dialog: Dialog, value: string) =>
  pickDate(dialog.getByLabelText("Date"), value);
/** What the form would send as its date. */
const dated = (dialog: Dialog) =>
  dialog
    .getByRole("form", { name: "Adjustment" })
    .querySelector<HTMLInputElement>('input[name="date"]')!;

/** Gives `reason`, sends the form and waits for it to close. */
async function sends(dialog: Dialog, reason: string) {
  fireEvent.change(dialog.getByRole("textbox", { name: "Reason" }), {
    target: { value: reason },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
}

describe("Adjustments to a Rolling period", () => {
  it("is dated today unless changed, says which days it counts for, is countered on the same date, and lists both", async () => {
    const worker = await team.aWorker();
    opened(worker);
    expect(
      await screen.findByRole("columnheader", { name: "Rolling periods" }),
    ).toBeVisible();
    expect(await cell(worker, "Carer’s leave")).toHaveTextContent(
      "Carer’s leavein any 12 months5 days left",
    );

    const first = await dialogFor(worker, "Carer’s leave");
    expect(dated(first)).toHaveValue(today);
    expect(
      first.getByText(
        "It counts for each day from 15 Jun 2026 to 14 Jun 2027.",
      ),
    ).toBeVisible();
    await dates(first, "2026-03-01");
    expect(
      first.getByText("It counts for each day from 1 Mar 2026 to 28 Feb 2027."),
    ).toBeVisible();
    type(first, "Days", "1.5");
    expect(first.getByText(/^Left today/)).toHaveTextContent(
      "Left today: 5 days → 6.5 days",
    );
    await sends(first, "Long journeys");
    expect(await cell(worker, "Carer’s leave")).toHaveTextContent(
      "6.5 days left",
    );

    const second = await dialogFor(worker, "Carer’s leave");
    expect(
      second.getByRole("list", { name: "How it’s made up" }),
    ).toHaveTextContent(
      /^Allowance5 days.*Added 1.5 days on 1 Mar 2026: “Long journeys”.*Today, in any 12 months6.5 days$/,
    );
    fireEvent.click(second.getByRole("button", { name: /^Counter this/ }));
    expect(field(second, "Days")).toHaveValue(-1.5);
    expect(dated(second)).toHaveValue("2026-03-01");
    await sends(second, "Not needed");
    expect(await cell(worker, "Carer’s leave")).toHaveTextContent(
      /[^.]5 days left$/,
    );

    expect(
      within(screen.getByRole("region", { name: "Adjustments made" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringContaining(
        `−1.5 days${worker.name}, Carer’s leave, on 1 Mar 2026“Not needed”, Alice`,
      ),
      expect.stringContaining("+1.5 days"),
    ]);
  });

  it("makes up what today gives, not what leave booked later holds it to", async () => {
    const worker = await team.aWorker();
    await entitlements.addRollingAdjustment({
      workerId: worker.id,
      typeId: carers,
      date: "2025-09-01",
      unit: "days",
      amount: 2,
      reason: "A second relative",
    });
    // A period that no longer holds the Adjustment, but does hold today.
    await team.added(
      worker,
      { typeId: carers, firstDay: "2026-12-07", lastDay: "2026-12-11" },
      today,
    );
    opened(worker);

    const dialog = await dialogFor(worker, "Carer’s leave");
    const madeUp = dialog.getByRole("list", { name: "How it’s made up" });
    expect(madeUp).toHaveTextContent(
      /^Allowance5 days.*\+2 days.*Today, in any 12 months7 days$/,
    );
    expect(madeUp).not.toHaveTextContent("pro-rated");
    expect(dialog.getByText(/^Left today/)).toHaveTextContent("0 days");
  });

  it("says that it must be dated on or before the days over to clear them, and whether it does", async () => {
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: carers, firstDay: "2026-05-04", lastDay: "2026-05-12" },
      today,
    );
    opened(worker);

    const dialog = await dialogFor(worker, "Carer’s leave");
    expect(
      dialog.getByText(
        "Over now: 11–12 May 2026. To clear them, date it on or before those days.",
      ),
    ).toBeVisible();
    type(dialog, "Days", "2");
    expect(dialog.getByText("Over with it: 11–12 May 2026.")).toBeVisible();
    await dates(dialog, "2026-05-11");
    expect(dialog.getByText("With it, no day is over.")).toBeVisible();
    await sends(dialog, "A second relative");

    expect(await cell(worker, "Carer’s leave")).toHaveTextContent(
      "0 days left",
    );
  });

  it("is in hours and minutes for a Type in hours, forward, those not counting today listed apart", async () => {
    const worker = await team.aWorker();
    await team.added(
      worker,
      { typeId: hourly, firstDay: "2026-05-04", lastDay: "2026-05-04" },
      today,
    );
    const made = await entitlements.addRollingAdjustment({
      workerId: worker.id,
      typeId: hourly,
      date: "2027-05-04",
      unit: "hours",
      amount: -90,
      reason: "Too many",
    });
    expect(made.ok).toBe(true);
    opened(worker);

    const dialog = await dialogFor(worker, "Hourly leave");
    expect(
      dialog.getByText("It counts in the 12 months 4 May 2026 – 3 May 2027."),
    ).toBeVisible();
    const waiting = within(
      dialog.getByRole("list", { name: "Not counting today" }),
    );
    fireEvent.click(waiting.getByRole("button", { name: /^Counter this/ }));
    expect(field(dialog, "Hours")).toHaveValue(1);
    expect(field(dialog, "Minutes")).toHaveValue(30);
    expect(dialog.getByText(/^It waits for a new 12 months/)).toBeVisible();
    await sends(dialog, "Put back");

    expect(await entitlements.rollingAdjustmentsOf([worker.id])).toMatchObject([
      { amount: -90, date: "2027-05-04" },
      { amount: 90, date: "2027-05-04" },
    ]);
  });

  it("is in whole calendar days for a Type in them", async () => {
    const { id: typeId } = await team.offered(
      "Sick leave",
      "leave",
      settings({ unit: "calendarDays", allowance: 120 }),
    );
    const worker = await team.aWorker();
    opened(worker);

    const dialog = await dialogFor(worker, "Sick leave");
    expect(
      dialog.getByText("In whole calendar days, or negative to take away"),
    ).toBeVisible();
    type(dialog, "Days", "1.5");
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));
    expect(
      await dialog.findByText(
        "Whole calendar days, added or taken away, never 0",
      ),
    ).toBeVisible();
    type(dialog, "Days", "10");
    expect(dialog.getByText(/^Left today/)).toHaveTextContent(
      "Left today: 120 calendar days → 130 calendar days",
    );
    await sends(dialog, "A long illness");

    expect(await entitlements.rollingAdjustmentsOf([worker.id])).toMatchObject([
      { typeId, unit: "calendarDays", amount: 10 },
    ]);
  });

  it("refuses no amount, no reason and a date before they started, keeping the dialog open", async () => {
    const worker = await team.aWorker();
    opened(worker);

    const dialog = await dialogFor(worker, "Carer’s leave");
    // The picker always gives a date, so as another page might send none.
    dated(dialog).value = "";
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));
    expect(
      await dialog.findByText("Days in halves, added or taken away, never 0"),
    ).toBeVisible();
    expect(dialog.getByText("Say why: the Worker reads it")).toBeVisible();
    expect(dialog.getByText("Give the date it counts by")).toBeVisible();

    type(dialog, "Days", "1");
    await expect(dates(dialog, "2020-01-05")).rejects.toThrow(/doesn't offer/);
    fireEvent.keyDown(screen.getByRole("grid"), { key: "Escape" });
    fireEvent.change(dialog.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Early" },
    });
    // Nor does it offer that day, so as another page might send it.
    dated(dialog).value = "2020-01-05";
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));
    expect(
      await dialog.findByText("That’s before their Start date"),
    ).toBeVisible();
  });

  it("shows its Worker its reason, and the date it stops counting, never saying Rolling period", async () => {
    const worker = await team.aWorker();
    await entitlements.addRollingAdjustment({
      workerId: worker.id,
      typeId: carers,
      date: "2026-03-02",
      unit: "days",
      amount: 1,
      reason: "A second relative",
    });
    cleanup();
    renderAt("/", time, {
      email: worker.email,
      grants: ownerGrants(worker),
      policies,
      timeOff: team.timeOffOf(worker),
      today,
    });

    const card = within(
      await screen.findByRole("region", { name: "Balances" }),
    ).getByRole("listitem", { name: "Carer’s leave" });
    expect(card).toHaveTextContent("6 days left of 6 days");
    expect(card).toHaveTextContent(
      "Added 1 day on 2 Mar 2026: “A second relative”.",
    );
    expect(within(card).getByRole("row")).toHaveTextContent(
      "2 Mar 20275 days left1 day added stops counting",
    );
    expect(document.body).not.toHaveTextContent(/rolling/i);
  });
});

describe("who may make or read them", () => {
  it("shows a colleague nothing of them, in Entitlements or on the Worker's page", async () => {
    const [worker, colleague] = [await team.aWorker(), await team.aWorker()];
    await entitlements.addRollingAdjustment({
      workerId: worker.id,
      typeId: carers,
      date: today,
      unit: "days",
      amount: 2,
      reason: "A second relative",
    });
    for (const url of ["/entitlements", `/team/${worker.id}/time-off`]) {
      cleanup();
      renderAt(url, time, {
        email: colleague.email,
        grants: ownerGrants(colleague),
        policies,
        entitlements,
        timeOff: approver,
        today,
      });
      expect(
        await screen.findByRole("heading", { name: /not (permitted|found)/i }),
      ).toBeVisible();
      expect(document.body).not.toHaveTextContent("A second relative");
    }
  });

  it("refuses one by anyone FGA no longer says is an Administrator", async () => {
    const worker = await team.aWorker();
    const context = new RouterContextProvider();
    context.set(entitlementsDataContext, entitlements);
    context.set(userContext, alice);
    context.set(todayContext, today);
    // Reads that lag still say she is; a write asks afresh.
    context.set(fgaContext, fakeAsker({}, { stale: administratorGrants() }));
    const body = new FormData();
    for (const [name, value] of Object.entries({
      intent: "add-rolling-adjustment",
      workerId: worker.id,
      typeId: carers,
      unit: "days",
      amountDays: "5",
      date: today,
      reason: "Sneaky",
    })) {
      body.set(name, value);
    }

    await expect(
      action({
        request: new Request("http://time.test/entitlements", {
          method: "POST",
          body,
        }),
        context,
        params: {},
      } as unknown as Parameters<typeof action>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(await approver.rollingAdjustments(worker.id)).toEqual([]);
  });
});
