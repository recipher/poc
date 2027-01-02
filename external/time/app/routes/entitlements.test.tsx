import { userContext } from "@poc/auth/react-router.server";
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { fgaContext } from "@poc/fga/react-router.server";
import { administratorGrants, fakeAsker } from "@poc/fga/testing";
import { findToast } from "@poc/ui/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { RouterContextProvider } from "react-router";
import { useNudges } from "@poc/nudge/react-router";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  createEntitlementsData,
  entitlementsDataContext,
} from "../data/entitlements.server";
import { readAdjustments } from "../data/held-adjustments.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import {
  insertYearlyAddition,
  readYearlyAdditions,
} from "../data/yearly-additions.server";
import { createTimeData } from "../data/workers.server";
import { todayContext } from "../lib/today.server";
import { location, renderAt } from "../test/render";
import { chooseOption } from "../test/select";
import { setUpDay } from "../test/set-up-day.ts";
import { worker } from "../test/worker.ts";
import { show, shows } from "../test/carry-overs-filter";
import { chips } from "../test/list";
import { action } from "./entitlements";
import { expiryDateOf } from "../lib/carry-overs";
import { doesNotCount, noCarryOver, unlimited } from "../lib/policies";

// The Entitlements Section and its Adjustments. Each case uses its own
// Workers, so none clashes with another's.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const sanne = worker("Sanne Visser");

let annual: { id: string };
let lieu: { id: string };

beforeAll(async () => {
  const { id } = await policies.defaultPolicy();
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  const lieuAdded = await policies.addType({
    name: "Time off in lieu",
    family: "leave",
  });
  const sickness = await policies.addType({
    name: "Sickness",
    family: "absence",
  });
  if (!added.ok || !lieuAdded.ok || !sickness.ok) throw new Error("Refused");
  annual = added.value;
  lieu = { id: lieuAdded.value.id };
  await policies.setPolicyType(
    id,
    annual.id,
    {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    },
    setUpDay,
  );
  await policies.setPolicyType(
    id,
    lieuAdded.value.id,
    {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 0, carryOver: noCarryOver },
    },
    setUpDay,
  );
  await policies.setPolicyType(
    id,
    sickness.value.id,
    {
      approval: false,
      backdating: "unlimited",
      counting: doesNotCount,
    },
    setUpDay,
  );
});

function open(url: string, today?: string) {
  renderAt(url, data, {
    email: alice.email,
    policies,
    entitlements,
    ...(today ? { today } : {}),
  });
}

async function adjusted(workerId: string, days: number, reason: string) {
  const made = await entitlements.addAdjustment(
    { workerId, typeId: annual.id, days, reason, leaveYear: "this" },
    "2026-06-15",
  );
  if (!made.ok) throw new Error(`${reason} was refused`);
}

/** The table of Entitlements, once it shows. */
const table = async () =>
  within(await screen.findByRole("table", { name: "Entitlements" }));

/** The Workers the table lists, in order. */
const workerNames = async () =>
  (await table())
    .getAllByRole("rowheader")
    .map((cell) => within(cell).getByRole("link").textContent);

/** The cell of `name`'s Entitlement of `type`, a button. */
const cell = async (name: string, type = "Annual leave") =>
  (await table()).getByRole("button", { name: `Adjust ${name}’s ${type}` });

/** The Adjustments listed beneath the table. */
const listed = async () =>
  within(await screen.findByRole("region", { name: /Adjustments/ }))
    .queryAllByRole("listitem")
    .map((item) => item.textContent);

