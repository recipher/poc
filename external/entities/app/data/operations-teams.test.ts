// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";
import {
  operationsTeamInput,
  type OperationsTeamInput,
} from "./operations-team-input.server.ts";
import type { OperationsTeamsPage } from "./operations-teams.server.ts";

// The cases add and edit Operations teams, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<LegalEntityEvent>();
const data = createEntitiesData(db, alice, publisher);

/** Adds an Operations team, returning its id. */
async function add(input: OperationsTeamInput) {
  const added = await data.addOperationsTeam(input);
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

/** The kinds and versions of the Operations team's Changes, newest first. */
async function kindsOf(id: string) {
  const { changes } = await data.listOperationsTeamChanges(id);
  return changes.map(({ kind, version }) => [kind, version]);
}

/** The names on a page of the list. */
const namesOf = (page: OperationsTeamsPage) =>
  page.operationsTeams.map(({ name }) => name);

// First, while the database holds only the seeded teams.
describe("searchOperationsTeams", () => {
  it("lists the open teams by name, each with its Country and Region", async () => {
    expect(await data.searchOperationsTeams("")).toEqual({
      operationsTeams: [
        expect.objectContaining({ name: "Netherlands Payroll Team" }),
        expect.objectContaining({ name: "Portugal Payroll Team" }),
        {
          id: "01KJ4M8Z2B3W5Q6R7T8V9TM002",
          name: "Scotland Payroll Team",
          country: "GB",
          region: "GB-SCT",
          archived: false,
        },
        expect.objectContaining({ name: "UK Payroll Team" }),
      ],
      page: 1,
      pages: 1,
    });
  });

  it("searches names, ignoring case", async () => {
    expect(namesOf(await data.searchOperationsTeams("LAND"))).toEqual([
      "Netherlands Payroll Team",
      "Scotland Payroll Team",
    ]);
  });

  it("filters by Country, with the search", async () => {
    expect(
      namesOf(await data.searchOperationsTeams("", { country: "GB" })),
    ).toEqual(["Scotland Payroll Team", "UK Payroll Team"]);
    expect(
      namesOf(await data.searchOperationsTeams("land", { country: "GB" })),
    ).toEqual(["Scotland Payroll Team"]);
  });

  it("pages, showing the last page for one past the end", async () => {
    const page = await data.searchOperationsTeams("", { page: 9, size: 3 });

    expect(page.page).toBe(2);
    expect(page.pages).toBe(2);
    expect(namesOf(page)).toEqual(["UK Payroll Team"]);
  });

  it("leaves Archived teams out, or, with archived, lists only them", async () => {
    const id = await add({ name: "Shut Team", country: "FR", region: null });
    await data.archiveOperationsTeam(id);

    expect(namesOf(await data.searchOperationsTeams(""))).not.toContain(
      "Shut Team",
    );
    expect(
      namesOf(await data.searchOperationsTeams("", { archived: true })),
    ).toEqual(["Shut Team"]);
  });
});

describe("listOperationsTeamCountries", () => {
  it("gives the Countries with a team, once each, Archived ones included", async () => {
    const id = await add({ name: "Closed Team", country: "SE", region: null });
    await data.archiveOperationsTeam(id);

    const countries = await data.listOperationsTeamCountries();
    expect(countries).toEqual(expect.arrayContaining(["GB", "NL", "PT", "SE"]));
    expect(countries.filter((country) => country === "GB")).toHaveLength(1);
  });
});

describe("addOperationsTeam", () => {
  it("adds a team, by the User, with an Added Change of its fields, announcing it", async () => {
    publisher.published.length = 0;
    const added = await data.addOperationsTeam({
      name: "Glasgow Payroll Team",
      country: "GB",
      region: "GB-SCT",
    });

    expect(added).toEqual({
      ok: true,
      value: {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        name: "Glasgow Payroll Team",
        country: "GB",
        region: "GB-SCT",
        archived: false,
      },
    });
    const id = added.ok ? added.value.id : "";
    expect(await data.findOperationsTeam(id)).toEqual(added.ok && added.value);
    const { changes } = await data.listOperationsTeamChanges(id);
    expect(changes).toEqual([
      expect.objectContaining({
        record: "operations-team",
        kind: "added",
        version: 1,
        by: alice,
        before: null,
        after: {
          name: "Glasgow Payroll Team",
          country: "GB",
          region: "GB-SCT",
          archived: false,
        },
      }),
    ]);
    expect(publisher.published.map(({ detailType }) => detailType)).toEqual([
      "Operations team added",
    ]);
  });

  it("lets a Country have any number of teams", async () => {
    await add({ name: "Cork Payroll Team", country: "IE", region: null });
    await add({ name: "Galway Payroll Team", country: "IE", region: null });

    const inIreland = (await data.listOperationsTeams()).filter(
      ({ name }) =>
        name === "Cork Payroll Team" || name === "Galway Payroll Team",
    );
    expect(inIreland).toHaveLength(2);
  });

  it("refuses a name another team has, ignoring case, in any Country, naming it, and adds nothing", async () => {
    await add({ name: "Lisbon Payroll Team", country: "PT", region: null });

    expect(
      await data.addOperationsTeam({
        name: "LISBON payroll team",
        country: "GB",
        region: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Lisbon Payroll Team", archived: false },
    });
    expect(
      (await data.listOperationsTeams()).filter(
        ({ name }) => name.toLowerCase() === "lisbon payroll team",
      ),
    ).toHaveLength(1);
  });

  it("refuses the name of an Archived team, saying it's Archived", async () => {
    await owner
      .insertInto("operationsTeams")
      .values({
        id: newId(),
        name: "Old Payroll Team",
        country: "GB",
        archived: true,
        createdBy: SYSTEM,
        updatedBy: SYSTEM,
      })
      .execute();

    expect(
      await data.addOperationsTeam({
        name: "old payroll team",
        country: "GB",
        region: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Old Payroll Team", archived: true },
    });
  });
});

describe("listOperationsTeams", () => {
  it("lists every team by name, ignoring case", async () => {
    await add({ name: "aardvark Team", country: "GB", region: null });
    await add({ name: "Zebra Team", country: "IE", region: null });

    const names = (await data.listOperationsTeams()).map(({ name }) => name);
    expect(names[0]).toBe("aardvark Team");
    expect(names.at(-1)).toBe("Zebra Team");
    expect(names).toEqual(
      [...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
    );
  });
});

describe("findOperationsTeam", () => {
  it("finds none for an unknown or malformed id", async () => {
    expect(
      await data.findOperationsTeam("01KJZZZZZZZZZZZZZZZZZZZZZZ"),
    ).toBeUndefined();
    expect(await data.findOperationsTeam("not-an-id")).toBeUndefined();
    expect(await data.findOperationsTeam(undefined)).toBeUndefined();
  });
});

describe("editOperationsTeam", () => {
  it("saves its name, Country and Region, by the User, with an Edited Change of only what changed, announcing it", async () => {
    const id = await add({
      name: "Edinburgh Team",
      country: "GB",
      region: "GB-SCT",
    });

    const edited = await data.editOperationsTeam(id, {
      name: "Belfast Team",
      country: "GB",
      region: "GB-NIR",
    });

    expect(edited).toEqual({
      ok: true,
      value: {
        id,
        name: "Belfast Team",
        country: "GB",
        region: "GB-NIR",
        archived: false,
      },
    });
    expect(await data.findOperationsTeam(id)).toEqual(
      edited.ok && edited.value,
    );
    const { changes } = await data.listOperationsTeamChanges(id);
    expect(changes[0]).toEqual(
      expect.objectContaining({
        record: "operations-team",
        kind: "edited",
        version: 2,
        by: alice,
        before: { name: "Edinburgh Team", region: "GB-SCT" },
        after: { name: "Belfast Team", region: "GB-NIR" },
      }),
    );
    expect(publisher.published.at(-1)).toMatchObject({
      detailType: "Operations team changed",
      detail: { before: { name: "Edinburgh Team", region: "GB-SCT" } },
    });
  });

  it("writes nothing for a save that changes nothing", async () => {
    const input = { name: "Still Team", country: "FR", region: null } as const;
    const id = await add(input);

    expect(await data.editOperationsTeam(id, input)).toEqual({
      ok: true,
      value: { id, ...input, archived: false },
    });
    expect(await kindsOf(id)).toEqual([["added", 1]]);
  });

  it("lets the last save win", async () => {
    const input = { name: "Twice Team", country: "FR", region: null } as const;
    const id = await add(input);

    await data.editOperationsTeam(id, { ...input, name: "Twice Team A" });
    await data.editOperationsTeam(id, { ...input, name: "Twice Team B" });

    expect(await data.findOperationsTeam(id)).toMatchObject({
      name: "Twice Team B",
    });
    expect(await kindsOf(id)).toEqual([
      ["edited", 3],
      ["edited", 2],
      ["added", 1],
    ]);
  });

  it("refuses an unknown or malformed id", async () => {
    const input = { name: "Nobody Team", country: "FR", region: null } as const;

    expect(
      await data.editOperationsTeam("01KJZZZZZZZZZZZZZZZZZZZZZZ", input),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(await data.editOperationsTeam("not-an-id", input)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });

  it("refuses a name another team has, ignoring case, naming it, and writes nothing", async () => {
    await add({ name: "Taken Team", country: "DE", region: null });
    const id = await add({ name: "Taker Team", country: "GB", region: null });

    expect(
      await data.editOperationsTeam(id, {
        name: "taken TEAM",
        country: "GB",
        region: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Taken Team", archived: false },
    });
    expect(await data.findOperationsTeam(id)).toMatchObject({
      name: "Taker Team",
    });
    expect(await kindsOf(id)).toEqual([["added", 1]]);
  });

  it("refuses an Archived team, changing nothing", async () => {
    const input = { name: "Gone Team", country: "FR", region: null } as const;
    const id = await add(input);
    await data.archiveOperationsTeam(id);

    expect(
      await data.editOperationsTeam(id, { ...input, name: "Back Team" }),
    ).toEqual({ ok: false, failure: "archived" });
    expect(await data.findOperationsTeam(id)).toMatchObject({
      name: "Gone Team",
    });
    expect(await kindsOf(id)).toEqual([
      ["archived", 2],
      ["added", 1],
    ]);
  });

  it("lets a team change the case of its own name", async () => {
    const id = await add({ name: "case team", country: "GB", region: null });

    expect(
      await data.editOperationsTeam(id, {
        name: "Case Team",
        country: "GB",
        region: null,
      }),
    ).toMatchObject({ ok: true, value: { name: "Case Team" } });
  });
});

describe("operationsTeamInput", () => {
  it("takes a Region of the chosen Country", () => {
    expect(
      operationsTeamInput.parse({
        operationsTeamName: " Glasgow Team ",
        country: "GB",
        region: "GB-SCT",
      }),
    ).toEqual({ name: "Glasgow Team", country: "GB", region: "GB-SCT" });
  });

  it("takes no Region for a blank one", () => {
    expect(
      operationsTeamInput.parse({
        operationsTeamName: "Lyon Team",
        country: "FR",
        region: "",
      }),
    ).toEqual({ name: "Lyon Team", country: "FR", region: null });
  });

  it("rejects a Region from another Country, at the Region", () => {
    const parsed = operationsTeamInput.safeParse({
      operationsTeamName: "Wrong Team",
      country: "IE",
      region: "GB-SCT",
    });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues).toEqual([
      expect.objectContaining({
        path: ["region"],
        message: "Choose one of the country’s regions",
      }),
    ]);
  });

  it("asks for a name and a Country", () => {
    const parsed = operationsTeamInput.safeParse({
      operationsTeamName: "  ",
      country: "XX",
    });

    expect(
      parsed.error?.issues.map(({ path, message }) => [path[0], message]),
    ).toEqual([
      ["operationsTeamName", "Enter a name"],
      ["country", "Choose a country"],
    ]);
  });
});
