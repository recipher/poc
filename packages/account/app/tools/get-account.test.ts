// @vitest-environment node
import { memoryPublisher } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { accounts as seeded } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import type { AccountInput } from "../data/account-input.server.ts";
import { createAccountData } from "../data/accounts.server.ts";
import { applyCountryYear } from "../data/holiday-country-years.server.ts";
import { accountTeamMemberOf, memberOf, ownerOf } from "../test/fga.ts";
import { accountToolsAs } from "../test/tools.ts";

const db = await testDb<DB>();

const brightside = seeded.find(({ name }) => name === "Brightside Homes")!;
const acme = seeded.find(({ name }) => name === "Acme Construction")!;

/** May use Account's Tools, as whoever may view Account may. */
const toolUser = { "app:account": ["can_use_tools"] };

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createAccountData(db, alice, memoryPublisher(), fakeWriter());

// GB's 2026, with Boxing Day taken on the 28th, after a Holiday dated
// later than it.
await applyCountryYear(db, {
  country: "GB",
  year: 2026,
  version: 3,
  holidays: [
    { name: "New Year's Day", date: "2026-01-01", regions: [] },
    { name: "Christmas Day", date: "2026-12-25", regions: [] },
    {
      name: "Boxing Day",
      date: "2026-12-26",
      observed: "2026-12-28",
      regions: [],
    },
    { name: "Founders' Day", date: "2026-12-27", regions: [] },
  ],
});

/** An Owner's grants on the Account `id`, without the Account App's. */
const ownerOfOnly = (id: string) => ({
  [`account:${id}`]: ownerOf(id)[`account:${id}`],
});

let n = 0;
/** A new Account in GB, resolving to its id. */
async function added(fields: Partial<AccountInput> = {}) {
  n += 1;
  const result = await data.addAccount({
    name: `Novak Painting ${n}`,
    country: "GB",
    region: null,
    plan: "Team",
    status: "Active",
    ownerEmail: `mia${n}@novak.test`,
    customerSince: "2026-02-02",
    seats: 12,
    ...fields,
  });
  if (!result.ok) throw new Error("not added");
  return result.value.id;
}

interface Listed<Item> {
  total: number;
  items: Item[];
}

interface Got {
  id: string;
  name: string;
  link: string;
  year: number;
  members: Listed<{ email: string; roles: string[] }>;
  closures: Listed<{ date: string; name: string | null }>;
  workedHolidays: Listed<{ date: string; holiday: string | null }>;
  [field: string]: unknown;
}

/** `get_account`'s result for `input`, as `as` (an Administrator, unless given). */
async function get(
  input: Record<string, unknown>,
  as?: Parameters<typeof accountToolsAs>[1],
) {
  const ran = await accountToolsAs(db, as).run("get_account", input);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Got), bytes: ran.bytes };
}

