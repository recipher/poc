// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { TeamKind } from "../lib/operations-teams.ts";
import { monthlyPayGroup } from "../test/pay-groups.ts";
import { recipherPayroll } from "../test/payroll-providers.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Legal Entities and Operations teams, and Archive some, so
// they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<LegalEntityEvent>();
const data = createEntitiesData(db, alice, publisher);

const unknown = "01KJZZZZZZZZZZZZZZZZZZZZZZ";

/** Adds an Operations team, returning its id. */
async function addTeam(name = `Team ${newId()}`, kind: TeamKind = "payroll") {
  const added = await data.addOperationsTeam({
    name,
    kind,
    country: "DE",
    region: null,
  });
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/** Adds an Operations team Archived, by System, returning its id. */
async function addArchivedTeam() {
  const id = newId();
  await owner
    .insertInto("operationsTeams")
    .values({
      id,
      name: `Archived ${id}`,
      country: "DE",
      archived: true,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Adds an Internal Legal Entity in DE operated by `operationsTeamId`. */
const add = (legalName: string, operationsTeamId: string) =>
  data.addLegalEntity({
    belongsTo: "internal",
    legalName,
    country: "DE",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId,
    firstPayGroup: monthlyPayGroup,
  });

/** Adds one as `add` does, throwing if it's refused, giving its id. */
async function added(legalName: string, operationsTeamId: string) {
  const result = await add(legalName, operationsTeamId);
  if (!result.ok) throw new Error(result.failure);
  return result.value.id;
}

/** Edits the Legal Entity added as `added` does, to `operationsTeamId`. */
const editTeam = (id: string, legalName: string, operationsTeamId: string) =>
  data.editLegalEntity(id, {
    legalName,
    country: "DE",
    region: null,
    registrationNumber: null,
    payrollProviderId: recipherPayroll,
    operationsTeamId,
  });

/** The Legal Entity's own Changes, newest first. */
async function ownChanges(id: string) {
  const { changes } = await readHistory(db, { record: "legal-entity", id });
  return changes;
}

/** The kinds of the Operations team's Changes, newest first. */
async function teamChangeKinds(id: string) {
  const { changes } = await data.listOperationsTeamChanges(id);
  return changes.map(({ kind }) => kind);
}

describe("a Legal Entity's Operations team", () => {
  it("is stored by Add, in the Legal Entity's Added Change by id, and shown by name", async () => {
    const team = await addTeam("Berlin Payroll Team");
    const id = await added("Team Eins GmbH", team);

    expect(await data.findLegalEntity(id)).toMatchObject({
      operationsTeam: { id: team, name: "Berlin Payroll Team" },
    });
    expect(await ownChanges(id)).toEqual([
      expect.objectContaining({
        kind: "added",
        after: expect.objectContaining({ operationsTeamId: team }),
      }),
    ]);
    expect(await teamChangeKinds(team)).toEqual(["added"]);
  });

  it("is refused on Add when it's Archived, adding nothing", async () => {
    const archived = await addArchivedTeam();

    expect(await add("Geschlossen Team GmbH", archived)).toEqual({
      ok: false,
      failure: "operationsTeamArchived",
    });
    expect(
      (await data.searchLegalEntities("Geschlossen Team GmbH")).legalEntities,
    ).toEqual([]);
  });

  it("is refused on Add when there's no such team", async () => {
    expect(await add("Niemand Team GmbH", unknown)).toEqual({
      ok: false,
      failure: "operationsTeamUnavailable",
    });
  });

  it.each(["hr", "finance", "onboarding", "account"] as const)(
    "is refused when newly chosen and of the Team kind %s, on Add and on Edit, changing nothing",
    async (kind) => {
      const team = await addTeam(undefined, kind);
      const refused = { ok: false, failure: "operationsTeamNotPayroll" };

      expect(await add(`Falsch ${kind} GmbH`, team)).toEqual(refused);
      expect(
        (await data.searchLegalEntities(`Falsch ${kind} GmbH`)).legalEntities,
      ).toEqual([]);

      const own = await addTeam();
      const id = await added(`Richtig ${kind} GmbH`, own);
      expect(await editTeam(id, `Richtig ${kind} GmbH`, team)).toEqual(refused);
      expect(await data.findLegalEntity(id)).toMatchObject({
        operationsTeam: { id: own },
      });
    },
  );

  it("changes on Edit, in one Edited Change on the Legal Entity, from the old team to the new, and none on either team", async () => {
    const from = await addTeam();
    const to = await addTeam("Hamburg Payroll Team");
    const id = await added("Wechsel Team GmbH", from);

    const edited = await editTeam(id, "Wechsel Team GmbH", to);

    expect(edited).toMatchObject({
      ok: true,
      value: { operationsTeam: { id: to, name: "Hamburg Payroll Team" } },
    });
    expect(await ownChanges(id)).toEqual([
      expect.objectContaining({
        kind: "edited",
        version: 2,
        before: { operationsTeamId: from },
        after: { operationsTeamId: to },
      }),
      expect.objectContaining({ kind: "added" }),
    ]);
    expect(await teamChangeKinds(from)).toEqual(["added"]);
    expect(await teamChangeKinds(to)).toEqual(["added"]);
  });

  it("is given on Edit to a Legal Entity that had none, recorded from none", async () => {
    const team = await addTeam();
    const id = await added("Ohne Team GmbH", team);
    await owner
      .updateTable("legalEntities")
      .set({ operationsTeamId: null })
      .where("id", "=", id)
      .execute();
    expect(await data.findLegalEntity(id)).toMatchObject({
      operationsTeam: null,
    });

    await editTeam(id, "Ohne Team GmbH", team);

    expect((await ownChanges(id))[0]).toMatchObject({
      kind: "edited",
      before: { operationsTeamId: null },
      after: { operationsTeamId: team },
    });
  });

  it("is refused on Edit when newly chosen and Archived, changing nothing", async () => {
    const team = await addTeam();
    const archived = await addArchivedTeam();
    const id = await added("Neu Team GmbH", team);

    expect(await editTeam(id, "Neu Team AG", archived)).toEqual({
      ok: false,
      failure: "operationsTeamArchived",
    });
    expect(await data.findLegalEntity(id)).toMatchObject({
      legalName: "Neu Team GmbH",
      operationsTeam: { id: team },
    });
  });

  it("is refused on Edit when newly chosen and unknown", async () => {
    const id = await added("Unbekannt Team GmbH", await addTeam());

    expect(await editTeam(id, "Unbekannt Team GmbH", unknown)).toEqual({
      ok: false,
      failure: "operationsTeamUnavailable",
    });
  });

  it("is announced: an Edit of only it announces the Legal Entity, a version on, with it as before", async () => {
    const team = await addTeam();
    const id = await added("Stumm Team GmbH", team);
    const other = await addTeam();

    await editTeam(id, "Stumm Team GmbH", other);

    const event = publisher.published.at(-1)!;
    expect(event.detailType).toBe("Legal Entity changed");
    expect(event.detail).toMatchObject({
      legalEntity: { id, operationsTeamId: other, version: 2 },
      before: { operationsTeamId: team },
    });
    expect((await ownChanges(id))[0]).toMatchObject({ kind: "edited" });
  });

  it("is carried by the Legal Entity Event, and its before", async () => {
    const team = await addTeam();
    const id = await added("Laut Team GmbH", team);
    const other = await addTeam();

    await editTeam(id, "Laut Team AG", other);

    const event = publisher.published.at(-1)!;
    expect(event.detailType).toBe("Legal Entity changed");
    expect(event.detail.legalEntity).toMatchObject({ operationsTeamId: other });
    expect(event.detail.before).toEqual({
      legalName: "Laut Team GmbH",
      operationsTeamId: team,
    });
  });
});

describe("listOperationsTeamUsedBy", () => {
  it("lists the Legal Entities it operates now, Archived ones too, by legal name", async () => {
    const team = await addTeam();
    const zeta = await added("Zeta Team GmbH", team);
    const alpha = await added("Alpha Team GmbH", team);
    const moved = await added("Moved Team GmbH", team);
    await editTeam(moved, "Moved Team GmbH", await addTeam());
    await data.archiveLegalEntity(zeta);

    expect(await data.listOperationsTeamUsedBy(team)).toEqual([
      {
        id: alpha,
        legalName: "Alpha Team GmbH",
        country: "DE",
        archived: false,
      },
      { id: zeta, legalName: "Zeta Team GmbH", country: "DE", archived: true },
    ]);
  });

  it("lists none for a team that operates none, or an unknown or malformed id", async () => {
    expect(await data.listOperationsTeamUsedBy(await addTeam())).toEqual([]);
    expect(await data.listOperationsTeamUsedBy(unknown)).toEqual([]);
    expect(await data.listOperationsTeamUsedBy("nope")).toEqual([]);
  });
});

describe("archiveOperationsTeam", () => {
  it("Archives a team that operates none, by the User, with an Archived Change", async () => {
    const team = await addTeam("Leer Payroll Team");

    expect(await data.archiveOperationsTeam(team)).toEqual({
      ok: true,
      value: expect.objectContaining({
        id: team,
        name: "Leer Payroll Team",
        archived: true,
      }),
    });
    expect(await data.findOperationsTeam(team)).toMatchObject({
      archived: true,
    });
    const { changes } = await data.listOperationsTeamChanges(team);
    expect(changes[0]).toMatchObject({
      kind: "archived",
      by: alice,
      before: { archived: false },
      after: { archived: true },
    });
  });

  it("refuses a team that operates a Legal Entity, Archived or not, giving the count, and writes nothing", async () => {
    const team = await addTeam();
    await added("Eins Betrieb GmbH", team);
    await data.archiveLegalEntity(await added("Zwei Betrieb GmbH", team));

    expect(await data.archiveOperationsTeam(team)).toEqual({
      ok: false,
      failure: "operatesLegalEntities",
      legalEntities: 2,
    });
    expect(await data.findOperationsTeam(team)).toMatchObject({
      archived: false,
    });
    expect(await teamChangeKinds(team)).toEqual(["added"]);
  });

  it("Archives a team once its Legal Entities have moved to another", async () => {
    const team = await addTeam();
    const id = await added("Umzug GmbH", team);
    await editTeam(id, "Umzug GmbH", await addTeam());

    expect((await data.archiveOperationsTeam(team)).ok).toBe(true);
  });

  it("writes nothing for a team already Archived", async () => {
    const team = await addTeam();
    await data.archiveOperationsTeam(team);

    expect((await data.archiveOperationsTeam(team)).ok).toBe(true);
    expect(await teamChangeKinds(team)).toEqual(["archived", "added"]);
  });

  it("refuses an unknown or malformed id as not found", async () => {
    expect(await data.archiveOperationsTeam(unknown)).toEqual({
      ok: false,
      failure: "notFound",
    });
    expect(await data.archiveOperationsTeam("nope")).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});

describe("restoreOperationsTeam", () => {
  it("restores an Archived team to the list, by the User, with a Restored Change", async () => {
    const team = await addTeam();
    await data.archiveOperationsTeam(team);

    const restored = await data.restoreOperationsTeam(team);

    expect(restored).toEqual({
      ok: true,
      value: expect.objectContaining({ id: team, archived: false }),
    });
    if (!restored.ok) return;
    expect(
      (await data.searchOperationsTeams(restored.value.name)).operationsTeams,
    ).toEqual([restored.value]);
    const { changes } = await data.listOperationsTeamChanges(team);
    expect(changes[0]).toEqual(
      expect.objectContaining({
        kind: "restored",
        version: 3,
        by: alice,
        before: { archived: true },
        after: { archived: false },
      }),
    );
  });

  it("lets a Legal Entity newly choose it again, and then can't be Archived", async () => {
    const team = await addTeam();
    await data.archiveOperationsTeam(team);
    await data.restoreOperationsTeam(team);

    const id = await added("Wieder GmbH", team);

    expect(await data.findLegalEntity(id)).toMatchObject({
      operationsTeam: { id: team },
    });
    expect(await data.archiveOperationsTeam(team)).toEqual({
      ok: false,
      failure: "operatesLegalEntities",
      legalEntities: 1,
    });
  });

  it("writes nothing for a team that isn't Archived", async () => {
    const team = await addTeam();

    expect((await data.restoreOperationsTeam(team)).ok).toBe(true);
    expect(await teamChangeKinds(team)).toEqual(["added"]);
  });

  it("refuses an unknown or malformed id as not found", async () => {
    for (const id of [unknown, "nope"]) {
      expect(await data.restoreOperationsTeam(id)).toEqual({
        ok: false,
        failure: "notFound",
      });
    }
  });
});
