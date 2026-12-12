// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import {
  netherlandsPayrollTeam,
  ukPayrollTeam,
} from "../test/operations-teams.ts";

// The cases edit and Archive Legal Entities, so editing gets its own
// database. Each case edits a different seeded one.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

/** The Legal Entity's own Changes, newest first, without its Pay groups'. */
async function ownChanges(id: string) {
  const { changes } = await data.listChanges(id);
  return { changes: changes.filter(({ record }) => record === "legal-entity") };
}

const recipherLtd = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";

/** The seeded Payroll providers the seeded Legal Entities have. */
const recipherPayrollNl = "01KJ4M8Z2B3W5Q6R7T8V9PP002";
const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";
const liffey = "01KJ4M8Z2B3W5Q6R7T8V9PP004";

describe("editLegalEntity", () => {
  it("saves its legal name, Country and registration number, by the User, with an Edited Change of only what changed", async () => {
    const edited = await data.editLegalEntity(recipherLtd, {
      legalName: "Recipher Holdings Ltd",
      country: "IE",
      region: null,
      registrationNumber: "09876543",
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
    });

    expect(edited).toEqual({
      ok: true,
      value: {
        id: recipherLtd,
        legalName: "Recipher Holdings Ltd",
        country: "IE",
        region: null,
        registrationNumber: "09876543",
        archived: false,
        belongsTo: null,
        payrollProvider: {
          id: recipherPayroll,
          name: "Recipher Payroll",
          archived: false,
        },
        operationsTeam: { id: ukPayrollTeam, name: "UK Payroll Team" },
      },
    });
    expect(await data.findLegalEntity(recipherLtd)).toEqual(
      edited.ok && edited.value,
    );
    const { changes } = await ownChanges(recipherLtd);
    // Newest first, after the seed's Added.
    expect(changes.map(({ kind }) => kind)).toEqual(["edited", "added"]);
    expect(changes[0]).toMatchObject({
      version: 2,
      by: alice,
      before: { legalName: "Recipher Ltd", country: "GB" },
      after: { legalName: "Recipher Holdings Ltd", country: "IE" },
    });
  });
});

const recipherBv = "01KJ4M8Z2B3W5Q6R7T8V9XYZA2";
const acmeLtd = "01KJNQKN5K5CZ3Z8HHS8STQ9GN";
const acmeScotland = "01KJDNKQ5538NDAC7GTNTBF3TS";
const acmeIreland = "01KJ8S8JD20R3NM8C9GS2AZFK5";
const brightside = "01KJK1WYRTYSDK9DYGNKH26GH0";
const dunmore = "01KJWTZN4WHJ1FT5QZZJDNVH6B";
const evergreen = "01KJ8CRWFYGFEB5AXEY9XCAXXQ";
const fairway = "01KJZ74HDG3FS1H67W3ZZNPS5T";

/** Archives the Legal Entity with `id`, as Archive will. */
const archive = (id: string) =>
  owner
    .updateTable("legalEntities")
    .set({ archived: true })
    .where("id", "=", id)
    .execute();

