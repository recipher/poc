// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import type { PayGroupInput } from "./pay-group-input.server.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { ukPayrollTeam } from "../test/operations-teams.ts";

// The cases add Legal Entities and Archive an Account, so adding gets its
// own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const cobalt = "01KHHVYC00NXFW6B26SM9D5VRJ";

/** A first Pay group as the Add form gives one. */
const firstPayGroup: PayGroupInput = {
  name: "Monthly",
  frequency: "monthly",
  periodStart: null,
  rule: { kind: "last-day" },
  payrollProviderId: null,
  milestoneSetId: null,
};

describe("addLegalEntity", () => {
  it("adds an Internal Legal Entity with its Payroll provider and first Pay group, by the User, with both Added Changes, the Legal Entity's first", async () => {
    const added = await data.addLegalEntity({
      belongsTo: "internal",
      legalName: "Recipher GmbH",
      country: "DE",
      region: null,
      registrationNumber: "HRB 12345",
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup: {
        name: "Weekly hourly",
        frequency: "weekly",
        periodStart: "2026-01-05",
        rule: { kind: "days-after-end", days: 3 },
        payrollProviderId: null,
        milestoneSetId: null,
      },
    });

    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const id = added.value.id;
    expect(await data.findLegalEntity(id)).toEqual({
      id,
      legalName: "Recipher GmbH",
      country: "DE",
      region: null,
      registrationNumber: "HRB 12345",
      archived: false,
      belongsTo: null,
      payrollProvider: {
        id: recipherPayroll,
        name: "Recipher Payroll",
        archived: false,
      },
      operationsTeam: { id: ukPayrollTeam, name: "UK Payroll Team" },
    });
    const payGroups = await data.listPayGroups(id);
    expect(payGroups).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-Z]{26}$/),
        legalEntityId: id,
        name: "Weekly hourly",
        frequency: "weekly",
        periodStart: "2026-01-05",
        rule: { kind: "days-after-end", days: 3 },
        payrollProviderId: null,
        milestoneSetId: null,
        archived: false,
      },
    ]);
    const { changes } = await data.listChanges(id);
    // Newest first: the Pay group's was written after the Legal Entity's.
    expect(changes).toEqual([
      expect.objectContaining({
        record: "pay-group",
        recordId: payGroups[0]!.id,
        kind: "added",
        version: 1,
        by: alice,
        before: null,
        after: {
          legalEntityId: id,
          name: "Weekly hourly",
          frequency: "weekly",
          periodStart: "2026-01-05",
          rule: { kind: "days-after-end", days: 3 },
          payrollProviderId: "legal-entity",
          milestoneSet: "Default",
          archived: false,
        },
      }),
      expect.objectContaining({
        record: "legal-entity",
        recordId: id,
        kind: "added",
        version: 1,
        by: alice,
        before: null,
        after: {
          legalName: "Recipher GmbH",
          country: "DE",
          region: null,
          registrationNumber: "HRB 12345",
          payrollProviderId: recipherPayroll,
          operationsTeamId: ukPayrollTeam,
          belongsTo: "internal",
          archived: false,
        },
      }),
    ]);
  });

  it("writes nothing when its first Pay group can't be written", async () => {
    await expect(
      data.addLegalEntity({
        belongsTo: "internal",
        legalName: "Half Written GmbH",
        country: "DE",
        region: null,
        registrationNumber: null,
        // Past a Weekly period's 7 days, which the table refuses too.
        payrollProviderId: recipherPayroll,
        operationsTeamId: ukPayrollTeam,
        firstPayGroup: {
          name: "Weekly",
          frequency: "weekly",
          periodStart: "2026-01-05",
          rule: { kind: "days-after-end", days: 8 },
          payrollProviderId: null,
          milestoneSetId: null,
        },
      }),
    ).rejects.toThrow();

    expect(
      (await data.searchLegalEntities("Half Written GmbH")).legalEntities,
    ).toEqual([]);
  });

  it("adds an Account's Legal Entity, its Added Change recording the Account's id", async () => {
    const added = await data.addLegalEntity({
      belongsTo: acme,
      legalName: "Acme Construction GmbH",
      country: "DE",
      region: null,
      registrationNumber: null,
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup,
    });

    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(await data.findLegalEntity(added.value.id)).toMatchObject({
      registrationNumber: null,
      belongsTo: { id: acme, name: "Acme Construction", archived: false },
    });
    const { changes } = await data.listChanges(added.value.id);
    expect(changes.at(-1)!.after).toMatchObject({
      belongsTo: acme,
      registrationNumber: null,
    });
  });
});

describe("addLegalEntity's Belongs-to check", () => {
  it("refuses an Archived Account, adding nothing", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", cobalt)
      .execute();

    expect(
      await data.addLegalEntity({
        belongsTo: cobalt,
        legalName: "Cobalt Facilities Ltd",
        country: "GB",
        region: null,
        registrationNumber: null,
        payrollProviderId: recipherPayroll,
        operationsTeamId: ukPayrollTeam,
        firstPayGroup,
      }),
    ).toEqual({ ok: false, failure: "accountArchived" });
    expect(
      (await data.searchLegalEntities("Cobalt Facilities Ltd")).legalEntities,
    ).toEqual([]);
  });

  it("refuses an Account Entities' Copy doesn't hold", async () => {
    expect(
      await data.addLegalEntity({
        belongsTo: "01KJZZZZZZZZZZZZZZZZZZZZZZ",
        legalName: "Nobody's Ltd",
        country: "GB",
        region: null,
        registrationNumber: null,
        payrollProviderId: recipherPayroll,
        operationsTeamId: ukPayrollTeam,
        firstPayGroup,
      }),
    ).toEqual({ ok: false, failure: "accountUnavailable" });
  });
});

describe("addLegalEntity's registration-number clash", () => {
  const add = (country: Country, registrationNumber: string | null) =>
    data.addLegalEntity({
      belongsTo: "internal",
      legalName: "Clashing Ltd",
      country,
      region: null,
      registrationNumber,
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
      firstPayGroup,
    });

  it("refuses a number held in the same Country, ignoring case and spaces, naming its holder", async () => {
    expect(await add("GB", "sc123 456")).toEqual({
      ok: false,
      failure: "registrationNumberTaken",
      holder: {
        legalName: "Acme Construction (Scotland) Ltd",
        archived: false,
      },
    });
  });

  it("allows the same number in another Country", async () => {
    expect((await add("FR", "SC 123456")).ok).toBe(true);
  });

  it("counts punctuation", async () => {
    expect((await add("US", "841234567")).ok).toBe(true);
  });

  it("refuses a number an Archived Legal Entity holds, saying it's Archived", async () => {
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("legalName", "=", "Recipher B.V.")
      .execute();

    expect(await add("NL", "81234567")).toEqual({
      ok: false,
      failure: "registrationNumberTaken",
      holder: { legalName: "Recipher B.V.", archived: true },
    });
  });

  it("never clashes on none", async () => {
    expect((await add("BR", null)).ok).toBe(true);
    expect((await add("BR", null)).ok).toBe(true);
  });

  it("lets the index decide between two added at once: the second is refused", async () => {
    const [first, second] = await Promise.all([
      add("ES", "B-12345678"),
      add("ES", "b-123 45678"),
    ]);

    expect([first.ok, second.ok].sort()).toEqual([false, true]);
    expect([first, second].find((added) => !added.ok)).toEqual({
      ok: false,
      failure: "registrationNumberTaken",
      holder: { legalName: "Clashing Ltd", archived: false },
    });
  });
});
