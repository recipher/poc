import { userContext } from "@poc/auth/react-router.server";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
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
import { todayContext } from "../lib/today.server";
import type { OccasionSetting, TypeSettings } from "../lib/policies";
import { renderAt } from "../test/render";
import { ownerGrants, toolFixtures, type Worker } from "../test/tool-fixtures";
import { action } from "./entitlements";

// Adjustments to an Occasion (ADR 0103): an Administrator makes one in
// Entitlements, and its Worker reads it on their card. Each case takes its
// own Worker.

const team = await toolFixtures();
const { db, time, policies, approver, alice } = team;
const entitlements = createEntitlementsData(db, alice, memoryPublisher());
const today = "2026-06-15";

const perOccasion = (setting: Partial<OccasionSetting> = {}): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: { allowance: 3, deadline: null, mostBlocks: null },
    ...setting,
  },
});

let bereavement: string;
let caring: string;
let marriage: string;
let hourly: string;
let unlimited: string;

beforeAll(async () => {
  const offered = async (name: string, setting?: Partial<OccasionSetting>) =>
    (await team.offered(name, "leave", perOccasion(setting))).id;
  bereavement = await offered("Bereavement leave");
  caring = await offered("Caring leave", {
    unit: "weeks",
    gives: { allowance: 2, deadline: null, mostBlocks: null },
  });
  marriage = await offered("Marriage leave", {
    unit: "calendarDays",
    gives: { allowance: 15, deadline: null, mostBlocks: null },
  });
  hourly = await offered("Hourly leave", {
    unit: "hours",
    gives: { allowance: 960, deadline: null, mostBlocks: null },
  });
  unlimited = await offered("Emergency leave", {
    gives: { allowance: null, deadline: null, mostBlocks: null },
  });
});

/** A day of leave of `typeId` for something on 2 June 2026. */
const asked = (worker: Worker, typeId: string, day = "2026-07-07") =>
  team.added(
    worker,
    {
      typeId,
      firstDay: day,
      lastDay: day,
      newOccasion: { date: "2026-06-02" },
    },
    today,
  );

/** Entitlements as alice, an Administrator, `worker` alone listed. */
function opened(worker: Worker) {
  cleanup();
  renderAt(`/entitlements?q=${encodeURIComponent(worker.name)}`, time, {
    email: alice.email,
    policies,
    entitlements,
    today,
  });
}