describe("the Entitlements Section", () => {
  it("listens for no Nudges", async () => {
    vi.mocked(useNudges).mockClear();
    open("/entitlements");

    await workerNames();
    expect(useNudges).not.toHaveBeenCalled();
  });

  it("lists Workers by name, with the Types that count for the Leave year each is in", async () => {
    open("/entitlements");

    const names = await workerNames();
    expect(names.slice(0, 3)).toEqual([
      "Aigerim Seitkali",
      "Aminata Diop",
      "Andrés Paredes",
    ]);
    expect(
      (await table())
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Worker", "Leave year", "Annual leave", "Time off in lieu"]);
    expect(await cell("Aigerim Seitkali")).toHaveTextContent(/^25$/);
  });

  it("searches by name, Account or Country, and pages, keeping both in the query", async () => {
    open("/entitlements?q=japan");

    expect(await workerNames()).toContain("Kenji Watanabe");
    fireEvent.change(
      await screen.findByRole("searchbox", { name: "Search Workers" }),
      { target: { value: "acme" } },
    );
    await waitFor(() => expect(location()).toBe("/entitlements?q=acme"));
    await waitFor(async () =>
      expect(await workerNames()).toContain("Sanne Visser"),
    );
  });

  it("pages, keeping the search", async () => {
    open("/entitlements");

    fireEvent.click(await screen.findByRole("link", { name: /Next/ }));

    await waitFor(() => expect(location()).toBe("/entitlements?page=2"));
  });

  it("shows the last page for one past it, without waiting for more", async () => {
    open("/entitlements?page=99");

    expect(await workerNames()).not.toEqual([]);
    // Longer than a load takes to be noticed.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByText("Loading Workers…")).not.toBeInTheDocument();
    expect(document.querySelector("[data-dimmed]")).toBeNull();
  });

  it("shows where an Entitlement differs from the Allowance, and its sum", async () => {
    const lotte = worker("Lotte Peeters");
    await adjusted(lotte.id, 3, "Carried over from last year");
    open("/entitlements?q=lotte");

    const shown = await cell("Lotte Peeters");
    expect(shown).toHaveTextContent("28");
    expect(shown).toHaveTextContent("25 +3");
  });

  it("gives the Allowance and each Yearly addition, with its reason, lines of their own", async () => {
    const { id: workerId, country } = worker("Lily Wale");
    await db.transaction().execute(async (trx) => {
      for (const [days, reason] of [
        [5, "Extra days by law"],
        [2, "Long service"],
      ] as const) {
        await insertYearlyAddition(
          trx,
          {
            workerId,
            typeId: annual.id,
            country,
            days,
            firstYearStart: "2026-01-01",
            lastYearStart: null,
            reason,
          },
          alice,
        );
      }
    });
    open("/entitlements?q=lily");

    const shown = await cell("Lily Wale");
    expect(shown).toHaveTextContent("32");
    expect(shown).toHaveTextContent("25 +5 yearly +2 yearly");
    fireEvent.click(shown);
    const entries = await madeUp();
    expect(entries[0]).toMatch(/^Allowance.*25$/);
    expect(entries[1]).toMatch(/^Yearly addition.*Extra days by law.*\+5$/);
    expect(entries[2]).toMatch(/^Yearly addition.*Long service.*\+2$/);
    expect(entries.at(-1)).toMatch(/^Entitlement.*32 days$/);
  });

  it("says what a Leaving date takes off the Allowance and the Yearly additions together", async () => {
    const { id: workerId, country } = worker("Gabriela Andrade");
    await db
      .updateTable("workerCopies")
      .set({ leavingDate: "2026-06-30" })
      .where("id", "=", workerId)
      .execute();
    await db.transaction().execute((trx) =>
      insertYearlyAddition(
        trx,
        {
          workerId,
          typeId: annual.id,
          country,
          days: 5,
          firstYearStart: "2026-01-01",
          lastYearStart: null,
          reason: "Extra days by law",
        },
        alice,
      ),
    );
    open("/entitlements?q=gabriela");

    // 181 of the year's 365 days: 30 × 181/365 = 14.9, to the next half day.
    fireEvent.click(await cell("Gabriela Andrade"));
    const entries = await madeUp();
    expect(entries.slice(0, 2)).toEqual([
      "Allowance25",
      "Yearly addition“Extra days by law”+5",
    ]);
    expect(entries[2]).toMatch(/^Pro-rated.*30 Jun 2026.*[-−]15$/);
    expect(entries.at(-1)).toMatch(/^Entitlement.*15 days$/);
  });

  it("shows Floating Holidays in a cell's sum, and as their own figure in how it's made up", async () => {
    const ireland = await policies.addPolicy({
      country: "IE",
      region: null,
      accountId: null,
    });
    if (!ireland.ok) throw new Error("Ireland was refused");
    await policies.setHolidays(
      ireland.value.id,
      {
        kind: "floating",
        typeId: annual.id,
      },
      "2026-06-15",
    );
    open("/entitlements?q=aoife");

    // Ireland's 9 Holidays on a weekday in 2026: St Stephen's Day is a Saturday.
    const shown = await cell("Aoife Byrne");
    expect(shown).toHaveTextContent("34");
    expect(shown).toHaveTextContent("25 +9 Holidays");

    fireEvent.click(shown);
    const entries = await madeUp();
    expect(entries[0]).toMatch(/^Allowance.*25$/);
    expect(entries[1]).toMatch(
      /^Floating Holidays.*Holidays float: 9 fall on a Working day this Leave year, adding 9 days\.\+9$/,
    );
    expect(entries.at(-1)).toMatch(/^Entitlement.*34 days$/);
  });

  it("gives the service behind an Allowance by Steps and the next Step in how it's made up, not the cell", async () => {
    const japan = await policies.addPolicy({
      country: "JP",
      region: null,
      accountId: null,
    });
    if (!japan.ok) throw new Error("Japan was refused");
    const set = await policies.setPolicyType(
      japan.value.id,
      annual.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: noCarryOver,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 84, allowance: 27 },
              { months: 96, allowance: 28 },
              { months: 108, allowance: 29 },
            ],
          },
        },
      },
      setUpDay,
    );
    if (!set.ok) throw new Error("The Steps were refused");
    // Employed since 2 September 2019, with service from 1 March before.
    await owner
      .updateTable("workerCopies")
      .set({ serviceDate: "2019-03-01" })
      .where("id", "=", worker("Kenji Watanabe").id)
      .execute();
    open("/entitlements?q=kenji", "2026-06-15");

    const shown = await cell("Kenji Watanabe");
    expect(shown).toHaveTextContent(/^27$/);

    fireEvent.click(shown);
    const entries = await madeUp();
    expect(entries[0]).toBe(
      "AllowanceTheir Allowance is 27 days because they reached 7 years’ service on 1 Mar 2026, and it counts for the whole of this Leave year.Service counts from 1 Mar 2019, before the Start date.The next Step gives 28 days from 1 Jan 2027.27",
    );
  });

  it("says None yet and what's to come in a cell whose part year gives nothing", async () => {
    const iceland = await policies.addPolicy({
      country: "IS",
      region: null,
      accountId: null,
    });
    if (!iceland.ok) throw new Error("Iceland was refused");
    await policies.setLeaveYear(iceland.value.id, {
      from: "startDate",
      months: 6,
    });
    await policies.setPolicyType(
      iceland.value.id,
      annual.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 10,
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    const moved = worker("Catalina Muñoz");
    await owner
      .updateTable("workerCopies")
      .set({ country: "IS", startDate: "2026-10-01" })
      .where("id", "=", moved.id)
      .execute();
    open(`/entitlements?q=${encodeURIComponent(moved.name)}`, "2026-11-02");

    expect(await cell(moved.name)).toHaveTextContent(
      /^None yet10 days from 1 Apr 2027$/,
    );
    fireEvent.click(await cell(moved.name));
    expect((await madeUp())[0]).toBe(
      "Allowance10 a Leave year. The day after the Waiting period, 1 Apr 2027, is after this Leave year, so there’s none of it.0",
    );
  });

  it("makes an Adjustment from a cell, this Leave year or the next, with a reason", async () => {
    const tendai = worker("Tendai Moyo");
    open("/entitlements?q=tendai");

    fireEvent.click(await cell("Tendai Moyo"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByRole("heading", {
        name: "Adjust Tendai Moyo’s Annual leave",
      }),
    ).toBeVisible();
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Days" }), {
      target: { value: "-1.5" },
    });
    fireEvent.click(
      dialog.getByRole("radio", { name: /Next Leave year, 1 Jan 2027/ }),
    );
    fireEvent.change(dialog.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Taken in advance" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    // This Leave year's Entitlement is as it was; the list says it's the next's.
    expect(await cell("Tendai Moyo")).toHaveTextContent(/^25$/);
    expect(await listed()).toEqual([
      expect.stringMatching(
        /^−1\.5 days?Tendai Moyo, Annual leave, Leave year from 1 Jan 2027“Taken in advance”, Alice, \d+ \w+ \d{4}, \d\d:\d\d$/,
      ),
    ]);
    expect(await readAdjustments(db, [tendai.id])).toMatchObject([
      { days: -1.5, leaveYearStart: "2027-01-01" },
    ]);
  });

  it("says next Leave year's Entitlement is expected where what this one earns is taken only from it", async () => {
    const leave = await policies.addType({
      name: "Next-year leave",
      family: "leave",
    });
    if (!leave.ok) throw new Error("Refused");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      leave.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 20,
          accrual: "monthly",
          canBeTaken: "nextYear",
          carryOver: {
            ...noCarryOver,
            tiers: [{ cap: unlimited, expiryMonths: 12 }],
          },
        },
      },
      setUpDay,
    );
    open("/entitlements?q=tendai");
    fireEvent.click(await cell("Tendai Moyo", "Next-year leave"));
    const dialog = within(await screen.findByRole("dialog"));
    const says = (text: string) =>
      dialog.getByText(
        (_, element) =>
          element?.tagName === "P" && element.textContent === text,
      );
    expect(says("Next-year leave Entitlement: 0 days")).toBeVisible();
    fireEvent.click(dialog.getByRole("radio", { name: /Next Leave year/ }));
    expect(
      says("Next-year leave Entitlement: 20 days, expected"),
    ).toBeVisible();
    await policies.setPolicyType(
      id,
      leave.value.id,
      { approval: true, backdating: "none", counting: doesNotCount },
      setUpDay,
    );
  });

  it("makes an Adjustment to a Type counted in hours in hours and minutes, the cell and list in hours", async () => {
    const kazakhstan = await policies.addPolicy({
      country: "KZ",
      region: null,
      accountId: null,
    });
    const hours = await policies.addType({
      name: "Hours off",
      family: "leave",
    });
    if (!kazakhstan.ok || !hours.ok) throw new Error("Refused");
    await policies.setPolicyType(
      kazakhstan.value.id,
      hours.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 6000,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    open("/entitlements?q=aigerim");

    expect(await cell("Aigerim Seitkali", "Hours off")).toHaveTextContent(
      /^100h$/,
    );
    fireEvent.click(await cell("Aigerim Seitkali", "Hours off"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByRole("spinbutton", { name: "Days" })).toBeNull();
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Hours" }), {
      target: { value: "1" },
    });
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Minutes" }), {
      target: { value: "30" },
    });
    expect(dialog.getByText(/Hours off Entitlement: 100h/)).toHaveTextContent(
      "Hours off Entitlement: 100h → 101h 30m",
    );
    fireEvent.change(dialog.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Overtime" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await cell("Aigerim Seitkali", "Hours off")).toHaveTextContent(
      "101h 30m",
    );
    expect(await listed()).toEqual([
      expect.stringMatching(/^\+1h 30mAigerim Seitkali, Hours off/),
    ]);
  });

  it("refuses 0 days, days that aren't halves, and no reason, keeping the dialog open", async () => {
    open("/entitlements?q=mariana");

    fireEvent.click(await cell("Mariana Quispe"));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Days" }), {
      target: { value: "0" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    expect(
      await dialog.findByText("Days in halves, added or taken away, never 0"),
    ).toBeVisible();
    expect(dialog.getByText("Say why: the Worker reads it")).toBeVisible();
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("lists a chosen Worker's Adjustments alone, newest first, keeping the search", async () => {
    const luka = worker("Luka Kovačević");
    await adjusted(luka.id, 2, "Worked a Holiday");
    await adjusted(luka.id, -2, "Booked in error");
    await adjusted(worker("Kenji Watanabe").id, 1, "Not Luka's");
    open("/entitlements?q=brightside");

    fireEvent.click(
      (await table()).getByRole("link", { name: "Luka Kovačević" }),
    );

    await waitFor(() =>
      expect(location()).toBe(`/entitlements?q=brightside&worker=${luka.id}`),
    );
    await waitFor(async () =>
      expect(await listed()).toEqual([
        expect.stringContaining("“Booked in error”"),
        expect.stringContaining("“Worked a Holiday”"),
      ]),
    );
  });

  it("lists the newest 20 among the Workers matched, with Show more", async () => {
    const sefo = worker("Sefo Tuilagi");
    for (let made = 1; made <= 21; made++) {
      await adjusted(sefo.id, 0.5, `Adjustment ${made}`);
    }
    open("/entitlements?q=sefo");

    await waitFor(async () => expect(await listed()).toHaveLength(20));
    expect((await listed())[0]).toContain("“Adjustment 21”");
    fireEvent.click(screen.getByRole("link", { name: "Show more" }));

    await waitFor(async () => expect(await listed()).toHaveLength(21));
    expect(screen.queryByRole("link", { name: "Show more" })).toBeNull();
  });
});

/**
 * Recorded Annual leave of `workerId`, a whole day on each of `dates`.
 */
async function recorded(workerId: string, id: string, dates: string[]) {
  await owner
    .insertInto("timeOff")
    .values({
      id,
      workerId,
      typeId: annual.id,
      state: "recorded",
      firstDay: dates[0]!,
      lastDay: dates.at(-1)!,
      createdBy: alice,
      updatedBy: alice,
    })
    .execute();
  await owner
    .insertInto("timeOffDays")
    .values(
      dates.map((date) => ({ timeOffId: id, date, amount: "1", minutes: 480 })),
    )
    .execute();
}

/**
 * A Carry-over of `workerId`'s Annual leave, made on 1 January 2026 out of
 * 2025 (or the year `from` to `to`), of `days` from `leftOver`, by a cap
 * of 5 for `expiryMonths`, a deficit carrying where `deficitCarries`; or
 * of the Type with `typeId`.
 */
async function carried(
  workerId: string,
  id: string,
  {
    days,
    leftOver = days,
    expiryMonths = 3,
    deficitCarries = false,
    cap = 5,
    from = "2025-01-01",
    to = "2025-12-31",
    fixedAt = null,
    typeId = annual.id,
  }: {
    days: number;
    leftOver?: number;
    expiryMonths?: number | null;
    deficitCarries?: boolean;
    cap?: number | null;
    from?: string;
    to?: string;
    fixedAt?: Date | null;
    typeId?: string;
  },
) {
  const anchor = to === "2025-12-31" ? "2026-01-01" : "2026-07-01";
  await owner
    .insertInto("carryOvers")
    .values({
      id,
      workerId,
      typeId,
      yearFirstDay: from,
      yearLastDay: to,
      anchor,
      deficitCarries,
      allowance: "25",
      leftOver: String(leftOver),
      deficit: String(Math.min(days, 0)),
      madeAt: new Date("2026-01-01T00:05:00Z"),
      fixedAt,
    })
    .execute();
  await owner
    .insertInto("carryOverTierParts")
    .values({
      carryOverId: id,
      tier: 1,
      cap: cap === null ? null : String(cap),
      expiryMonths,
      useBy: expiryDateOf(anchor, expiryMonths),
      days: String(Math.max(days, 0)),
    })
    .execute();
}

/** The Adjustment dialog, once it shows. */
const dialog = async () => within(await screen.findByRole("dialog"));

/** How the dialog says the Entitlement is made up, entry by entry. */
const madeUp = async () =>
  within((await dialog()).getByRole("list", { name: "How it’s made up" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("Carry-overs in the Entitlements Section", () => {
  // 5 days carried of 7.5 left, to use by 31 March: Time off on 19
  // January and 2 March uses 2 of them, so 3 lapse.
  const oliver = worker("Oliver Bennett");
  // 5 carried of 7.5, all used; fixed again in January.
  const hannah = worker("Hannah Price");
  // 1.5 days over, written off.
  const callum = worker("Callum Reid");
  // 2 days over, carried.
  const ines = worker("Inês Carvalho");
  // 3 carried of 3, all booked before the expiry date.
  const joao = worker("João Ferreira");
  // A Leave year to 30 June 2026 with a Carry-over.
  const rosa = worker("Rosa Tzul");

  beforeAll(async () => {
    await carried(oliver.id, "01KH000000000000000000EB01", {
      days: 5,
      leftOver: 7.5,
    });
    await recorded(oliver.id, "01KH000000000000000000EB02", ["2026-01-19"]);
    await recorded(oliver.id, "01KH000000000000000000EB03", ["2026-03-02"]);
    await carried(hannah.id, "01KH000000000000000000EH01", {
      days: 5,
      leftOver: 7.5,
      fixedAt: new Date("2026-01-20T10:00:00Z"),
    });
    await owner
      .insertInto("history")
      .values({
        id: "01KH000000000000000000EH02",
        recordKind: "carry-over",
        recordId: "01KH000000000000000000EH01",
        version: 2,
        kind: "edited",
        author: JSON.stringify(SYSTEM),
        before: JSON.stringify({ leftOver: 9 }),
        after: JSON.stringify({ leftOver: 7.5 }),
        reason: "Time off in the year changed",
        at: new Date("2026-01-20T10:00:00Z"),
      })
      .execute();
    await recorded(hannah.id, "01KH000000000000000000EH03", [
      "2026-02-02",
      "2026-02-03",
      "2026-02-04",
      "2026-02-05",
      "2026-02-06",
    ]);
    await carried(callum.id, "01KH000000000000000000EC01", {
      days: 0,
      leftOver: -1.5,
    });
    await carried(ines.id, "01KH000000000000000000EK01", {
      days: -2,
      expiryMonths: null,
      deficitCarries: true,
    });
    await carried(joao.id, "01KH000000000000000000EJ01", { days: 3 });
    await recorded(joao.id, "01KH000000000000000000EJ02", [
      "2026-03-16",
      "2026-03-17",
      "2026-03-18",
    ]);
    await carried(rosa.id, "01KH000000000000000000ER01", {
      days: 0,
      leftOver: 0,
      from: "2025-07-01",
      to: "2026-06-30",
    });
  });

  it("adds the days carried to a cell's sum, with a status line amber while some are unused within 28 days of the expiry date", async () => {
    open("/entitlements?q=oliver", "2026-02-09");

    const shown = await cell("Oliver Bennett");
    expect(shown).toHaveTextContent(/^30/);
    expect(within(shown).getByText("25 +5 carried from 2025")).toBeVisible();
    expect(within(shown).getByText("3 unused, use by 31 Mar")).not.toHaveClass(
      "text-warning-text",
    );
    cleanup();

    open("/entitlements?q=oliver", "2026-03-03");

    expect(
      within(await cell("Oliver Bennett")).getByText("3 unused, use by 31 Mar"),
    ).toHaveClass("text-warning-text");
  });

  it("takes off and says what lapsed once the expiry date has passed", async () => {
    open("/entitlements?q=oliver");

    const shown = await cell("Oliver Bennett");
    expect(shown).toHaveTextContent(/^27/);
    expect(
      within(shown).getByText("25 +5 carried from 2025 −3 lapsed"),
    ).toBeVisible();
    expect(within(shown).getByText("3 days lapsed 31 Mar")).toHaveClass(
      "text-warning-text",
    );
  });

  it("says what didn't carry over, a deficit written off or carried, and all in use", async () => {
    open("/entitlements?q=hannah");
    expect(
      within(await cell("Hannah Price")).getByText(
        "2.5 days over the cap lapsed",
      ),
    ).not.toHaveClass("text-warning-text");
    cleanup();

    open("/entitlements?q=callum");
    expect(
      within(await cell("Callum Reid")).getByText("1.5 days over, written off"),
    ).toBeVisible();
    cleanup();

    open("/entitlements?q=carvalho");
    const ines = await cell("Inês Carvalho");
    expect(ines).toHaveTextContent(/^23/);
    expect(within(ines).getByText("25 −2 carried from 2025")).toBeVisible();
    expect(within(ines).getByText("2 days over, carried")).toBeVisible();
    cleanup();

    open("/entitlements?q=ferreira", "2026-02-09");
    expect(
      within(await cell("João Ferreira")).getByText("all in use"),
    ).not.toHaveClass("text-warning-text");
  });

  it("says in the dialog how the Entitlement is made up, the Carry-over and an Adjustment told apart", async () => {
    await adjusted(oliver.id, 1, "Worked a Holiday");
    open("/entitlements?q=oliver");

    fireEvent.click(await cell("Oliver Bennett"));

    const entries = await madeUp();
    expect(entries[0]).toMatch(/^Allowance.*25$/);
    expect(entries[1]).toContain("Carry-over · System");
    expect(entries[1]).toContain(
      "7.5 days were left in the Leave year to 31 Dec 2025: 5 days carried over, and 2.5 days over the cap lapsed.",
    );
    expect(entries[1]).toContain("2 days used by 31 Mar 2026; 3 days lapsed.");
    expect(entries[1]).toContain(
      "Fixed on 1 Jan 2026 by: Up to 5 days carry over, for 3 months; an Allowance of 25 days.",
    );
    expect(entries[1]).toMatch(/\+5$/);
    expect(entries[2]).toMatch(/^Lapsed on 31 Mar 2026.*−3$/);
    expect(entries[3]).toContain("Adjustment");
    // A kind, which says nothing of how it stands.
    const kind = screen.getAllByText("Carry-over · System")[0];
    expect(kind).toHaveAttribute("data-slot", "badge");
    expect(kind).not.toHaveAttribute("data-tone");
    expect(entries[3]).toContain("“Worked a Holiday”");
    expect(entries[3]).toMatch(/\+1$/);
    expect(entries[4]).toMatch(/^Entitlement.*28 days$/);
  });

  it("says where today's Policy differs from the rule the Carry-over was fixed by", async () => {
    open("/entitlements?q=oliver");

    fireEvent.click(await cell("Oliver Bennett"));

    expect((await madeUp())[1]).toContain(
      "The Policy now says: Nothing carries over. That applies from the next Carry-over.",
    );
  });

  it("says when a Carry-over was fixed again, why, and what it was before", async () => {
    open("/entitlements?q=hannah");

    fireEvent.click(await cell("Hannah Price"));

    expect((await madeUp())[1]).toContain(
      "Fixed again on 20 Jan 2026: Time off in the year changed. Before, 9 days were left.",
    );
  });

  it("says why a Worker has no Carry-over", async () => {
    open("/entitlements?q=moussa");
    fireEvent.click(await cell("Moussa Ndiaye"));
    expect((await madeUp())[1]).toContain(
      "None: started on 13 Apr 2026, after the Leave year before had ended.",
    );
    cleanup();

    open("/entitlements?q=aigerim");
    fireEvent.click(await cell("Aigerim Seitkali"));
    expect((await madeUp())[1]).toMatch(
      /None: the Leave year before ended on 31 Dec 2025, before Carry-over began on \d+ \w+ \d{4}\./,
    );
  });

  it("offers to give back the days that lapsed, filling in the days and a reason that stay editable", async () => {
    open("/entitlements?q=oliver");
    fireEvent.click(await cell("Oliver Bennett"));
    const shown = await dialog();
    expect(
      shown.getByText(
        "It adds to this year’s own days and never expires. The Carry-over stays as the System fixed it.",
      ),
    ).toBeVisible();
    expect(
      shown.getByText(
        "The Leave year to 31 Dec 2025 has ended and takes no Adjustments.",
      ),
    ).toBeVisible();

    fireEvent.click(
      shown.getByRole("button", {
        name: "Give back the 2.5 days that didn’t carry over",
      }),
    );
    fireEvent.click(
      shown.getByRole("button", {
        name: "Give back the 3 days that lapsed on 31 Mar",
      }),
    );
    expect(shown.getByRole("spinbutton", { name: "Days" })).toHaveValue(3);
    expect(shown.getByRole("textbox", { name: "Reason" })).toHaveValue(
      "3 days carried from 2025 that lapsed on 31 Mar 2026, given back.",
    );
    fireEvent.change(shown.getByRole("spinbutton", { name: "Days" }), {
      target: { value: "2" },
    });
    fireEvent.click(shown.getByRole("button", { name: "Adjust" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await readAdjustments(db, [oliver.id])).toContainEqual(
      expect.objectContaining({
        days: 2,
        leaveYearStart: "2026-01-01",
        reason:
          "3 days carried from 2025 that lapsed on 31 Mar 2026, given back.",
      }),
    );
  });

  it("offers to take off the days written off, and to write off a deficit carried", async () => {
    open("/entitlements?q=callum");
    fireEvent.click(await cell("Callum Reid"));
    let shown = await dialog();
    fireEvent.click(
      shown.getByRole("button", { name: "Take off the 1.5 days written off" }),
    );
    expect(shown.getByRole("spinbutton", { name: "Days" })).toHaveValue(-1.5);
    expect(shown.getByRole("textbox", { name: "Reason" })).toHaveValue(
      "1.5 days over in the Leave year to 31 Dec 2025, taken off this year’s.",
    );
    cleanup();

    open("/entitlements?q=carvalho");
    fireEvent.click(await cell("Inês Carvalho"));
    shown = await dialog();
    fireEvent.click(
      shown.getByRole("button", {
        name: "Write off the 2 days carried over as a deficit",
      }),
    );
    expect(shown.getByRole("spinbutton", { name: "Days" })).toHaveValue(2);
    expect(shown.getByRole("textbox", { name: "Reason" })).toHaveValue(
      "2 days over in the Leave year to 31 Dec 2025, written off.",
    );
  });

  it("says next Leave year's Carry-over is fixed when this one ends, with what would carry over in its last three months", async () => {
    open("/entitlements?q=ferreira", "2026-10-15");
    fireEvent.click(await cell("João Ferreira"));
    const shown = await dialog();

    fireEvent.click(shown.getByRole("radio", { name: /Next Leave year/ }));

    expect(
      shown.getByText(
        "Next Leave year’s Carry-over is fixed when this one ends, on 31 Dec 2026. On 31 Dec: nothing will carry over · 25 days will lapse, as the Policy stands. An Adjustment made now is on top of it.",
      ),
    ).toBeVisible();
    expect(shown.queryByRole("button", { name: /Give back/ })).toBeNull();
  });

  it("offers no form for a Leave year that has a Carry-over", async () => {
    open("/entitlements?q=rosa", "2026-06-20");
    fireEvent.click(await cell("Rosa Tzul"));
    const shown = await dialog();

    expect(
      shown.getByText(
        "The Leave year 1 Jul 2025 – 30 Jun 2026 has a Carry-over, so it takes no Adjustments.",
      ),
    ).toBeVisible();
    expect(shown.queryByRole("spinbutton", { name: "Days" })).toBeNull();
    expect(shown.queryByRole("button", { name: "Adjust" })).toBeNull();

    fireEvent.click(shown.getByRole("radio", { name: /Next Leave year/ }));

    expect(shown.getByRole("spinbutton", { name: "Days" })).toBeVisible();
  });
});

describe("the Carry-overs view", () => {
  // In Vanuatu. Anna: 5 of 7.5 days of Annual leave carried, to use by
  // 31 March, 1 used; and 1 day of Time off in lieu, never expiring.
  const anna = worker("Anna Molisa");
  // 1.5 days over, written off, fixed again in January, and adjusted since.
  const serah = worker("Serah Naupa");
  // 3 carried, to use by 31 January, none used: lapsed by February.
  const jimmy = worker("Jimmy Kalsakau");

  beforeAll(async () => {
    await carried(anna.id, "01KH000000000000000000VA01", {
      days: 5,
      leftOver: 7.5,
    });
    await recorded(anna.id, "01KH000000000000000000VA02", ["2026-01-19"]);
    await carried(anna.id, "01KH000000000000000000VA03", {
      days: 1,
      expiryMonths: null,
      typeId: lieu.id,
    });
    await carried(serah.id, "01KH000000000000000000VS01", {
      days: 0,
      leftOver: -1.5,
      fixedAt: new Date("2026-01-20T10:00:00Z"),
    });
    await owner
      .insertInto("history")
      .values({
        id: "01KH000000000000000000VS02",
        recordKind: "carry-over",
        recordId: "01KH000000000000000000VS01",
        version: 2,
        kind: "edited",
        author: JSON.stringify(SYSTEM),
        before: JSON.stringify({ leftOver: -0.5 }),
        after: JSON.stringify({ leftOver: -1.5 }),
        reason: "Time off in the year changed",
        at: new Date("2026-01-20T10:00:00Z"),
      })
      .execute();
    const made = await entitlements.addAdjustment(
      {
        workerId: serah.id,
        typeId: annual.id,
        days: -1.5,
        reason: "Over last year",
        leaveYear: "this",
      },
      "2026-02-09",
    );
    if (!made.ok) throw new Error("Refused");
    await carried(jimmy.id, "01KH000000000000000000VJ01", {
      days: 3,
      expiryMonths: 1,
    });
  });

  /** The Carry-overs table, once it shows. */
  const carryOvers = async () =>
    within(await screen.findByRole("table", { name: "Carry-overs" }));

  /** The text of each row of the Carry-overs table, by its name. */
  const rows = async () =>
    Object.fromEntries(
      (await carryOvers())
        .getAllByRole("row")
        .slice(1)
        .map((row) => [row.getAttribute("aria-label"), row.textContent]),
    );

  it("counts as wanting a look the days that lapsed, and unused days within 28 days of their expiry date", async () => {
    open("/entitlements?q=vanuatu", "2026-03-02");
    expect(
      within(await screen.findByRole("group", { name: "View" })).getByRole(
        "link",
        { name: /^Carry-overs/ },
      ),
    ).toHaveAccessibleName("Carry-overs 1 wants a look");
    cleanup();

    open("/entitlements?q=vanuatu", "2026-03-03");
    expect(
      within(await screen.findByRole("group", { name: "View" })).getByRole(
        "link",
        { name: /^Carry-overs/ },
      ),
    ).toHaveAccessibleName("Carry-overs 2 want a look");
  });

  it("switches between Entitlements and Carry-overs, keeping the search, with a count of those that want a look", async () => {
    open("/entitlements?q=vanuatu", "2026-03-03");

    const views = within(await screen.findByRole("group", { name: "View" }));
    expect(views.getByRole("link", { name: "Entitlements" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const switchTo = views.getByRole("link", { name: /^Carry-overs/ });
    expect(switchTo).toHaveAccessibleName("Carry-overs 2 want a look");
    fireEvent.click(switchTo);

    await carryOvers();
    expect(location()).toBe("/entitlements?q=vanuatu&view=carry-overs");
    expect(
      screen.getByRole("searchbox", { name: "Search Workers" }),
    ).toHaveValue("vanuatu");
    fireEvent.click(
      within(screen.getByRole("group", { name: "View" })).getByRole("link", {
        name: "Entitlements",
      }),
    );
    await table();
    expect(location()).toBe("/entitlements?q=vanuatu");
  });

  it("shows the last page for one past it, and goes back to the first with a filter or the other view", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs&page=3", "2026-02-09");

    expect(Object.keys(await rows())).toHaveLength(4);
    expect(screen.getByRole("navigation", { name: "Pages" })).toHaveTextContent(
      /^1 to (\d+) of \1$/,
    );
    cleanup();

    // Every Worker: more than a page of the Entitlements view.
    open("/entitlements?view=carry-overs&page=2", "2026-02-09");
    await carryOvers();
    await show(/^Lapsed/);
    await waitFor(() =>
      expect(location()).toBe("/entitlements?view=carry-overs&filter=lapsed"),
    );
    expect(
      within(screen.getByRole("group", { name: "View" })).getByRole("link", {
        name: "Entitlements",
      }),
    ).toHaveAttribute("href", "/entitlements");
  });

  it("is a row per Worker and Type with a Carry-over, grouped by Worker", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs", "2026-02-09");

    const shown = await rows();
    expect(Object.keys(shown)).toEqual([
      "Anna Molisa, Annual leave",
      "Anna Molisa, Time off in lieu",
      "Jimmy Kalsakau, Annual leave",
      "Serah Naupa, Annual leave",
    ]);
    expect(
      (await carryOvers())
        .getAllByRole("rowheader")
        .map((header) => header.textContent),
    ).toEqual([
      "Anna MolisaCobalt Facilities · Vanuatu",
      "Jimmy KalsakauDunmore Estates · Vanuatu",
      "Serah NaupaHarbour Property Group · Vanuatu",
    ]);
    expect(shown["Anna Molisa, Annual leave"]).toBe(
      [
        "Anna MolisaCobalt Facilities · Vanuatu",
        "Annual leave",
        "31 Dec 2025",
        "7.5",
        "+5",
        "2.5 lapsed",
        "31 Mar4 unused",
        "Up to 5 days carry over, for 3 monthsThe Policy has changed since",
        "–",
      ].join(""),
    );
  });

  it("finds no unused days expiring more than 28 days before their expiry date", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs", "2026-03-02");

    expect((await carryOvers()).getByText("4 unused")).not.toHaveClass(
      "text-warning-text",
    );
    expect(await shows()).toContain("Unused expiring (0)");
  });

  it("narrows the rows by each filter, each with its count", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs", "2026-03-03");
    expect((await carryOvers()).getByText("4 unused")).toHaveClass(
      "text-warning-text",
    );
    expect(await shows()).toEqual([
      "All Carry-overs",
      "Didn’t all carry (1)",
      "Unused expiring (1)",
      "Lapsed (1)",
      "Over (1)",
      "Fixed again (1)",
      "Adjusted since (1)",
      "Protected (0)",
    ]);

    for (const [name, filter, shown] of [
      ["Didn’t all carry", "capped", "Anna Molisa, Annual leave"],
      ["Unused expiring", "unused", "Anna Molisa, Annual leave"],
      ["Lapsed", "lapsed", "Jimmy Kalsakau, Annual leave"],
      ["Over", "over", "Serah Naupa, Annual leave"],
      ["Fixed again", "fixed-again", "Serah Naupa, Annual leave"],
      ["Adjusted since", "adjusted", "Serah Naupa, Annual leave"],
    ] as const) {
      await show(new RegExp(name));
      await waitFor(() =>
        expect(location()).toBe(
          `/entitlements?q=vanuatu&view=carry-overs&filter=${filter}`,
        ),
      );
      await waitFor(async () =>
        expect(Object.keys(await rows())).toEqual([shown]),
      );
    }
    expect(chips()).toEqual(["Adjusted since (1)"]);

    await show(/^Protected/);
    expect(await screen.findByText("No Workers match")).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Clear search and filters" }),
    );
    await waitFor(() =>
      expect(location()).toBe("/entitlements?view=carry-overs"),
    );
  });

  it("says when a row was fixed again and from what, what was over, and the Adjustments made since", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs&filter=over", "2026-02-09");

    expect((await rows())["Serah Naupa, Annual leave"]).toBe(
      [
        "Serah NaupaHarbour Property Group · Vanuatu",
        "Annual leave",
        "31 Dec 2025fixed again 20 Jan 2026, 10:00, from 0.5 over",
        "1.5 over",
        "0",
        "1.5 written off",
        "–",
        "Up to 5 days carry over, for 3 monthsThe Policy has changed since",
        "−1.5 “Over last year”, Alice",
      ].join(""),
    );
  });

  it("says what a row was before it was fixed again in that Change's own unit", async () => {
    // Sione Taufa's, in Tonga: 2 days carried, fixed again in days from a
    // Carry-over in hours.
    const sione = worker("Sione Taufa");
    await carried(sione.id, "01KH000000000000000000TG01", {
      days: 2,
      fixedAt: new Date("2026-01-20T10:00:00Z"),
    });
    await owner
      .insertInto("history")
      .values({
        id: "01KH000000000000000000TG02",
        recordKind: "carry-over",
        recordId: "01KH000000000000000000TG01",
        version: 2,
        kind: "edited",
        author: JSON.stringify(SYSTEM),
        before: JSON.stringify({ unit: "hours", leftOver: 600, days: 480 }),
        after: JSON.stringify({ leftOver: 2, days: 2 }),
        reason: "The Policy’s unit changed",
        at: new Date("2026-01-20T10:00:00Z"),
      })
      .execute();

    open("/entitlements?q=sione&view=carry-overs", "2026-02-09");

    expect((await rows())["Sione Taufa, Annual leave"]).toContain(
      "fixed again 20 Jan 2026, 10:00, from +8h carried",
    );
  });

  it("adjusts from an icon, named for the Worker and Type", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs", "2026-02-09");

    const adjust = (await carryOvers()).getByRole("button", {
      name: "Adjust Jimmy Kalsakau’s Annual leave",
    });
    expect(adjust).toHaveTextContent("");
    expect(adjust).toHaveAttribute(
      "title",
      "Adjust Jimmy Kalsakau’s Annual leave",
    );
    expect(adjust.querySelector("svg")).not.toBeNull();
  });

  it("opens the Adjustment dialog from Adjust, with the first fix filled in", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs", "2026-02-09");

    fireEvent.click(
      (await carryOvers()).getByRole("button", {
        name: "Adjust Jimmy Kalsakau’s Annual leave",
      }),
    );

    const shown = await dialog();
    expect(
      shown.getByRole("heading", {
        name: "Adjust Jimmy Kalsakau’s Annual leave",
      }),
    ).toBeVisible();
    expect((await madeUp())[1]).toContain("3 days lapsed.");
    expect(shown.getByRole("spinbutton", { name: "Days" })).toHaveValue(3);
    expect(shown.getByRole("textbox", { name: "Reason" })).toHaveValue(
      "3 days carried from 2025 that lapsed on 31 Jan 2026, given back.",
    );
    expect(shown.getByRole("radio", { name: /This Leave year/ })).toBeChecked();
  });

  it("opens it with the first of several fixes filled in, and nothing where there's none", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs", "2026-04-09");

    fireEvent.click(
      (await carryOvers()).getByRole("button", {
        name: "Adjust Anna Molisa’s Annual leave",
      }),
    );
    let shown = await dialog();
    expect(shown.getByRole("spinbutton", { name: "Days" })).toHaveValue(2.5);
    expect(shown.getByRole("textbox", { name: "Reason" })).toHaveValue(
      "2.5 days left in the Leave year to 31 Dec 2025 that didn’t carry over, given back.",
    );
    fireEvent.click(shown.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    fireEvent.click(
      (await carryOvers()).getByRole("button", {
        name: "Adjust Anna Molisa’s Time off in lieu",
      }),
    );
    shown = await dialog();
    expect(shown.getByRole("spinbutton", { name: "Days" })).toHaveValue(null);
    expect(shown.getByRole("textbox", { name: "Reason" })).toHaveValue("");
  });

  it("forecasts beneath the table the Leave years ending in the next three months, as the Policy stands", async () => {
    open("/entitlements?q=vanuatu&view=carry-overs", "2026-02-09");
    const ending = await screen.findByRole("region", {
      name: "Ending in the next three months",
    });
    expect(within(ending).getByText("None yet")).toBeVisible();
    cleanup();

    open("/entitlements?q=vanuatu&view=carry-overs", "2026-11-01");
    const forecast = within(
      await screen.findByRole("table", {
        name: "Ending in the next three months",
      }),
    );
    expect(
      Object.fromEntries(
        forecast
          .getAllByRole("row")
          .slice(1)
          .map((row) => [row.getAttribute("aria-label"), row.textContent]),
      ),
    ).toEqual({
      "Anna Molisa, Annual leave":
        "Anna MolisaCobalt Facilities · VanuatuAnnual leave31 Dec 202625025 would lapse",
      "Anna Molisa, Time off in lieu":
        "Time off in lieu31 Dec 2026101 would lapse",
      "Jimmy Kalsakau, Annual leave":
        "Jimmy KalsakauDunmore Estates · VanuatuAnnual leave31 Dec 202625025 would lapse",
      "Serah Naupa, Annual leave":
        "Serah NaupaHarbour Property Group · VanuatuAnnual leave31 Dec 202623.5023.5 would lapse",
    });
  });

  it("pages the Leave years ending, ten Workers to a page, apart from the Carry-overs' pages", async () => {
    open("/entitlements?view=carry-overs&coming=2", "2026-11-01");
    const ending = within(
      await screen.findByRole("region", {
        name: "Ending in the next three months",
      }),
    );
    const names = ending
      .getAllByRole("rowheader")
      .map((header) => header.textContent);
    expect(names.length).toBeGreaterThan(0);
    expect(names.length).toBeLessThanOrEqual(10);
    const pages = ending.getByRole("navigation", {
      name: "Pages ending",
    });
    expect(pages).toHaveTextContent(/^11 to \d+ of \d+/);
    expect(
      within(pages).getByRole("link", { name: /Previous/ }),
    ).toHaveAttribute("href", "/entitlements?view=carry-overs");
    // The Carry-overs above stay on their first page.
    expect(screen.getByRole("navigation", { name: "Pages" })).toHaveTextContent(
      /^1 to \d+ of \d+/,
    );
  });

  const leaveIn2025 = async (name: string) => {
    const { id } = worker(name);
    await db
      .updateTable("workerCopies")
      .set({ leavingDate: "2025-12-31" })
      .where("id", "=", id)
      .execute();
    return id;
  };

  it.each([
    ["Thomas Dubois", 5],
    ["Brice Ngono", null],
  ])(
    "says the days of %s, who had left, weren't carried, and offers none back, with a cap of %s",
    async (name, cap) => {
      const leaver = await leaveIn2025(name);
      await carried(leaver, `01KH000000000000000000VT0${cap ?? 0}`, {
        days: 0,
        leftOver: 4,
        cap,
        expiryMonths: cap === null ? null : 3,
      });
      open(`/entitlements?q=${name}`, "2026-02-09");
      const status = within(await cell(name));
      expect(status.getByText("4 days left, not carried")).toBeVisible();
      cleanup();

      open(
        `/entitlements?q=${name}&view=carry-overs&filter=capped`,
        "2026-02-09",
      );
      const row = (await rows())[`${name}, Annual leave`];
      expect(row).toContain("4 not carried");
      expect(row).not.toContain("lapsed");
      fireEvent.click(
        (await carryOvers()).getByRole("button", {
          name: `Adjust ${name}’s Annual leave`,
        }),
      );

      const shown = await dialog();
      expect((await madeUp())[1]).toContain(
        "none carried over, as they weren’t employed the day after it ended.",
      );
      expect(shown.queryByRole("button", { name: /Give back/ })).toBeNull();
      expect(shown.getByRole("spinbutton", { name: "Days" })).toHaveValue(null);
      expect(shown.getByRole("textbox", { name: "Reason" })).toHaveValue("");
    },
  );

  it.each([
    ["Moussa Ndiaye", true],
    ["Elena Vargas", false],
  ])(
    "says the deficit of %s, who had left, wasn't carried, and offers nothing to take off, where deficits carry is %s",
    async (name, deficitCarries) => {
      const leaver = await leaveIn2025(name);
      await carried(
        leaver,
        `01KH000000000000000000VM0${deficitCarries ? 1 : 2}`,
        {
          days: 0,
          leftOver: -2,
          expiryMonths: null,
          deficitCarries,
        },
      );
      open(`/entitlements?q=${name}`, "2026-06-15");

      const shown = await cell(name);
      expect(
        within(shown).getByText("2 days over, not carried"),
      ).not.toHaveClass("text-warning-text");
      expect(within(shown).queryByText(/written off/)).toBeNull();
      fireEvent.click(shown);

      const entries = await madeUp();
      expect(entries[1]).toContain(
        "2 days over in the Leave year to 31 Dec 2025: none carried over, as they weren’t employed the day after it ended.",
      );
      expect(entries[1]).not.toContain("written off");
      const opened = await dialog();
      expect(opened.queryByRole("button", { name: /Take off/ })).toBeNull();
      expect(opened.getByRole("spinbutton", { name: "Days" })).toHaveValue(
        null,
      );
      cleanup();

      open(`/entitlements?q=${name}&view=carry-overs`, "2026-06-15");
      const row = (await rows())[`${name}, Annual leave`];
      expect(row).toContain("2 not carried");
      expect(row).not.toContain("written off");
    },
  );
});

describe("who may make or list Adjustments", () => {
  it("is Not permitted to anyone but an Administrator", async () => {
    renderAt("/entitlements", data, {
      email: sanne.email,
      grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] },
      policies,
      entitlements,
    });

    expect(
      await screen.findByRole("heading", { name: /not permitted/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    cleanup();

    renderAt("/entitlements?view=carry-overs", data, {
      email: sanne.email,
      grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] },
      policies,
      entitlements,
    });
    expect(
      await screen.findByRole("heading", { name: /not permitted/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("refuses an Adjustment by anyone FGA no longer says is an Administrator", async () => {
    const context = new RouterContextProvider();
    context.set(entitlementsDataContext, entitlements);
    context.set(userContext, alice);
    context.set(todayContext, "2026-06-15");
    // Reads that lag still say she is; a write asks afresh.
    context.set(fgaContext, fakeAsker({}, { stale: administratorGrants() }));
    const form = new FormData();
    form.set("intent", "add-adjustment");
    form.set("workerId", sanne.id);
    form.set("typeId", annual.id);
    form.set("days", "5");
    form.set("leaveYear", "this");
    form.set("reason", "Sneaky");

    await expect(
      action({
        request: new Request("http://time.test/entitlements", {
          method: "POST",
          body: form,
        }),
        context,
        params: {},
      } as unknown as Parameters<typeof action>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(await readAdjustments(db, [sanne.id])).toEqual([]);
  });
});

describe("Yearly additions in the Entitlements Section", () => {
  const today = "2026-06-15";
  const listedYearly = async () =>
    within(await screen.findByRole("region", { name: /Yearly additions/ }))
      .queryAllByRole("listitem")
      .map((item) => item.textContent);

  /** The Yearly addition dialog of `name`'s `type`, from its cell. */
  async function opened(name: string, type = "Annual leave") {
    open(`/entitlements?q=${encodeURIComponent(name)}`, today);
    fireEvent.click(await cell(name, type));
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Give a Yearly addition" }),
    );
    await screen.findByRole("heading", {
      name: `Give ${name} a Yearly addition to ${type}`,
    });
    return dialog();
  }

  const typed = (field: HTMLElement, value: string) =>
    fireEvent.change(field, { target: { value } });

  it("gives one from a cell, saying its Country and what the Entitlement comes to, and lists it", async () => {
    const thandiwe = worker("Thandiwe Nkosi");
    await adjusted(thandiwe.id, 3, "Long service");
    const form = await opened("Thandiwe Nkosi");

    expect(
      form.getByText(/counts only while they’re in South Africa/),
    ).toBeVisible();
    expect(
      form.getByText(/Don’t name a child or a health condition/),
    ).toBeVisible();
    const adjustments = within(
      form.getByRole("list", { name: "Adjustments and Entitlement" }),
    )
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(adjustments).toEqual([
      expect.stringMatching(
        /^This Leave year, 1 Jan 2026 – 31 Dec 2026.*28 days\+3 “Long service”, Alice/,
      ),
      expect.stringMatching(
        /^Next Leave year, 1 Jan 2027 – 31 Dec 2027.*25 daysNo Adjustments/,
      ),
    ]);

    typed(form.getByRole("spinbutton", { name: "Days a Leave year" }), "2");
    await chooseOption(form, "First Leave year", "1 Jan 2027 – 31 Dec 2027");
    await chooseOption(form, "Last Leave year", "No end");
    expect(await form.findByText("27 days")).toBeVisible();
    expect(form.getAllByText("28 days")).toHaveLength(2);
    typed(form.getByRole("textbox", { name: "Reason" }), "Extra days by law");
    fireEvent.click(form.getByRole("button", { name: "Give" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await cell("Thandiwe Nkosi")).toHaveTextContent("25 +3");
    expect(await listedYearly()).toEqual([
      expect.stringMatching(
        /^\+2 daysThandiwe Nkosi, Annual leave, every Leave year from 1 Jan 2027, with no end“Extra days by law”, Alice, \d+ \w+ \d{4}, \d\d:\d\dDoesn’t count yet: its first Leave year starts on 1 Jan 2027HistoryChange$/,
      ),
    ]);
  });

  it("fills in neither a last Leave year nor no end, and says what's wrong with each field", async () => {
    const form = await opened("Mariana Quispe");
    expect(
      form.getByRole("combobox", { name: "Last Leave year" }),
    ).toHaveTextContent("Choose one, or no end");

    fireEvent.click(form.getByRole("button", { name: "Give" }));
    expect(
      await form.findByText("Choose its last Leave year, or no end"),
    ).toBeVisible();
    expect(form.getByText("Days in halves, above 0")).toBeVisible();
    expect(form.getByText("Say why: the Worker reads it")).toBeVisible();

    typed(form.getByRole("spinbutton", { name: "Days a Leave year" }), "1.5");
    typed(form.getByRole("textbox", { name: "Reason" }), "Extra days by law");
    await chooseOption(form, "First Leave year", "1 Jan 2028 – 31 Dec 2028");
    await chooseOption(form, "Last Leave year", "1 Jan 2027 – 31 Dec 2027");
    fireEvent.click(form.getByRole("button", { name: "Give" }));
    expect(
      await form.findByText("That’s before its first Leave year"),
    ).toBeVisible();
    expect(
      await readYearlyAdditions(db, [worker("Mariana Quispe").id]),
    ).toEqual([]);
  });

  it("takes hours and minutes for a Type counted in hours", async () => {
    const sriLanka = await policies.addPolicy({
      country: "LK",
      region: null,
      accountId: null,
    });
    const hours = await policies.addType({
      name: "Yearly hours",
      family: "leave",
    });
    if (!sriLanka.ok || !hours.ok) throw new Error("Refused");
    await policies.setPolicyType(
      sriLanka.value.id,
      hours.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 6000,
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    const form = await opened("Nimal Perera", "Yearly hours");

    typed(form.getByRole("spinbutton", { name: "Hours" }), "7");
    typed(form.getByRole("spinbutton", { name: "Minutes" }), "30");
    await chooseOption(form, "Last Leave year", "1 Jan 2026 – 31 Dec 2026");
    typed(form.getByRole("textbox", { name: "Reason" }), "Extra hours by law");
    fireEvent.click(form.getByRole("button", { name: "Give" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await cell("Nimal Perera", "Yearly hours")).toHaveTextContent(
      "107h 30m",
    );
    expect(await listedYearly()).toEqual([
      expect.stringMatching(
        /^\+7h 30mNimal Perera, Yearly hours, the Leave year 1 Jan 2026 – 31 Dec 2026 alone/,
      ),
    ]);
  });

  it("lists them with their last Leave years and why any doesn't count, 20 at first with Show more", async () => {
    const { id: workerId, country } = worker("Farah Ismail");
    await db.transaction().execute(async (trx) => {
      for (let made = 1; made <= 21; made++) {
        await insertYearlyAddition(
          trx,
          {
            workerId,
            typeId: annual.id,
            country: made === 21 ? "FR" : country,
            days: 1,
            firstYearStart: "2024-01-01",
            lastYearStart: made === 20 ? "2025-01-01" : "2030-01-01",
            reason: `Number ${made}`,
          },
          alice,
        );
      }
    });
    open(`/entitlements?worker=${workerId}`, today);

    await waitFor(async () => expect(await listedYearly()).toHaveLength(20));
    const items = await listedYearly();
    const shown = (reason: string) =>
      items.find((item) => item?.includes(`“${reason}”`));
    expect(shown("Number 19")).toMatch(
      /every Leave year from 1 Jan 2024 to 31 Dec 2030“Number 19”, Alice, \d+ \w+ \d{4}, \d\d:\d\dHistoryChange$/,
    );
    expect(shown("Number 20")).toMatch(
      /Doesn’t count now: its last Leave year has ended/,
    );
    expect(shown("Number 21")).toMatch(
      /Doesn’t count now: it was made for France, and they’re in another Country/,
    );
    fireEvent.click(
      within(
        await screen.findByRole("region", { name: /Yearly additions/ }),
      ).getByRole("link", { name: "Show more" }),
    );
    await waitFor(async () => expect(await listedYearly()).toHaveLength(21));
    expect(location()).toBe(`/entitlements?worker=${workerId}&additions=40`);
  });

  /** One of 5 days to `name`'s Annual leave, from 2024 with no end. */
  const given = (name: string) => {
    const { id: workerId, country } = worker(name);
    return db.transaction().execute((trx) =>
      insertYearlyAddition(
        trx,
        {
          workerId,
          typeId: annual.id,
          country,
          days: 5,
          firstYearStart: "2024-01-01",
          lastYearStart: null,
          reason: "Extra days by law",
        },
        alice,
      ),
    );
  };

  /** The dialog that changes `name`'s, from the list. */
  async function changing(name: string) {
    open(`/entitlements?q=${encodeURIComponent(name)}`, today);
    fireEvent.click(
      await screen.findByRole("button", {
        name: `Change ${name}’s Yearly addition to Annual leave`,
      }),
    );
    return dialog();
  }
  const closes = () =>
    waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  it("changes one from the list, filled in as it is, saying what the Entitlement comes to, with its History on a page", async () => {
    const { id } = await given("Marcus Johnson");
    const form = await changing("Marcus Johnson");
    const amount = form.getByRole("spinbutton", { name: "Days a Leave year" });
    const last = form.getByRole("combobox", { name: "Last Leave year" });

    expect(amount).toHaveValue(5);
    expect(
      form.getByRole("combobox", { name: "First Leave year" }),
    ).toHaveTextContent("1 Jan 2024 – 31 Dec 2024");
    expect(last).toHaveTextContent("No end");
    typed(amount, "2");
    await chooseOption(form, "Last Leave year", "1 Jan 2026 – 31 Dec 2026");
    await waitFor(() =>
      expect(
        within(form.getByRole("list", { name: "Entitlement" }))
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        expect.stringMatching(
          /^This Leave year, 1 Jan 2026 – 31 Dec 2026.*→ 2[\d.]+ days$/,
        ),
        "Next Leave year, 1 Jan 2027 – 31 Dec 202730 days → 25 days",
      ]),
    );
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    await closes();
    await waitFor(async () =>
      expect(await listedYearly()).toEqual([
        expect.stringMatching(
          /^\+2 days.*every Leave year from 1 Jan 2024 to 31 Dec 2026/,
        ),
      ]),
    );

    fireEvent.click(
      screen.getByRole("link", {
        name: "History of Marcus Johnson’s Yearly addition to Annual leave",
      }),
    );
    await screen.findByRole("heading", {
      name: "Marcus Johnson’s Yearly addition to Annual leave",
    });
    expect(location()).toBe(`/entitlements/yearly-additions/${id}`);
    const [edited, added] = within(
      screen.getByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");
    expect(edited).toHaveTextContent(
      /^EditedAlice.*Amount\+5 days → \+2 daysLast Leave yearNo end → from 1 Jan 2026$/,
    );
    expect(added).toHaveTextContent(
      /^AddedAlice.*Amount\+5 daysFirst Leave yearfrom 1 Jan 2024Last Leave yearNo endReasonExtra days by law/,
    );
  });

  it("stops one made by mistake, saying what that comes to first", async () => {
    await given("Paolo Reyes");
    const form = await changing("Paolo Reyes");
    fireEvent.click(form.getByRole("button", { name: "Stop it counting" }));
    const stopping = within(
      await screen.findByRole("dialog", {
        name: "Stop Paolo Reyes’s Yearly addition to Annual leave?",
      }),
    );
    expect(
      await stopping.findByRole("list", { name: "Entitlement" }),
    ).toHaveTextContent(/30 days → 25 days.*30 days → 25 days/);
    fireEvent.click(stopping.getByRole("button", { name: "Stop" }));

    await closes();
    expect(await findToast("status")).toHaveTextContent(
      "Stopped Paolo Reyes’s Yearly addition to Annual leave",
    );
    await waitFor(async () =>
      expect(await listedYearly()).toEqual([
        expect.stringMatching(/Doesn’t count: it was stopped/),
      ]),
    );
    expect(await cell("Paolo Reyes")).toHaveTextContent(/^25$/);
  });

  it("refuses to save over a change made since it was opened, and one that chooses a wrong year", async () => {
    const { id } = await given("Ashley Nguyen");
    const form = await changing("Ashley Nguyen");
    typed(form.getByRole("spinbutton", { name: "Days a Leave year" }), "");
    typed(form.getByRole("textbox", { name: "Reason" }), "");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(await form.findByText("Days in halves, above 0")).toBeVisible();
    expect(form.getByText("Say why: the Worker reads it")).toBeVisible();

    const other = await entitlements.changeYearlyAddition(
      {
        id,
        version: 1,
        amount: 3,
        firstYearStart: "2024-01-01",
        lastYearStart: null,
        reason: "By somebody else",
      },
      today,
    );
    expect(other.ok).toBe(true);
    typed(form.getByRole("spinbutton", { name: "Days a Leave year" }), "9");
    typed(form.getByRole("textbox", { name: "Reason" }), "Mine");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(
      await form.findByText(/It has changed since you opened this/),
    ).toBeVisible();
    expect(
      await readYearlyAdditions(db, [worker("Ashley Nguyen").id]),
    ).toMatchObject([{ days: 3, reason: "By somebody else" }]);
  });

  it("shows a History to Administrators alone, and Not found for none", async () => {
    // React logs the refusal this page passes on.
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await given("Maja Nyström");
    renderAt(`/entitlements/yearly-additions/${id}`, data, {
      email: sanne.email,
      entitlements,
      grants: {},
    });
    expect(await screen.findByText(/Not permitted/)).toBeInTheDocument();
    cleanup();
    open("/entitlements/yearly-additions/01KH0000000000000000000000");
    expect(
      await screen.findByText("Yearly addition not found"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Entitlements" }),
    ).toHaveAttribute("href", "/entitlements");
  });

  it("refuses one, a change to one, and their previews, by anyone FGA no longer says is an Administrator", async () => {
    const { id: workerId, country } = worker("Jonas Weber");
    const { id } = await given("Jonas Weber");
    for (const intent of [
      "add-yearly-addition",
      "preview-yearly-addition",
      "change-yearly-addition",
      "preview-yearly-addition-change",
      "stop-yearly-addition",
      "preview-stopping-yearly-addition",
    ]) {
      const context = new RouterContextProvider();
      context.set(entitlementsDataContext, entitlements);
      context.set(userContext, alice);
      context.set(todayContext, today);
      // Reads that lag still say she is; a write asks afresh.
      context.set(fgaContext, fakeAsker({}, { stale: administratorGrants() }));
      const body = new FormData();
      for (const [name, value] of Object.entries({
        intent,
        id,
        version: "1",
        workerId,
        typeId: annual.id,
        country,
        unit: "days",
        days: "9",
        firstYear: "2026-01-01",
        lastYear: "none",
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
    }
    expect(await readYearlyAdditions(db, [workerId])).toMatchObject([
      { id, days: 5 },
    ]);
  });
});

describe("Adjustments to an Arrival", () => {
  const emily = worker("Emily Carter");
  const daniel = worker("Daniel Okafor");
  let maternity: { id: string };
  let parental: { id: string };
  let paternity: { id: string };

  /** Asks, as `who`, for leave of `typeId` for a new Birth due `due`. */
  async function asked(
    who: { id: string },
    typeId: string,
    due: string,
    lastDay: string,
  ) {
    const made = await createTimeOffData(
      db,
      alice,
      memoryPublisher(),
    ).addTimeOff(
      {
        workerId: who.id,
        typeId,
        firstDay: due,
        lastDay,
        startsAfternoon: false,
        endsMorning: false,
        newArrival: { kind: "birth", children: 1, expectedDate: due },
      },
      "2026-06-15",
    );
    if (!made.ok) throw new Error(`Refused: ${JSON.stringify(made)}`);
    return made.value;
  }

  beforeAll(async () => {
    const { id } = await policies.defaultPolicy();
    const perArrival = async (
      name: string,
      allowance: number | null,
      unit: "weeks" | "calendarDays" = "weeks",
    ): Promise<{ id: string }> => {
      const added = await policies.addType({ name, family: "leave" });
      if (!added.ok) throw new Error(`${name} was refused`);
      await policies.setPolicyType(
        id,
        added.value.id,
        {
          approval: true,
          backdating: "unlimited",
          counting: {
            per: "arrival",
            unit,
            allowance,
            allowanceForSeveral: null,
            window: {
              opensWeeksBefore: 11,
              closes: { count: 1, unit: "years" },
            },
            mostBlocks: null,
          },
        },
        setUpDay,
      );
      return added.value;
    };
    maternity = await perArrival("Maternity leave", 52);
    parental = await perArrival("Parental leave", null);
    paternity = await perArrival("Paternity leave", 10, "calendarDays");
    // Over the Early May and Spring bank holidays; one ended in January
    // 2025; and one all Cancelled.
    await asked(emily, maternity.id, "2026-05-01", "2026-06-11");
    await asked(emily, maternity.id, "2024-01-10", "2024-01-23");
    const cancelled = await asked(
      emily,
      maternity.id,
      "2026-09-01",
      "2026-09-07",
    );
    await createTimeOffData(db, alice, memoryPublisher()).cancelOwnTimeOff(
      { id: cancelled.id, workerId: emily.id },
      "2026-06-15",
    );
    await asked(daniel, parental.id, "2026-05-01", "2026-05-14");
    await asked(daniel, paternity.id, "2026-07-01", "2026-07-04");
  });

  /** The button that adjusts `name`'s `type` for `arrival`. */
  const arrivalCell = async (name: string, type: string, arrival: string) =>
    (await table()).getByRole("button", {
      name: new RegExp(`^Adjust ${name}’s ${type}, ${arrival}`),
    });

  it("lists each Type and Arrival beside the yearly Types, the ended ones too, and none no longer shown", async () => {
    open("/entitlements?q=emily");

    const current = await arrivalCell(
      "Emily Carter",
      "Maternity leave",
      "Birth, due 1 May 2026",
    );
    expect(current).toHaveTextContent(/46 weeks left/);
    const ended = await arrivalCell(
      "Emily Carter",
      "Maternity leave",
      "Birth, due 10 Jan 2024",
    );
    expect(ended).toBeVisible();
    expect((await table()).queryByText("Ended Arrivals")).toBeNull();
    expect(ended).toHaveTextContent(/50 weeks lapsed/);
    expect(
      (await table()).queryByRole("button", { name: /due 1 Sep 2026/ }),
    ).toBeNull();
  });

  it("makes one of an amount in weeks and days and an extension, showing the last day it comes to", async () => {
    open("/entitlements?q=emily");

    fireEvent.click(
      await arrivalCell(
        "Emily Carter",
        "Maternity leave",
        "Birth, due 1 May 2026",
      ),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByRole("heading", {
        name: "Adjust Emily Carter’s Maternity leave, Birth, due 1 May 2026",
      }),
    ).toBeVisible();
    const amount = within(dialog.getByRole("group", { name: "Amount" }));
    fireEvent.change(amount.getByRole("spinbutton", { name: "Weeks" }), {
      target: { value: "1" },
    });
    fireEvent.change(amount.getByRole("spinbutton", { name: "Days" }), {
      target: { value: "2" },
    });
    const extension = within(
      dialog.getByRole("group", { name: "Extend the Window" }),
    );
    fireEvent.change(extension.getByRole("spinbutton", { name: "Weeks" }), {
      target: { value: "6" },
    });
    expect(
      dialog.getByText(/Maternity leave for this Arrival: 52 weeks/),
    ).toHaveTextContent("52 weeks → 53 weeks 2 days");
    expect(dialog.getByText(/Last day to take it/)).toHaveTextContent(
      "30 Apr 2027 → 11 Jun 2027",
    );
    fireEvent.change(dialog.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Born at 30 weeks" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(
      await arrivalCell(
        "Emily Carter",
        "Maternity leave",
        "Birth, due 1 May 2026",
      ),
    ).toHaveTextContent(/47 weeks 2 days left/);
    const [arrival] = (await entitlements.arrivalsOf([emily.id], "2026-06-15"))
      .get(emily.id)!
      .filter(({ expectedDate }) => expectedDate === "2026-05-01");
    expect(arrival!.types[0]!.adjustments).toMatchObject([
      { amount: 9, extension: 42, reason: "Born at 30 weeks", madeBy: alice },
    ]);
  });

  it("counts the Holidays inside leave in weeks and offers the Adjustment filled in, making none by itself", async () => {
    open("/entitlements?q=emily");

    fireEvent.click(
      await arrivalCell(
        "Emily Carter",
        "Maternity leave",
        "Birth, due 1 May 2026",
      ),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByText("2 Holidays fall inside this Leave."),
    ).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Give them back" }));

    const amount = within(dialog.getByRole("group", { name: "Amount" }));
    expect(amount.getByRole("spinbutton", { name: "Days" })).toHaveValue(2);
    expect(dialog.getByRole("textbox", { name: "Reason" })).toHaveValue(
      "2 Holidays fall inside this Leave",
    );
  });

  it("takes an extension alone for a Type with no limit but its Window, and refuses closing it before the Policy does", async () => {
    open("/entitlements?q=daniel");

    fireEvent.click(
      await arrivalCell(
        "Daniel Okafor",
        "Parental leave",
        "Birth, due 1 May 2026",
      ),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByRole("group", { name: "Amount" })).toBeNull();
    const extension = within(
      dialog.getByRole("group", { name: "Extend the Window" }),
    );
    fireEvent.change(extension.getByRole("spinbutton", { name: "Days" }), {
      target: { value: "-3" },
    });
    fireEvent.change(dialog.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Too long" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    expect(
      await dialog.findByText(
        "That would close the Window before the Policy does",
      ),
    ).toBeVisible();
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("lists them among the Adjustments made, newest first, with their Arrival", async () => {
    const [arrival] = (await entitlements.arrivalsOf([daniel.id], "2026-06-15"))
      .get(daniel.id)!
      .filter(({ expectedDate }) => expectedDate === "2026-05-01");
    const made = await entitlements.addArrivalAdjustment({
      workerId: daniel.id,
      arrivalId: arrival!.id,
      typeId: parental.id,
      amount: null,
      extension: 14,
      reason: "Back in hospital",
    });
    if (!made.ok) throw new Error(`Refused: ${JSON.stringify(made)}`);
    open(`/entitlements?worker=${daniel.id}`);

    expect(await listed()).toEqual([
      expect.stringMatching(
        /^–Daniel Okafor, Parental leave, Birth, due 1 May 2026, Window extended by 2 weeks“Back in hospital”, Alice, \d+ \w+ \d{4}, \d\d:\d\d$/,
      ),
    ]);
  });

  it("makes one in whole calendar days, none in halves", async () => {
    const what = [
      "Daniel Okafor",
      "Paternity leave",
      "Birth, due 1 Jul 2026",
    ] as const;
    open("/entitlements?q=daniel");
    expect(await arrivalCell(...what)).toHaveTextContent(
      /6 calendar days left/,
    );

    fireEvent.click(await arrivalCell(...what));
    const dialog = within(await screen.findByRole("dialog"));
    const amount = within(dialog.getByRole("group", { name: "Amount" }));
    expect(amount.queryByRole("spinbutton", { name: "Weeks" })).toBeNull();
    expect(
      dialog.getByText("In whole calendar days, or negative to take away"),
    ).toBeVisible();
    const days = amount.getByRole("spinbutton", { name: "Days" });
    fireEvent.change(days, { target: { value: "1.5" } });
    fireEvent.change(dialog.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Born early" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));
    expect(
      await dialog.findByText("Whole calendar days, added or taken away"),
    ).toBeVisible();

    fireEvent.change(days, { target: { value: "3" } });
    expect(
      dialog.getByText(/Paternity leave for this Arrival: 10 calendar days/),
    ).toHaveTextContent("10 calendar days → 13 calendar days");
    fireEvent.click(dialog.getByRole("button", { name: "Adjust" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(await arrivalCell(...what)).toHaveTextContent(
      /9 calendar days left/,
    );
  });
});

describe("a Policy's Workers", () => {
  it("lists each with their Leave year and Entitlements, a name opening them in Entitlements", async () => {
    const aminata = worker("Aminata Diop");
    await adjusted(aminata.id, 1.5, "Worked a weekend");
    renderAt("/policies/default", data, {
      email: alice.email,
      policies,
      entitlements,
    });

    const list = within(
      await screen.findByRole("list", { name: "Workers under this Policy" }),
    );
    const link = list.getByRole("link", { name: "Aminata Diop" });
    expect(link).toHaveAttribute("href", `/entitlements?worker=${aminata.id}`);
    expect(link.closest("li")).toHaveTextContent(
      "Annual leave 26.5 days (25 +1.5)",
    );
    expect(link.closest("li")).toHaveTextContent(
      "Leave year 1 Jan 2026 – 31 Dec 2026",
    );
  });
});

describe("Protected days in the Entitlements Section", () => {
  // 28 days left in 2025: 3 kept for Sickness passing through to 30 June,
  // 20 newly kept for Sickness to 31 December 2027, then 5 carried for 3
  // months, of which Time off on 19 January uses 1.
  const robert = worker("Robert Fugui");

  beforeAll(async () => {
    await carried(robert.id, "01KH000000000000000000EP01", {
      days: 5,
      leftOver: 28,
    });
    const { id: sicknessId } = await owner
      .selectFrom("types")
      .select("id")
      .where("name", "=", "Sickness")
      .executeTakeFirstOrThrow();
    await owner
      .updateTable("carryOvers")
      .set({ protectedDays: "23" })
      .where("id", "=", "01KH000000000000000000EP01")
      .execute();
    await owner
      .insertInto("carryOverProtectedDays")
      .values([
        {
          id: "01KH000000000000000000EP02",
          carryOverId: "01KH000000000000000000EP01",
          carriedFrom: "2025-01-01",
          protectorTypeId: sicknessId,
          passing: true,
          expiryMonths: 18,
          useBy: "2026-06-30",
          days: "3",
        },
        {
          id: "01KH000000000000000000EP03",
          carryOverId: "01KH000000000000000000EP01",
          carriedFrom: "2025-01-01",
          protectorTypeId: sicknessId,
          passing: false,
          expiryMonths: 24,
          useBy: "2027-12-31",
          covered: "40",
          coveredInWeeks: "0",
          days: "20",
        },
        // Time off in lieu protects too, but he took none: it kept nothing.
        {
          id: "01KH000000000000000000EP05",
          carryOverId: "01KH000000000000000000EP01",
          carriedFrom: "2025-01-01",
          protectorTypeId: lieu.id,
          passing: false,
          expiryMonths: 12,
          useBy: "2026-12-31",
          covered: "0",
          coveredInWeeks: "0",
          days: "0",
        },
      ])
      .execute();
    await recorded(robert.id, "01KH000000000000000000EP04", ["2026-01-19"]);
  });

  it("adds each part to the cell's sum", async () => {
    open("/entitlements?q=fugui", "2026-02-09");

    const shown = await cell("Robert Fugui");
    expect(shown).toHaveTextContent(/^53/);
    expect(
      within(shown).getByText(
        "25 +5 carried from 2025 +3 carried from 2025 and protected +20 carried from 2025 and protected",
      ),
    ).toBeVisible();
  });

  it("lists the Carry-over's parts in the dialog, with the rule it was fixed by", async () => {
    open("/entitlements?q=fugui", "2026-07-01");

    fireEvent.click(await cell("Robert Fugui"));

    const entries = await madeUp();
    expect(entries[1]).toContain(
      "28 days were left in the Leave year to 31 Dec 2025: 23 days protected, and 5 days carried over.",
    );
    expect(entries[1]).toContain(
      "Protected by Sickness, from 2025, passed through: 3 days, to use by 30 Jun 2026.",
    );
    expect(entries[1]).toContain(
      "Protected by Sickness: 20 days of the 40 Working days it covered, to use by 31 Dec 2027.",
    );
    // A part that kept nothing isn't shown, but its Type is in the rule.
    expect(entries[1]).not.toContain("Protected by Time off in lieu");
    expect(entries[1]).toContain(
      "Fixed on 1 Jan 2026 by: Up to 5 days carry over, for 3 months; Protected days kept by Time off in lieu, for 12 months; Sickness, for 24 months; an Allowance of 25 days.",
    );
    expect(entries[1]).toContain(
      "The Policy now says: Nothing carries over; no Protected days. That applies from the next Carry-over.",
    );
    expect(entries.slice(2, 6)).toEqual([
      expect.stringMatching(/^Lapsed on 31 Mar 2026.*−4$/),
      expect.stringMatching(/^Protected by Sickness.*\+3$/),
      expect.stringMatching(/^Lapsed on 30 Jun 2026.*−3$/),
      expect.stringMatching(/^Protected by Sickness.*\+20$/),
    ]);
  });

  /** Robert's row of the Carry-overs view, cell by cell. */
  const robertsRow = async () => {
    const row = within(
      await screen.findByRole("table", { name: "Carry-overs" }),
    ).getByRole("row", { name: "Robert Fugui, Annual leave" });
    return within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
  };

  it("gives each part a line under Carried and Use by in the Carry-overs view", async () => {
    open("/entitlements?q=fugui&view=carry-overs", "2026-02-09");

    const [type, , left, carried, didnt, useBy, fixedBy] = await robertsRow();
    expect(type).toBe("Annual leave");
    expect(left).toBe("28");
    expect(carried).toBe(
      "+5+3 protected by Sickness, from 2025+20 protected by Sickness, from 2025",
    );
    expect(didnt).toBe("–");
    expect(useBy).toBe("31 Mar4 unused30 Jun3 unused31 Dec 202720 unused");
    expect(fixedBy).toBe(
      "Up to 5 days carry over, for 3 monthsProtected days kept by Time off in lieu, for 12 months; Sickness, for 24 monthsThe Policy has changed since",
    );
  });

  it("counts a part's unused days near its use-by date as wanting a look, and narrows to the rows holding Protected days", async () => {
    open("/entitlements?q=fugui&view=carry-overs", "2026-06-02");

    const [, , , , , useBy] = await robertsRow();
    expect(useBy).toContain("30 Jun3 unused");
    expect(
      within(
        await screen.findByRole("table", { name: "Carry-overs" }),
      ).getByText("3 unused"),
    ).toHaveClass("text-warning-text");
    expect(await shows()).toEqual(
      expect.arrayContaining(["Unused expiring (1)", "Protected (1)"]),
    );
    await show(/^Protected/);
    await waitFor(() =>
      expect(location()).toBe(
        "/entitlements?q=fugui&view=carry-overs&filter=protected",
      ),
    );
  });

  it("says what lapsed of a part once its use-by date has passed, and offers to give it back", async () => {
    open("/entitlements?q=fugui&view=carry-overs", "2026-07-01");

    const [, , , , , useBy] = await robertsRow();
    expect(useBy).toContain("30 Jun3 lapsed");
    expect(await shows()).toContain("Lapsed (1)");
    fireEvent.click(
      within(
        await screen.findByRole("table", { name: "Carry-overs" }),
      ).getByRole("button", { name: "Adjust Robert Fugui’s Annual leave" }),
    );
    fireEvent.click(
      (await dialog()).getByRole("button", {
        name: "Give back the 3 days protected by Sickness, from 2025, that lapsed on 30 Jun",
      }),
    );
    expect(
      (await dialog()).getByRole("textbox", { name: "Reason" }),
    ).toHaveValue(
      "3 days protected by Sickness, from 2025, that lapsed on 30 Jun 2026, given back.",
    );
  });
});

describe("the end of a Leave year a Worker isn't employed past", () => {
  // Of 10 days of Study leave, up to 5 carry for 3 months, for a Worker
  // still employed the day after the Leave year ends, 1 January 2027.
  const leavers = [
    { name: "Avery Leaver", leavingDate: "2026-08-31" },
    { name: "Blair Leaver", leavingDate: "2026-11-30" },
    { name: "Casey Leaver", leavingDate: "2026-12-31" },
    { name: "Drew Leaver", leavingDate: "2027-01-01" },
  ];
  // Ones yet to start on that day, or on it: only with an Adjustment made
  // for the Leave year does its end make the second kind a Carry-over.
  const starters = [
    { name: "Ellis Starter", startDate: "2027-02-01", adjusted: false },
    { name: "Finley Starter", startDate: "2027-02-01", adjusted: true },
    { name: "Gray Starter", startDate: "2027-01-01", adjusted: false },
    { name: "Harper Starter", startDate: "2027-01-01", adjusted: true },
    { name: "Indigo Starter", startDate: "2026-12-31", adjusted: false },
  ];

  beforeAll(async () => {
    const study = await policies.addType({
      name: "Study leave",
      family: "leave",
    });
    if (!study.ok) throw new Error("Study leave was refused");
    const { id } = await policies.defaultPolicy();
    await policies.setPolicyType(
      id,
      study.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 10,
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    await owner
      .insertInto("workerCopies")
      .values(
        [
          ...leavers.map((leaver) => ({ startDate: "2020-01-06", ...leaver })),
          ...starters.map(({ name, startDate }) => ({
            name,
            startDate,
            leavingDate: null,
          })),
        ].map(({ name, startDate, leavingDate }, index) => ({
          id: `01KH0000000000000000WK000${index}`,
          name,
          role: "Apprentice",
          status: "Active",
          location: "Nukuʻalofa",
          country: "TO" as const,
          region: null,
          email: `leaver${index}@example.com`,
          startDate,
          leavingDate,
          accountId: null,
          payGroupId: null,
          archived: false,
          version: 1,
        })),
      )
      .execute();
    for (const [index, { name, adjusted }] of starters.entries()) {
      if (!adjusted) continue;
      const made = await entitlements.addAdjustment(
        {
          workerId: `01KH0000000000000000WK000${leavers.length + index}`,
          typeId: study.value.id,
          days: 2,
          reason: "Agreed before they start",
          leaveYear: "this",
        },
        "2026-06-15",
      );
      if (!made.ok) throw new Error(`${name}'s Adjustment was refused`);
    }
  });

  it("isn't forecast in the Carry-overs view, as no Carry-over will be made", async () => {
    open("/entitlements?q=leaver&view=carry-overs", "2026-11-01");
    const forecast = within(
      await screen.findByRole("table", {
        name: "Ending in the next three months",
      }),
    );

    expect(
      forecast
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.getAttribute("aria-label"))
        .filter((label) => label!.endsWith("Study leave")),
    ).toEqual(["Drew Leaver, Study leave"]);
  });

  async function nextYearOf(name: string, today: string) {
    open(`/entitlements?q=${encodeURIComponent(name)}`, today);
    fireEvent.click(await cell(name, "Study leave"));
    const shown = await dialog();
    fireEvent.click(shown.getByRole("radio", { name: /Next Leave year/ }));
    expect(shown.getByText(/^Study leave Entitlement: /)).toBeVisible();
    return shown;
  }

  it.each([
    ["Blair Leaver", "2026-06-15"],
    ["Blair Leaver", "2026-11-01"],
    ["Casey Leaver", "2026-11-01"],
    ["Ellis Starter", "2026-06-15"],
    ["Ellis Starter", "2026-11-01"],
    ["Finley Starter", "2026-06-15"],
    ["Finley Starter", "2026-11-01"],
    ["Gray Starter", "2026-06-15"],
    ["Gray Starter", "2026-11-01"],
  ])(
    "isn't said to make a Carry-over in the Adjustment dialog, for %s on %s",
    async (name, today) => {
      const shown = await nextYearOf(name, today);

      expect(shown.queryByText(/Carry-over is fixed/)).toBeNull();
      expect(shown.queryByText(/will carry over/)).toBeNull();
    },
  );

  it.each(["Harper Starter", "Indigo Starter"])(
    "is still said to in the Adjustment dialog for %s, whose Carry-over will be made",
    async (name) => {
      const shown = await nextYearOf(name, "2026-06-15");

      expect(
        shown.getByText(
          "Next Leave year’s Carry-over is fixed when this one ends, on 31 Dec 2026. An Adjustment made now is on top of it.",
        ),
      ).toBeVisible();
    },
  );

  it("is still said to in the Adjustment dialog for a Worker employed the day after", async () => {
    const shown = await nextYearOf("Drew Leaver", "2026-11-01");

    expect(
      shown.getByText(
        "Next Leave year’s Carry-over is fixed when this one ends, on 31 Dec 2026. On 31 Dec: 5 days will carry over · 5 days will lapse, as the Policy stands; those carried won’t lapse, as the Leaving date is 1 Jan 2027. An Adjustment made now is on top of it.",
      ),
    ).toBeVisible();
  });
});

describe("a Type whose paused Accrual leaves a fraction of a day", () => {
  // 25 days of Rest leave, earned monthly but not while on Annual leave, as
  // the Worker was all April: a twelfth of them, 2.08.
  const name = "Emery Paused";
  const id = "01KH0000000000000000WP0000";
  let rest: { id: string };
  let fijiId: string;

  beforeAll(async () => {
    const fiji = await policies.addPolicy({
      country: "FJ",
      region: null,
      accountId: null,
    });
    if (!fiji.ok) throw new Error("Fiji was refused");
    fijiId = fiji.value.id;
    const added = await policies.addType({
      name: "Rest leave",
      family: "leave",
    });
    if (!added.ok) throw new Error("Rest leave was refused");
    rest = added.value;
    await policies.setPolicyType(
      fiji.value.id,
      rest.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          allowance: 25,
          accrual: "monthly",
          pausedBy: [annual.id],
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    await owner
      .insertInto("workerCopies")
      .values({
        id,
        name,
        role: "Apprentice",
        status: "Active",
        location: "Suva",
        country: "FJ",
        region: null,
        email: "paused@example.com",
        startDate: "2020-01-06",
        leavingDate: null,
        accountId: null,
        payGroupId: null,
        archived: false,
        version: 1,
      })
      .execute();
    await recorded(id, "01KH0000000000000000WP0001", [
      "2026-04-01",
      "2026-04-30",
    ]);
  });

  it("is shown to two places in its cell", async () => {
    open("/entitlements?q=emery", "2026-11-01");

    expect(await cell(name, "Rest leave")).toHaveTextContent(
      /^22\.9225 −2\.08 paused$/,
    );
  });

  it("is shown to two places in the Carry-overs view, of a Leave year ending in the next three months", async () => {
    open("/entitlements?q=emery&view=carry-overs", "2026-11-01");
    const forecast = within(
      await screen.findByRole("table", {
        name: "Ending in the next three months",
      }),
    );

    expect(
      within(forecast.getByRole("row", { name: `${name}, Rest leave` }))
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["Rest leave", "31 Dec 2026", "22.92", "0", "22.92 would lapse"]);
  });

  it("has what it took off as an entry of its own in the dialog, so that they add up", async () => {
    open("/entitlements?q=emery", "2026-11-01");

    fireEvent.click(await cell(name, "Rest leave"));
    expect(await madeUp()).toEqual([
      "Allowance25",
      "PausedAccrual pauses on 30 days, while on Annual leave from 1 Apr 2026 to 30 Apr 2026, so it earns 2.08 days less.−2.08",
      expect.stringMatching(/^Carried over/),
      "Entitlement22.92 days",
    ]);
  });

  it("has it as an entry in hours too, the entries adding up to the minute", async () => {
    const added = await policies.addType({
      name: "Rest hours",
      family: "leave",
    });
    if (!added.ok) throw new Error("Rest hours was refused");
    await policies.setPolicyType(
      fijiId,
      added.value.id,
      {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 11_250,
          accrual: "monthly",
          pausedBy: [annual.id],
          carryOver: noCarryOver,
        },
      },
      setUpDay,
    );
    open("/entitlements?q=emery", "2026-11-01");

    // A twelfth is 15h 37.5m, which leaves 171h 52.5m.
    fireEvent.click(await cell(name, "Rest hours"));
    expect(await madeUp()).toEqual([
      "Allowance187h 30m",
      expect.stringMatching(/, so it earns 15h 37m less\.−15h 37m$/),
      expect.stringMatching(/^Carried over/),
      "Entitlement171h 53m",
    ]);
  });

  it("leaves none in the Allowance the dialog adds up from", async () => {
    // 25.000000000000004, once the 10 days are taken off what it comes to.
    const made = await entitlements.addAdjustment(
      {
        workerId: id,
        typeId: rest.id,
        days: 10,
        reason: "Worked in May",
        leaveYear: "this",
      },
      "2026-11-01",
    );
    if (!made.ok) throw new Error("The Adjustment was refused");
    open("/entitlements?q=emery", "2026-11-01");

    fireEvent.click(await cell(name, "Rest leave"));
    const entries = await madeUp();
    expect(entries[0]).toBe("Allowance25");
    expect(entries.at(-1)).toBe("Entitlement32.92 days");
  });
});