describe("get_account", () => {
  it("returns the Account with its Owner's email, what its page shows of it, and a ready-made link to its page in the Shell", async () => {
    expect(await get({ id: brightside.id, year: 2026 })).toMatchObject({
      id: brightside.id,
      name: "Brightside Homes",
      country: "US",
      region: "US-TX",
      plan: "Team",
      status: "Active",
      ownerEmail: "tomhughes@recipher.co.uk",
      customerSince: "2021-06-30",
      seats: 24,
      archived: false,
      link: `/account/accounts/${brightside.id}`,
    });
  });

  it("lists its Account members by email, each with their Account roles as its page names them, and how many there are", async () => {
    const id = await added({ ownerEmail: "mia@members.test" });
    await data.addMember(id, {
      email: "zoe@members.test",
      roles: ["workforce_manager"],
    });
    await data.addMember(id, {
      email: "adam@members.test",
      roles: ["workforce_manager", "payroll_manager"],
    });

    expect((await get({ id })).members).toEqual({
      total: 2,
      items: [
        {
          email: "adam@members.test",
          roles: ["Payroll manager", "Workforce manager"],
        },
        { email: "zoe@members.test", roles: ["Workforce manager"] },
      ],
    });
    expect((await get({ id: brightside.id })).members).toEqual({
      total: 0,
      items: [],
    });
  });

  describe("an Account's Closures and Worked Holidays", () => {
    it("are those of the year asked for, by date, a Worked Holiday with the Holiday it works on the day that's taken", async () => {
      const id = await added();
      await data.addClosure(id, { date: "2026-12-24", name: "Christmas Eve" });
      await data.addClosure(id, { date: "2026-08-03", name: null });
      await data.addClosure(id, { date: "2027-01-04", name: "Stocktake" });
      // Boxing Day, taken on its Observed date.
      await data.addWorkedHoliday(id, "2026-12-28");
      await data.addWorkedHoliday(id, "2026-01-01");
      await data.addWorkedHoliday(id, "2026-12-27");
      // No Holiday is taken on this date.
      await data.addWorkedHoliday(id, "2026-06-15");
      await data.addWorkedHoliday(id, "2025-12-25");

      const got = await get({ id, year: 2026 });
      expect(got.year).toBe(2026);
      expect(got.closures).toEqual({
        total: 2,
        items: [
          { date: "2026-08-03", name: null },
          { date: "2026-12-24", name: "Christmas Eve" },
        ],
      });
      expect(got.workedHolidays).toEqual({
        total: 4,
        items: [
          { date: "2026-01-01", holiday: "New Year's Day" },
          { date: "2026-06-15", holiday: null },
          { date: "2026-12-27", holiday: "Founders' Day" },
          { date: "2026-12-28", holiday: "Boxing Day" },
        ],
      });

      expect((await get({ id, year: 2027 })).closures).toEqual({
        total: 1,
        items: [{ date: "2027-01-04", name: "Stocktake" }],
      });
    });

    it("are the current year's when no year is asked for", async () => {
      const year = new Date().getUTCFullYear();
      const id = await added();
      await data.addClosure(id, { date: `${year}-03-02`, name: "Move" });
      await data.addClosure(id, { date: `${year + 1}-03-02`, name: "Later" });

      const got = await get({ id });
      expect(got.year).toBe(year);
      expect(got.closures).toEqual({
        total: 1,
        items: [{ date: `${year}-03-02`, name: "Move" }],
      });
    });
  });

  it("returns nothing of who last changed the Account, its version, its Notes or its History", async () => {
    const got = await get({ id: brightside.id, year: 2026 });
    expect(Object.keys(got).sort()).toEqual(
      [
        "archived",
        "bytes",
        "closures",
        "country",
        "customerSince",
        "id",
        "link",
        "members",
        "name",
        "ownerEmail",
        "plan",
        "region",
        "seats",
        "status",
        "workedHolidays",
        "year",
      ].sort(),
    );
  });

  describe("as a User who sees only some Accounts", () => {
    it.each([
      ["its Account member", memberOf],
      ["an Account team member who covers it", accountTeamMemberOf],
    ])(
      "returns an Account %s may view, emails and link included",
      async (_, grantsOn) => {
        const got = await get(
          { id: acme.id },
          { grants: { ...grantsOn(acme.id), ...toolUser } },
        );
        expect(got).toMatchObject({
          name: "Acme Construction",
          ownerEmail: "priyashah@recipher.co.uk",
          link: `/account/accounts/${acme.id}`,
        });
        expect(got.members.items.map(({ email }) => email)).toEqual([
          "paulagrant@recipher.co.uk",
          "wendycole@recipher.co.uk",
        ]);
      },
    );

    it.each([
      ["an Owner", ownerOf],
      ["an Account team member", accountTeamMemberOf],
    ])(
      "says the same to %s of an Account they may not view as of one there isn't, and nothing of it",
      async (_, grantsOn) => {
        const as = { grants: { ...grantsOn(acme.id), ...toolUser } };
        const hidden = await accountToolsAs(db, as).run("get_account", {
          id: brightside.id,
        });
        expect(hidden).toEqual({
          status: 200,
          refusal: {
            reason: "not_found",
            message: "No such Account among those the User can see.",
          },
        });
        expect(
          await accountToolsAs(db, as).run("get_account", {
            id: "01KH2DJ200SHCYE5YWRWCEN000",
          }),
        ).toEqual(hidden);
        expect(
          await accountToolsAs(db).run("get_account", {
            id: "01KH2DJ200SHCYE5YWRWCEN000",
          }),
        ).toEqual(hidden);
      },
    );
  });

  it("refuses fields that don't fit, for the model to correct", async () => {
    for (const input of [
      {},
      { id: "" },
      { id: brightside.id, year: 26 },
      { id: brightside.id, year: "2026" },
    ]) {
      expect(await accountToolsAs(db).run("get_account", input)).toMatchObject({
        status: 200,
        refusal: { reason: "invalid_input" },
      });
    }
  });

  it("refuses a name in place of an id, for the model to correct, before FGA is asked about it", async () => {
    expect(
      await accountToolsAs(db).run("get_account", { id: "Brightside Homes" }),
    ).toMatchObject({
      status: 200,
      refusal: {
        reason: "invalid_input",
        message: expect.stringContaining("Not an id"),
      },
    });
  });

  it("answers 403 to a User who may not use Account's Tools", async () => {
    expect(
      await accountToolsAs(db, { grants: ownerOfOnly(brightside.id) }).run(
        "get_account",
        { id: brightside.id },
      ),
    ).toEqual({ status: 403 });
  });

  it("is listed as a Tool that reads and carries Holidays' data", async () => {
    const listed = await accountToolsAs(db).list();
    if (!("tools" in listed)) throw new Error(JSON.stringify(listed));
    expect(
      listed.tools.find(({ name }) => name === "get_account"),
    ).toMatchObject({ kind: "reads", carriesHolidays: true });
  });

  describe("an Account with every list full, and long names and emails", () => {
    it("is under 16 KB, with a 26-character id, 25 items in each list and each exact total", async () => {
      const domain = `${"wolfeschlegelsteinhausenbergerdorff".repeat(2)}.example.test`;
      const id = await added({
        name: "Zzz".padEnd(80, " Featherstonehaugh"),
        ownerEmail: `owner@${domain}`,
      });
      await applyCountryYear(db, {
        country: "GB",
        year: 2031,
        version: 1,
        holidays: Array.from({ length: 26 }, (_, day) => ({
          name: `Holiday ${day}`.padEnd(80, " of Saint Featherstonehaugh"),
          date: `2031-05-${String(day + 1).padStart(2, "0")}`,
          regions: [],
        })),
      });
      for (let day = 1; day <= 26; day++) {
        const dd = String(day).padStart(2, "0");
        await data.addMember(id, {
          email: `${"featherstonehaugh".repeat(3)}${dd}@${domain}`,
          roles: ["payroll_manager", "workforce_manager"],
        });
        await data.addClosure(id, {
          date: `2031-03-${dd}`,
          name: `Closure ${dd}`.padEnd(80, " Featherstonehaugh"),
        });
        await data.addWorkedHoliday(id, `2031-05-${dd}`);
      }

      const got = await get({ id, year: 2031 });
      expect(got.id).toHaveLength(26);
      for (const list of [got.members, got.closures, got.workedHolidays]) {
        expect(list.total).toBe(26);
        expect(list.items).toHaveLength(25);
      }
      expect(got.workedHolidays.items[0].holiday).toHaveLength(80);
      expect(got.bytes).toBeGreaterThan(8 * 1024);
      expect(got.bytes).toBeLessThan(16 * 1024);
    });
  });
});
