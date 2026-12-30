import { memoryPublisher } from "@poc/events/server";
import { testDb } from "@poc/db/testing";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { Grants } from "@poc/fga/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { asWorkforceManager } from "../../db/decide-as-shown.ts";
import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import { makeCarryOvers } from "../data/carry-overs.server";
import { createEntitlementsData } from "../data/entitlements.server";
import { createPoliciesData } from "../data/policies.server";
import { createTimeOffData } from "../data/time-off.server";
import { createTimeData } from "../data/workers.server";
import type { TypeSettings } from "../lib/policies";
import { chooseOption } from "../test/select";
import { renderAt } from "../test/render";
import { setUpDay } from "../test/set-up-day.ts";

// The Carry-overs view, its forecasts and its Adjust, with a carry-over
// rule of two Tiers (ADR 0088): up to 5 days for 6 months, then up to 10
// for 24 months. What's left fills the longest-lasting Tier first. Annual
// leave, 25 days a Leave year from 1 January under the Default Policy;
// Carry-overs are made on 5 January 2027.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createTimeData(db);
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const timeOff = createTimeOffData(db, alice, memoryPublisher());
const entitlements = createEntitlementsData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** Took 5 days in 2026: 20 left, 10 in the second Tier, 5 in the first, 5 lapsed. */
const sanne = worker("Sanne Visser");
/** Took no Long leave in 2026: 15 carried by its two Tiers. */
const luka = worker("Luka Kovačević");
/** Took 10 days in 2026: 15 left, 10 in the second Tier, 5 in the first. */
const mariana = worker("Mariana Quispe");
/** Took 22 days in 2026: 3 left, all in the second Tier. */
const lotte = worker("Lotte Peeters");

let defaultPolicy: string;
let annual: { id: string };
let long: { id: string };
let croatia: string;

const twoTiers: TypeSettings = {
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    allowance: 25,
    carryOver: {
      tiers: [
        { cap: 5, expiryMonths: 6 },
        { cap: 10, expiryMonths: 24 },
      ],
      deficitCarries: false,
      protectedBy: [],
    },
  },
};