describe("editLegalEntity's Changes", () => {
  it("records nothing for a save that changes nothing", async () => {
    const edited = await data.editLegalEntity(recipherBv, {
      legalName: "Recipher B.V.",
      country: "NL",
      region: null,
      registrationNumber: "81234567",
      payrollProviderId: recipherPayrollNl,
      operationsTeamId: netherlandsPayrollTeam,
    });

    expect(edited).toMatchObject({ ok: true, value: { id: recipherBv } });
    const { changes } = await ownChanges(recipherBv);
    expect(changes.map(({ kind }) => kind)).toEqual(["added"]);
  });

  it("records a cleared registration number as none", async () => {
    await data.editLegalEntity(acmeLtd, {
      legalName: "Acme Construction Ltd",
      country: "GB",
      region: null,
      registrationNumber: null,
      payrollProviderId: northgate,
      operationsTeamId: ukPayrollTeam,
    });

    expect(await data.findLegalEntity(acmeLtd)).toMatchObject({
      registrationNumber: null,
      belongsTo: { name: "Acme Construction" },
    });
    const [change] = (await ownChanges(acmeLtd)).changes;
    expect(change).toMatchObject({
      kind: "edited",
      before: { registrationNumber: "04567812" },
      after: { registrationNumber: null },
    });
  });

  it("lets the last save win", async () => {
    const first = {
      legalName: "Brightside Homes LLC",
      country: "US",
      region: null,
      registrationNumber: "84-1234567",
      payrollProviderId: recipherPayroll,
      operationsTeamId: ukPayrollTeam,
    } as const;
    await data.editLegalEntity(brightside, first);
    await data.editLegalEntity(brightside, {
      ...first,
      legalName: "Brightside Homes Holdings, Inc.",
    });

    expect(await data.findLegalEntity(brightside)).toMatchObject({
      legalName: "Brightside Homes Holdings, Inc.",
    });
    const { changes } = await ownChanges(brightside);
    expect(changes.map(({ kind, version }) => [kind, version])).toEqual([
      ["edited", 3],
      ["edited", 2],
      ["added", 1],
    ]);
  });
});

describe("editLegalEntity's refusals", () => {
  it("refuses an unknown id", async () => {
    expect(
      await data.editLegalEntity("01KJZZZZZZZZZZZZZZZZZZZZZZ", {
        legalName: "Nobody Ltd",
        country: "GB",
        region: null,
        registrationNumber: null,
        payrollProviderId: recipherPayroll,
        operationsTeamId: ukPayrollTeam,
      }),
    ).toEqual({ ok: false, failure: "notFound" });
  });

  it("refuses an Archived Legal Entity, changing nothing", async () => {
    await archive(dunmore);

    expect(
      await data.editLegalEntity(dunmore, {
        legalName: "Dunmore Estates Holdings (Pty) Ltd",
        country: "ZA",
        region: null,
        registrationNumber: "2015/123456/07",
        payrollProviderId: recipherPayroll,
        operationsTeamId: ukPayrollTeam,
      }),
    ).toEqual({ ok: false, failure: "archived" });
    expect(await data.findLegalEntity(dunmore)).toMatchObject({
      legalName: "Dunmore Estates (Pty) Ltd",
    });
    const { changes } = await ownChanges(dunmore);
    expect(changes.map(({ kind }) => kind)).toEqual(["added"]);
  });

  it("refuses a registration number another holds in the Country, ignoring case and spaces, naming it", async () => {
    expect(
      await data.editLegalEntity(acmeIreland, {
        legalName: "Acme Construction Ireland Ltd",
        country: "GB",
        region: null,
        registrationNumber: "sc 123456",
        payrollProviderId: liffey,
        operationsTeamId: ukPayrollTeam,
      }),
    ).toEqual({
      ok: false,
      failure: "registrationNumberTaken",
      holder: {
        legalName: "Acme Construction (Scotland) Ltd",
        archived: false,
      },
    });
    expect(await data.findLegalEntity(acmeIreland)).toMatchObject({
      country: "IE",
      registrationNumber: "654321",
    });
  });

  it("says when the holder is Archived", async () => {
    await archive(fairway);

    expect(
      await data.editLegalEntity(evergreen, {
        legalName: "Evergreen Maintenance K.K.",
        country: "IN",
        region: null,
        registrationNumber: "U70100MH2015PTC123456",
        payrollProviderId: recipherPayroll,
        operationsTeamId: ukPayrollTeam,
      }),
    ).toEqual({
      ok: false,
      failure: "registrationNumberTaken",
      holder: { legalName: "Fairway Lettings Private Limited", archived: true },
    });
  });

  it("lets it keep its own number, however it's written", async () => {
    const edited = await data.editLegalEntity(acmeScotland, {
      legalName: "Acme Construction (Scotland) Ltd",
      country: "GB",
      region: null,
      registrationNumber: "SC123456",
      payrollProviderId: northgate,
      operationsTeamId: "01KJ4M8Z2B3W5Q6R7T8V9TM002",
    });

    expect(edited).toMatchObject({
      ok: true,
      value: { registrationNumber: "SC123456" },
    });
  });
});
