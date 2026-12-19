// @vitest-environment node
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Grants } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { entitiesToolsAs } from "../test/tools.ts";
import { acme, brightside, workerFixtures } from "../test/workers.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const { addLegalEntity, addPayGroup, addWorker } = workerFixtures(db, owner);

const acmeLtd = "01KJNQKN5K5CZ3Z8HHS8STQ9GN";
const brightsideInc = "01KJK1WYRTYSDK9DYGNKH26GH0";

/** A Payroll manager of Acme Construction, who may use Entities' Tools. */
const payrollManager: Grants = {
  "app:entities": ["can_view", "can_use_tools"],
  [`account:${acme}`]: ["can_view", "can_view_legal_entities"],
};

interface Got {
  id: string;
  payGroups: {
    total: number;
    items: { id: string; name: string; [field: string]: unknown }[];
  };
  [field: string]: unknown;
}

type As = Parameters<typeof entitiesToolsAs>[1];

const run = (input: Record<string, unknown>, as?: As) =>
  entitiesToolsAs(db, as).run("get_legal_entity", input);

/** `get_legal_entity`'s result for `id`, as `as` (an Administrator, unless given). */
async function get(id: string, as?: As) {
  const ran = await run({ id }, as);
  if (!("result" in ran)) throw new Error(JSON.stringify(ran));
  return { ...(ran.result as Got), bytes: ran.bytes };
}

const notFound = {
  status: 200,
  refusal: {
    reason: "not_found",
    message: "No such Legal Entity among those the User can see.",
  },
};

describe("get_legal_entity", () => {
  it("returns the Legal Entity, whom it belongs to and its Pay groups with how each is paid, their total and ready-made links", async () => {
    const ran = await run({ id: acmeLtd });
    expect(ran).toMatchObject({ status: 200 });
    expect("result" in ran && ran.result).toEqual({
      id: acmeLtd,
      legalName: "Acme Construction Ltd",
      country: "GB",
      region: null,
      registrationNumber: "04567812",
      archived: false,
      account: {
        id: acme,
        name: "Acme Construction",
        link: `/account/accounts/${acme}/legal-entities`,
      },
      link: `/entities/entities/${acmeLtd}`,
      payGroups: {
        total: 2,
        archivedTotal: 0,
        items: [
          {
            id: "01KJ4M8Z2B3W5Q6R7T8V9PG005",
            name: "Fortnightly site staff",
            frequency: "fortnightly",
            payDates:
              "Fortnightly from Mon 5 Jan 2026 · paid on the last Friday of the period",
            archived: false,
            link: "/entities/schedules/01KJ4M8Z2B3W5Q6R7T8V9PG005",
          },
          {
            id: "01KJ4M8Z2B3W5Q6R7T8V9PG004",
            name: "Monthly",
            frequency: "monthly",
            payDates: "Monthly · paid on the last day of the period",
            archived: false,
            link: "/entities/schedules/01KJ4M8Z2B3W5Q6R7T8V9PG004",
          },
        ],
      },
    });
  });

  it("returns nothing of Entities' setup: no Payroll provider, Operations team, Milestone set, Draft or Generation", async () => {
    const got = await get(acmeLtd);
    expect(JSON.stringify(got)).not.toMatch(
      /payrollProvider|Northgate|operationsTeam|UK Payroll Team|milestone|draft|generation|updatedBy/i,
    );
  });

  it("lists its Archived Pay groups too, after the open ones, as its Pay groups tab does, each marked, and counts them apart from the open ones", async () => {
    const id = await addLegalEntity(acme);
    await addPayGroup(id, "Old weekly", true);
    await addPayGroup(id, "Monthly");
    expect((await get(id)).payGroups).toMatchObject({
      total: 1,
      archivedTotal: 1,
      items: [
        { name: "Monthly", archived: false },
        { name: "Old weekly", archived: true },
      ],
    });
  });

  it("answers the one refusal for an id that's no Legal Entity's, and refuses a name for the model to correct", async () => {
    expect(await run({ id: newId() })).toEqual(notFound);
    expect(await run({ id: "Acme Construction Ltd" })).toMatchObject({
      status: 200,
      refusal: { reason: "invalid_input" },
    });
  });

  it("tells the model where an id comes from when it's sent a name for one", async () => {
    // The hint is the vendored `@poc/tools`', for a field that refuses in
    // its words for a value that's no id, which `recordId` says here.
    expect(await run({ id: "Acme Construction Ltd" })).toMatchObject({
      refusal: {
        message: expect.stringMatching(
          /\nAn id comes from the result of a find tool, never from a name: look the record up first, then send its id\.$/,
        ),
      },
    });
  });

  describe("as a Payroll manager of one Account", () => {
    it("returns their Account's Legal Entity as an Administrator's, with every Pay group", async () => {
      const got = await get(acmeLtd, { grants: payrollManager });
      expect(got).toMatchObject({
        id: acmeLtd,
        link: `/entities/entities/${acmeLtd}`,
        payGroups: { total: 2 },
      });
    });

    it("refuses another Account's as it would one that doesn't exist, never saying which", async () => {
      expect(
        await run({ id: brightsideInc }, { grants: payrollManager }),
      ).toEqual(notFound);
    });

    it("refuses an Internal one that employs none of their Account's Workers", async () => {
      const id = await addLegalEntity();
      const monthly = await addPayGroup(id, "Monthly");
      await addWorker("Grace Hopper", {
        payGroupId: monthly,
        accountId: brightside,
      });
      expect(await run({ id }, { grants: payrollManager })).toEqual(notFound);
    });

    it("returns their Employer of record with only the Pay groups their Account's Workers are in", async () => {
      const id = await addLegalEntity();
      const monthly = await addPayGroup(id, "Monthly");
      const weekly = await addPayGroup(id, "Weekly");
      await addWorker("Ada Lovelace", { payGroupId: monthly });
      await addWorker("Grace Hopper", {
        payGroupId: weekly,
        accountId: brightside,
      });
      const got = await get(id, { grants: payrollManager });
      expect(got).toMatchObject({
        id,
        account: null,
        link: `/entities/entities/${id}`,
      });
      expect(got.payGroups).toEqual({
        total: 1,
        archivedTotal: 0,
        items: [
          {
            id: monthly,
            name: "Monthly",
            frequency: "monthly",
            payDates: "Monthly · paid on the last day of the period",
            archived: false,
            link: `/entities/schedules/${monthly}`,
          },
        ],
      });
    });
  });

  it("answers 403 to a User who may not use Entities' Tools", async () => {
    expect(await run({ id: acmeLtd }, { grants: {} })).toEqual({ status: 403 });
  });

  it("is under 16 KB with more Pay groups than it lists, long names and 26-character ids, 25 of them with the exact total", async () => {
    const id = await addLegalEntity(acme);
    for (let n = 0; n < 26; n++) {
      await addPayGroup(id, `Zzz ${n}`.padEnd(80, " Featherstonehaugh"));
    }
    const got = await get(id);
    expect(got.payGroups.total).toBe(26);
    expect(got.payGroups.items).toHaveLength(25);
    for (const payGroup of got.payGroups.items) {
      expect(payGroup.id).toHaveLength(26);
      expect(payGroup.name).toHaveLength(80);
    }
    expect(got.bytes).toBeGreaterThan(6 * 1024);
    expect(got.bytes).toBeLessThan(16 * 1024);
  });
});