async function records(who: { id: string }, firstDay: string, lastDay: string) {
  const added = await timeOff.addTimeOff(
    {
      workerId: who.id,
      typeId: annual.id,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    firstDay,
    { recording: { roles: asWorkforceManager } },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
}

beforeAll(async () => {
  ({ id: defaultPolicy } = await policies.defaultPolicy());
  const added = await policies.addType({
    name: "Annual leave",
    family: "leave",
  });
  if (!added.ok) throw new Error("Refused");
  annual = added.value;
  const set = await policies.setPolicyType(
    defaultPolicy,
    annual.id,
    twoTiers,
    setUpDay,
  );
  if (!set.ok) throw new Error(`Refused: ${JSON.stringify(set)}`);
  const longAdded = await policies.addType({
    name: "Long leave",
    family: "leave",
  });
  if (!longAdded.ok) throw new Error("Refused");
  long = longAdded.value;
  // Croatia's Policy alone has Long leave: Luka's.
  const policyAdded = await policies.addPolicy({
    country: "HR",
    region: null,
    accountId: null,
  });
  if (!policyAdded.ok)
    throw new Error(`Refused: ${JSON.stringify(policyAdded)}`);
  croatia = policyAdded.value.id;
  const longSet = await policies.setPolicyType(
    croatia,
    long.id,
    twoTiers,
    setUpDay,
  );
  if (!longSet.ok) throw new Error(`Refused: ${JSON.stringify(longSet)}`);
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );
  await records(sanne, "2026-03-02", "2026-03-06");
  // 22 Working days: 2 to 31 March 2026, less Easter's Holidays in NL.
  await records(lotte, "2026-03-02", "2026-03-31");
  await records(mariana, "2026-08-03", "2026-08-14");
  await makeCarryOvers(db, "2027-01-05");
});

/** Opens `url` as alice, an Administrator, on `today`. */
function open(url: string, today: string) {
  renderAt(url, data, { email: alice.email, policies, entitlements, today });
}

/** The Carry-overs table, once it shows. */
const carryOvers = async () =>
  within(await screen.findByRole("table", { name: "Carry-overs" }));

/** `name`'s row of the Carry-overs view, cell by cell. */
const rowOf = async (name: string, type = "Annual leave") =>
  within((await carryOvers()).getByRole("row", { name: `${name}, ${type}` }))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

/** The Adjustment dialog, once it shows. */
const dialog = async () => within(await screen.findByRole("dialog"));

/** How the dialog says the Entitlement is made up, entry by entry. */
const madeUp = async () =>
  within((await dialog()).getByRole("list", { name: "How it’s made up" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

/** The Annual leave Balance card, once it shows. */
const card = async () =>
  within(
    within(await screen.findByRole("region", { name: "Balances" }))
      .getByText("Annual leave")
      .closest("li")!,
  );

/** Each filter's link text. */
const filters = () =>
  within(screen.getByRole("group", { name: "Filters" }))
    .getAllByRole("link")
    .map((link) => link.textContent);

describe("the Carry-overs view with two Tiers", () => {
  it("gives each Tier a line under Carried and Use by, and counts none as Protected", async () => {
    open("/entitlements?q=visser&view=carry-overs", "2027-06-10");

    const [type, , left, carried, didnt, useBy, fixedBy] =
      await rowOf("Sanne Visser");
    expect(type).toBe("Annual leave");
    expect(left).toBe("20");
    expect(carried).toBe("+5 first Tier+10 second Tier");
    expect(didnt).toBe("5 lapsed");
    expect(useBy).toBe("30 Jun5 unused31 Dec 202810 unused");
    expect(fixedBy).toBe(
      "Up to 5 days for 6 months, then up to 10 days for 24 months",
    );
    expect(filters()).toEqual([
      "All 1",
      "Didn’t all carry 1",
      "Unused expiring 1",
      "Lapsed 0",
      "Over 0",
      "Fixed again 0",
      "Adjusted since 0",
      "Protected 0",
    ]);
  });

  it("says in the dialog what each Tier carried, and offers to give back the first Tier's Lapse", async () => {
    open("/entitlements?q=visser&view=carry-overs", "2027-07-05");

    const [, , , , , useBy] = await rowOf("Sanne Visser");
    expect(useBy).toBe("30 Jun5 lapsed31 Dec 202810 unused");
    expect(filters()).toContain("Lapsed 1");
    fireEvent.click(
      (await carryOvers()).getByRole("button", {
        name: "Adjust Sanne Visser’s Annual leave",
      }),
    );
    const entries = await madeUp();
    expect(entries[1]).toContain(
      "20 days were left in the Leave year to 31 Dec 2026: 15 days carried over, and 5 days over the cap lapsed.",
    );
    expect(entries[1]).toContain(
      "Second Tier: 10 days, to use by 31 Dec 2028.",
    );
    expect(entries[1]).not.toContain("protected");
    expect(entries[1]).not.toContain("Protected");
    expect(
      (await dialog()).getByRole("button", {
        name: "Give back the 5 days that lapsed on 30 Jun",
      }),
    ).toBeVisible();
  });

  it("flags a Carry-over whose Policy's Tiers have changed since it was fixed", async () => {
    open("/entitlements?q=kova&view=carry-overs", "2027-02-01");
    expect((await rowOf(luka.name, "Long leave"))[6]).toBe(
      "Up to 5 days for 6 months, then up to 10 days for 24 months",
    );
    cleanup();

    const changed = await policies.setPolicyType(
      croatia,
      long.id,
      {
        ...twoTiers,
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: {
            tiers: [
              { cap: 5, expiryMonths: 6 },
              { cap: 10, expiryMonths: 36 },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    if (!changed.ok) throw new Error("Refused");
    open("/entitlements?q=kova&view=carry-overs", "2027-02-01");
    expect((await rowOf(luka.name, "Long leave"))[6]).toBe(
      "Up to 5 days for 6 months, then up to 10 days for 24 monthsThe Policy’s Tiers have changed since",
    );
    cleanup();

    const oneTier = await policies.setPolicyType(
      croatia,
      long.id,
      {
        ...twoTiers,
        counting: {
          per: "leaveYear",
          allowance: 25,
          carryOver: {
            tiers: [{ cap: 15, expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      setUpDay,
    );
    if (!oneTier.ok) throw new Error("Refused");
    open("/entitlements?q=kova&view=carry-overs", "2027-02-01");
    expect((await rowOf(luka.name, "Long leave"))[6]).toContain(
      "The Policy’s Tiers have changed since",
    );
  });

  it("forecasts beneath the view what each Tier would carry, and what would lapse", async () => {
    open("/entitlements?q=visser&view=carry-overs", "2027-11-01");

    const forecast = within(
      await screen.findByRole("table", {
        name: "Ending in the next three months",
      }),
    );
    expect(
      forecast.getByRole("row", { name: "Sanne Visser, Annual leave" })
        .textContent,
    ).toBe(
      "Sanne VisserAcme Construction · NetherlandsAnnual leave31 Dec 202735+15+5 first Tier, to 30 Jun 2028+10 second Tier, to 31 Dec 2029+10 carried, passing through10 would lapse",
    );
  });

  it("says on the Balance card's year-end row what each Tier would carry, and once ended, what each did", async () => {
    const asSanne = {
      email: sanne.email,
      grants: { [`worker:${sanne.id}`]: ["can_view", "owner"] } as Grants,
      policies,
      timeOff,
    };
    renderAt("/my-time-off/2027", data, { ...asSanne, today: "2027-11-01" });
    let balance = await card();
    expect(balance.getByText("On 31 Dec:")).toBeVisible();
    expect(
      balance.getByText(
        "10 days carried will pass through · 5 days will carry over to 30 Jun 2028 · 10 days will carry over to 31 Dec 2029 · 10 days will lapse",
      ),
    ).toBeVisible();
    expect(balance.getByText("as the Policy stands")).toBeVisible();
    cleanup();

    renderAt("/my-time-off/2026", data, { ...asSanne, today: "2027-02-01" });
    balance = await card();
    expect(
      balance.getByText(
        "5 days carried over to 30 Jun 2027 · 10 days carried over to 31 Dec 2028 · 5 days lapsed",
      ),
    ).toBeVisible();
  });

  it("reads a Carry-over held in the second Tier alone", async () => {
    open("/entitlements?q=peeters&view=carry-overs", "2027-02-01");

    const [, , left, carried, didnt, useBy] = await rowOf("Lotte Peeters");
    expect(left).toBe("3");
    expect(carried).toBe("0 first Tier+3 second Tier");
    expect(didnt).toBe("–");
    expect(useBy).toBe("31 Dec 20283 unused");
  });
});

describe("extending a Tier part's expiry", () => {
  it("extends the first Tier's use-by date after it lapsed, and the Balance and the Lapse follow", async () => {
    open("/entitlements?q=quispe&view=carry-overs", "2027-07-05");
    expect((await rowOf(mariana.name))[5]).toBe(
      "30 Jun5 lapsed31 Dec 202810 unused",
    );
    fireEvent.click(
      (await carryOvers()).getByRole("button", {
        name: "Adjust Mariana Quispe’s Annual leave",
      }),
    );
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Extend a use-by date" }),
    );
    const form = within(
      (await dialog()).getByRole("form", { name: "Extension" }),
    );
    const days = form.getByRole("combobox", { name: "Days carried" });
    const first = "5 days carried from 2026, first Tier, use by 30 Jun 2027";
    expect(days).toHaveTextContent(first);
    await chooseOption(
      form,
      "Days carried",
      "10 days carried from 2026, second Tier, use by 31 Dec 2028",
    );
    expect(form.getByText(/^Use by/)).toHaveTextContent("Use by 31 Dec 2028");
    await chooseOption(form, "Days carried", first);
    fireEvent.change(form.getByRole("spinbutton", { name: "Weeks" }), {
      target: { value: "8" },
    });
    expect(form.getByText(/^Use by/)).toHaveTextContent(
      "Use by 30 Jun 2027 → 25 Aug 2027",
    );
    fireEvent.change(form.getByRole("textbox", { name: "Reason" }), {
      target: { value: "Karenz from March to April" },
    });
    fireEvent.click(form.getByRole("button", { name: "Extend" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    const [, , , , , useBy, , adjusted] = await rowOf(mariana.name);
    expect(useBy).toBe("25 Aug5 unused31 Dec 202810 unused");
    expect(adjusted).toBe(
      "Extended by 8 weeks “Karenz from March to April”, Alice",
    );
    cleanup();
    open("/entitlements?q=quispe", "2027-07-05");
    expect(
      await within(
        await screen.findByRole("table", { name: "Entitlements" }),
      ).findByRole("button", { name: "Adjust Mariana Quispe’s Annual leave" }),
    ).toHaveTextContent(/^40/);
  });

  it("refuses no reason, and shortening a date", async () => {
    open("/entitlements?q=quispe&view=carry-overs", "2027-07-05");
    fireEvent.click(
      (await carryOvers()).getByRole("button", {
        name: "Adjust Mariana Quispe’s Annual leave",
      }),
    );
    fireEvent.click(
      (await dialog()).getByRole("button", { name: "Extend a use-by date" }),
    );
    const form = within(
      (await dialog()).getByRole("form", { name: "Extension" }),
    );
    fireEvent.change(form.getByRole("spinbutton", { name: "Weeks" }), {
      target: { value: "-9" },
    });
    fireEvent.click(form.getByRole("button", { name: "Extend" }));
    expect(await form.findByText("Say why: the Worker reads it")).toBeVisible();
    expect(
      form.getByText("Whole weeks and days, more than none"),
    ).toBeVisible();
  });
});