/** The button that adjusts `worker`'s `type` for 2 June 2026. */
const cell = async (worker: Worker, type: string) =>
  within(await screen.findByRole("table", { name: "Entitlements" })).getByRole(
    "button",
    {
      name: new RegExp(`^Adjust ${worker.name}’s ${type}, 2 Jun 2026`),
    },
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

describe("Adjustments to an Occasion", () => {
  it("lists each by its Type and date, and none whose Time off is all Cancelled", async () => {
    const worker = await team.aWorker();
    await asked(worker, bereavement);
    const cancelled = await asked(worker, caring, "2026-07-14");
    await team
      .timeOffOf(worker)
      .cancelOwnTimeOff({ id: cancelled.id, workerId: worker.id }, today);
    opened(worker);

    expect(await cell(worker, "Bereavement leave")).toHaveTextContent(
      "Bereavement leave2 Jun 20262 days left",
    );
    expect(
      screen.getByRole("columnheader", { name: "What it’s for" }),
    ).toBeVisible();
    expect(document.body).not.toHaveTextContent(/occasion/i);
    expect(screen.queryByRole("button", { name: /Caring leave/ })).toBeNull();
  });

  it("makes one with a reason, counters it with the opposite amount, and lists both", async () => {
    const worker = await team.aWorker();
    await asked(worker, bereavement);
    opened(worker);

    const first = await dialogFor(worker, "Bereavement leave");
    type(first, "Days", "1.5");
    expect(first.getByText(/→/)).toHaveTextContent(
      "Bereavement leave, 2 Jun 2026: 3 days → 4.5 days",
    );
    expect(document.body).not.toHaveTextContent(/occasion/i);
    await sends(first, "A long journey");
    expect(await cell(worker, "Bereavement leave")).toHaveTextContent(
      "3.5 days left",
    );

    const second = await dialogFor(worker, "Bereavement leave");
    fireEvent.click(second.getByRole("button", { name: /^Counter this/ }));
    expect(field(second, "Days")).toHaveValue(-1.5);
    await sends(second, "It was next door");
    expect(await cell(worker, "Bereavement leave")).toHaveTextContent(
      /2 days left$/,
    );

    expect(
      within(screen.getByRole("region", { name: "Adjustments made" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringContaining(
        `−1.5 days${worker.name}, Bereavement leave, 2 Jun 2026“It was next door”, Alice`,
      ),
      expect.stringContaining("+1.5 days"),
    ]);
  });

  it("counters in the Occasion's unit: weeks and days, hours and minutes", async () => {
    const worker = await team.aWorker();
    for (const [typeId, day, amount] of [
      [caring, "2026-07-07", 9],
      [hourly, "2026-07-14", -90],
    ] as const) {
      const { occasionId } = await asked(worker, typeId, day);
      const made = await entitlements.addOccasionAdjustment({
        workerId: worker.id,
        occasionId: occasionId!,
        amount,
        reason: "Wrong",
      });
      expect(made.ok).toBe(true);
    }
    opened(worker);

    // 2 weeks and 9 days, less the day asked for.
    expect(await cell(worker, "Caring leave")).toHaveTextContent(
      "3 weeks 1 day left",
    );
    const weeks = await dialogFor(worker, "Caring leave");
    const madeUp = weeks.getByRole("list", { name: "How it’s made up" });
    expect(madeUp).toHaveTextContent(/^Allowance2 weeks/);
    expect(madeUp).toHaveTextContent(/Given for this3 weeks 2 days$/);
    expect(madeUp).not.toHaveTextContent("pro-rated");
    fireEvent.click(weeks.getByRole("button", { name: /^Counter this/ }));
    expect(field(weeks, "Weeks")).toHaveValue(-1);
    expect(field(weeks, "Days")).toHaveValue(-2);
    await sends(weeks, "Put back");
    const hours = await dialogFor(worker, "Hourly leave");
    fireEvent.click(hours.getByRole("button", { name: /^Counter this/ }));
    expect(field(hours, "Hours")).toHaveValue(1);
    expect(field(hours, "Minutes")).toHaveValue(30);
    await sends(hours, "Put back");

    const [one, other] = (
      await entitlements.occasionsOf([worker.id], today)
    ).get(worker.id)!;
    for (const { adjustments } of [one!, other!]) {
      expect(adjustments).toHaveLength(2);
      expect(adjustments[0]!.amount + adjustments[1]!.amount).toBe(0);
    }
  });

  it("is made in whole calendar days, saying so", async () => {
    const worker = await team.aWorker();
    await asked(worker, marriage);
    opened(worker);

    const dialog = await dialogFor(worker, "Marriage leave");
    type(dialog, "Days", "1.5");
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));
    expect(
      await dialog.findByText(
        "Whole calendar days, added or taken away, never 0",
      ),
    ).toBeVisible();
    type(dialog, "Days", "2");
    expect(dialog.getByText("17 calendar days")).toBeVisible();
    await sends(dialog, "Married abroad");

    expect(await cell(worker, "Marriage leave")).toHaveTextContent(
      "16 calendar days",
    );
    expect(await screen.findByText("+2 calendar days")).toBeVisible();
  });

  it("refuses no amount and no reason, keeping the dialog open", async () => {
    const worker = await team.aWorker();
    await asked(worker, bereavement);
    opened(worker);

    const dialog = await dialogFor(worker, "Bereavement leave");
    type(dialog, "Days", "0.25");
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    expect(
      await dialog.findByText("Days in halves, added or taken away, never 0"),
    ).toBeVisible();
    expect(dialog.getByText("Say why: the Worker reads it")).toBeVisible();
  });

  it("says one with no fixed amount takes none", async () => {
    const worker = await team.aWorker();
    await asked(worker, unlimited);
    opened(worker);

    expect(await cell(worker, "Emergency leave")).toHaveTextContent(
      "No fixed amount",
    );
    const dialog = await dialogFor(worker, "Emergency leave");
    expect(
      dialog.getByText(
        "There’s no fixed amount for this, so it takes no Adjustments.",
      ),
    ).toBeVisible();
    expect(dialog.queryByRole("form")).toBeNull();
  });

  it("shows its Worker the amount and its reason on their card, never saying Occasion", async () => {
    const worker = await team.aWorker();
    const { occasionId } = await asked(worker, bereavement);
    await entitlements.addOccasionAdjustment({
      workerId: worker.id,
      occasionId: occasionId!,
      amount: 2,
      reason: "A long journey",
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
    ).getByRole("listitem", { name: "Bereavement leave" });
    expect(card).toHaveTextContent("4 days left");
    expect(card).toHaveTextContent("Added 2 days: “A long journey”.");
    expect(document.body).not.toHaveTextContent(/occasion/i);
  });
});

describe("who may make or read them", () => {
  it("shows a colleague nothing of them, in Entitlements or on the Worker's page", async () => {
    const [worker, colleague] = [await team.aWorker(), await team.aWorker()];
    const { occasionId } = await asked(worker, bereavement);
    await entitlements.addOccasionAdjustment({
      workerId: worker.id,
      occasionId: occasionId!,
      amount: 2,
      reason: "A long journey",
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
      expect(document.body).not.toHaveTextContent("A long journey");
    }
  });

  it("refuses one by anyone FGA no longer says is an Administrator", async () => {
    const worker = await team.aWorker();
    const { occasionId } = await asked(worker, bereavement);
    const context = new RouterContextProvider();
    context.set(entitlementsDataContext, entitlements);
    context.set(userContext, alice);
    context.set(todayContext, today);
    // Reads that lag still say she is; a write asks afresh.
    context.set(fgaContext, fakeAsker({}, { stale: administratorGrants() }));
    const body = new FormData();
    for (const [name, value] of Object.entries({
      intent: "add-occasion-adjustment",
      workerId: worker.id,
      occasionId: occasionId!,
      unit: "days",
      amountDays: "5",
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
    const [occasion] = await approver.occasions(worker.id, today);
    expect(occasion!.adjustments).toEqual([]);
  });
});
