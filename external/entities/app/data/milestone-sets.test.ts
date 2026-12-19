// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Milestone sets, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/** The names of a page of Milestone sets. */
const namesOf = (page: { milestoneSets: { name: string }[] }) =>
  page.milestoneSets.map(({ name }) => name);

/** Leaves only the seeded sets. */
afterEach(() => removeAddedMilestoneSets(owner));

describe("searchMilestoneSets", () => {
  it("lists the open ones by name, the eighteen seeded defaults at version 2 and the seeded set beyond them", async () => {
    const page = await data.searchMilestoneSets("", { size: 20 });

    expect(namesOf(page)).toEqual([
      "Annually (external)",
      "Annually (internal)",
      "Fortnightly (external)",
      "Fortnightly (internal)",
      "Fortnightly, operations team sign-off",
      "Four-weekly (external)",
      "Four-weekly (internal)",
      "Half-yearly (external)",
      "Half-yearly (internal)",
      "Monthly (external)",
      "Monthly (internal)",
      "Off-cycle (external)",
      "Off-cycle (internal)",
      "Quarterly (external)",
      "Quarterly (internal)",
      "Semi-monthly (external)",
      "Semi-monthly (internal)",
      "Weekly (external)",
      "Weekly (internal)",
    ]);
    expect(page.milestoneSets[10]).toEqual({
      id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
      name: "Monthly (internal)",
      frequency: "monthly",
      kind: "internal",
      isDefault: true,
      archived: false,
      latestVersion: 2,
    });
    expect(page).toEqual(expect.objectContaining({ page: 1, pages: 1 }));
  });

  it("gives each its latest version's number", async () => {
    await addMilestoneSet(owner, { name: "Three versions", versions: 3 });

    const page = await data.searchMilestoneSets("three");

    expect(page.milestoneSets).toEqual([
      expect.objectContaining({
        name: "Three versions",
        isDefault: false,
        latestVersion: 3,
      }),
    ]);
  });

  it("searches names, ignoring case", async () => {
    expect(namesOf(await data.searchMilestoneSets("MONTHLY"))).toEqual([
      "Monthly (external)",
      "Monthly (internal)",
      "Semi-monthly (external)",
      "Semi-monthly (internal)",
    ]);
  });

  it("filters by Pay frequency and kind", async () => {
    expect(
      namesOf(await data.searchMilestoneSets("", { frequency: "weekly" })),
    ).toEqual(["Weekly (external)", "Weekly (internal)"]);
    expect(
      namesOf(
        await data.searchMilestoneSets("", {
          frequency: "monthly",
          kind: "external",
        }),
      ),
    ).toEqual(["Monthly (external)"]);
  });

  it("filters to the Off-cycle pool, the sets with no Pay frequency", async () => {
    await addMilestoneSet(owner, { name: "Bonus run", frequency: null });

    const page = await data.searchMilestoneSets("", { frequency: "off-cycle" });

    expect(namesOf(page)).toEqual([
      "Bonus run",
      "Off-cycle (external)",
      "Off-cycle (internal)",
    ]);
    expect(page.milestoneSets[0]).toEqual(
      expect.objectContaining({ frequency: null, kind: "internal" }),
    );
  });

  it("leaves Archived ones out, or, with archived, lists only them", async () => {
    await addMilestoneSet(owner, { name: "Retired", archived: true });

    expect(namesOf(await data.searchMilestoneSets("retired"))).toEqual([]);
    expect(
      namesOf(await data.searchMilestoneSets("", { archived: true })),
    ).toEqual(["Retired"]);
  });

  it("pages, a page past the end showing the last", async () => {
    expect(await data.searchMilestoneSets("", { size: 8, page: 3 })).toEqual(
      expect.objectContaining({
        milestoneSets: [
          expect.objectContaining({ name: "Semi-monthly (internal)" }),
          expect.objectContaining({ name: "Weekly (external)" }),
          expect.objectContaining({ name: "Weekly (internal)" }),
        ],
        page: 3,
        pages: 3,
      }),
    );
    expect(await data.searchMilestoneSets("", { size: 8, page: 9 })).toEqual(
      expect.objectContaining({ page: 3, pages: 3 }),
    );
  });
});

describe("findMilestoneSet", () => {
  it("finds a set with its latest version's Milestones, in order", async () => {
    const id = await addMilestoneSet(owner, {
      name: "Busy monthly",
      frequency: "monthly",
      kind: "external",
      versions: 2,
      milestones: [
        {
          name: "Input cutoff",
          side: "before",
          days: 3,
          role: "input-cutoff",
          legalEntity: false,
          account: true,
          payrollProvider: false,
          operationsTeam: false,
        },
        {
          name: "Pay date",
          side: "pay-date",
          days: 0,
          role: null,
          legalEntity: true,
          account: false,
          payrollProvider: false,
          operationsTeam: false,
        },
        {
          name: "Payslips issued",
          side: "after",
          days: 1,
          role: "payslips-issued",
          legalEntity: false,
          account: false,
          payrollProvider: true,
          operationsTeam: false,
        },
      ],
    });

    expect(await data.findMilestoneSet(id)).toEqual({
      id,
      name: "Busy monthly",
      frequency: "monthly",
      kind: "external",
      isDefault: false,
      archived: false,
      latestVersion: 2,
      version: {
        number: 2,
        milestones: [
          expect.objectContaining({
            name: "Input cutoff",
            role: "input-cutoff",
          }),
          expect.objectContaining({ name: "Pay date", side: "pay-date" }),
          {
            name: "Payslips issued",
            side: "after",
            days: 1,
            role: "payslips-issued",
            legalEntity: false,
            account: false,
            payrollProvider: true,
            operationsTeam: false,
          },
        ],
      },
    });
  });

  it("finds an Archived one", async () => {
    const id = await addMilestoneSet(owner, { name: "Old", archived: true });

    expect(await data.findMilestoneSet(id)).toEqual(
      expect.objectContaining({ name: "Old", archived: true }),
    );
  });

  it.each([undefined, "nope", newId()])("finds nothing for %s", async (id) => {
    expect(await data.findMilestoneSet(id)).toBeUndefined();
  });
});

describe("listMilestoneSetChanges", () => {
  it("pages the set's History, newest first", async () => {
    const [monthly] = (await data.searchMilestoneSets("Monthly (internal)"))
      .milestoneSets;
    await owner
      .insertInto("history")
      .values({
        id: newId(),
        recordKind: "milestone-set",
        recordId: monthly!.id,
        version: 3,
        kind: "archived",
        author: JSON.stringify(SYSTEM),
        before: JSON.stringify({ archived: false }),
        after: JSON.stringify({ archived: true }),
      })
      .execute();

    const { changes, page, pages } = await data.listMilestoneSetChanges(
      monthly!.id,
    );

    expect(changes.map(({ kind }) => kind)).toEqual([
      "archived",
      "edited",
      "added",
    ]);
    expect({ page, pages }).toEqual({ page: 1, pages: 1 });
    expect(
      (await data.listMilestoneSetChanges(monthly!.id, { size: 1, page: 3 }))
        .changes,
    ).toEqual([expect.objectContaining({ kind: "added" })]);
  });
});
