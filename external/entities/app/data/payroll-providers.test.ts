// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Payroll providers, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<LegalEntityEvent>();
const data = createEntitiesData(db, alice, publisher);

const recipherPayroll = "01KJ4M8Z2B3W5Q6R7T8V9PP001";

/** The names of a page of Payroll providers. */
const namesOf = (page: { payrollProviders: { name: string }[] }) =>
  page.payrollProviders.map(({ name }) => name);

/** Adds an Archived External Payroll provider in `country`, by System. */
async function addArchived(name: string, country: "GB" | "FR" = "GB") {
  const id = newId();
  await owner
    .insertInto("payrollProviders")
    .values({
      id,
      name,
      kind: "external",
      country,
      archived: true,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  return id;
}

/** Leaves only the seeded Payroll providers. */
afterEach(async () => {
  await owner
    .deleteFrom("payrollProviders")
    .where("id", "not like", "01KJ4M8Z2B3W5Q6R7T8V9PP%")
    .execute();
});

describe("searchPayrollProviders", () => {
  it("lists the open ones by name, each with its kind and Country", async () => {
    const page = await data.searchPayrollProviders("");

    expect(page).toEqual({
      payrollProviders: [
        expect.objectContaining({ name: "Liffey Payroll Bureau" }),
        expect.objectContaining({ name: "Lohnwerk GmbH" }),
        expect.objectContaining({ name: "Northgate Payroll Services" }),
        {
          id: recipherPayroll,
          name: "Recipher Payroll",
          kind: "internal",
          country: "GB",
          region: "GB-ENG",
          archived: false,
        },
        expect.objectContaining({ name: "Recipher Payroll NL" }),
      ],
      page: 1,
      pages: 1,
    });
  });

  it("searches names, ignoring case", async () => {
    expect(namesOf(await data.searchPayrollProviders("PAYROLL n"))).toEqual([
      "Recipher Payroll NL",
    ]);
  });

  it("filters by Country and by kind", async () => {
    expect(
      namesOf(await data.searchPayrollProviders("", { country: "GB" })),
    ).toEqual(["Northgate Payroll Services", "Recipher Payroll"]);
    expect(
      namesOf(await data.searchPayrollProviders("", { kind: "internal" })),
    ).toEqual(["Recipher Payroll", "Recipher Payroll NL"]);
    expect(
      namesOf(
        await data.searchPayrollProviders("", {
          country: "GB",
          kind: "external",
        }),
      ),
    ).toEqual(["Northgate Payroll Services"]);
  });

  it("leaves Archived ones out, or, with archived, lists only them", async () => {
    await addArchived("Defunct Payroll");

    expect(namesOf(await data.searchPayrollProviders(""))).not.toContain(
      "Defunct Payroll",
    );
    expect(
      namesOf(await data.searchPayrollProviders("", { archived: true })),
    ).toEqual(["Defunct Payroll"]);
  });

  it("pages, showing the last page for one past the end", async () => {
    const page = await data.searchPayrollProviders("", { page: 9, size: 2 });

    expect(page.page).toBe(3);
    expect(page.pages).toBe(3);
    expect(namesOf(page)).toEqual(["Recipher Payroll NL"]);
  });
});

describe("listPayrollProviderCountries", () => {
  it("gives the Countries with a Payroll provider, Archived ones included", async () => {
    await addArchived("Paie Parisienne", "FR");

    expect((await data.listPayrollProviderCountries()).sort()).toEqual([
      "DE",
      "FR",
      "GB",
      "IE",
      "NL",
    ]);
  });
});

describe("findPayrollProvider", () => {
  it("finds one by its id, Archived or not", async () => {
    const id = await addArchived("Defunct Payroll");

    expect(await data.findPayrollProvider(id)).toEqual({
      id,
      name: "Defunct Payroll",
      kind: "external",
      country: "GB",
      region: null,
      archived: true,
    });
  });

  it.each([undefined, "not-an-id", "01KJ4M8Z2B3W5Q6R7T8V9PPZZZ"])(
    "finds none for %s",
    async (id) => {
      expect(await data.findPayrollProvider(id)).toBeUndefined();
    },
  );
});

describe("addPayrollProvider", () => {
  it("adds one, by the User, with its Added Change, announcing it", async () => {
    const before = publisher.published.length;
    const added = await data.addPayrollProvider({
      name: "Paie Parisienne",
      kind: "external",
      country: "FR",
      region: null,
    });

    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const { id } = added.value;
    expect(added.value).toEqual({
      id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
      name: "Paie Parisienne",
      kind: "external",
      country: "FR",
      region: null,
      archived: false,
    });
    expect(
      await owner
        .selectFrom("payrollProviders")
        .select(["version", "createdBy", "updatedBy"])
        .where("id", "=", id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ version: 1, createdBy: alice, updatedBy: alice });
    const { changes } = await data.listPayrollProviderChanges(id);
    expect(changes).toEqual([
      expect.objectContaining({
        record: "payroll-provider",
        recordId: id,
        kind: "added",
        version: 1,
        by: alice,
        before: null,
        after: {
          name: "Paie Parisienne",
          kind: "external",
          country: "FR",
          region: null,
          archived: false,
        },
      }),
    ]);
    expect(
      await owner.selectFrom("outbox").select("detailType").execute(),
    ).toEqual([]);
    expect(
      publisher.published.slice(before).map(({ detailType }) => detailType),
    ).toEqual(["Payroll provider added"]);
  });

  it("allows a name another Country already has", async () => {
    const added = await data.addPayrollProvider({
      name: "Recipher Payroll",
      kind: "internal",
      country: "FR",
      region: null,
    });

    expect(added.ok).toBe(true);
  });

  it("refuses a name its Country already has, ignoring case, naming the holder", async () => {
    expect(
      await data.addPayrollProvider({
        name: "recipher PAYROLL",
        kind: "external",
        country: "GB",
        region: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Recipher Payroll", archived: false },
    });
  });

  it("refuses a name an Archived one in its Country has, saying it's Archived, and writes nothing", async () => {
    await addArchived("Defunct Payroll");
    const before = await owner.selectFrom("history").select("id").execute();

    expect(
      await data.addPayrollProvider({
        name: "Defunct payroll",
        kind: "internal",
        country: "GB",
        region: null,
      }),
    ).toEqual({
      ok: false,
      failure: "nameTaken",
      holder: { name: "Defunct Payroll", archived: true },
    });
    expect(await owner.selectFrom("history").select("id").execute()).toEqual(
      before,
    );
  });

  it("refuses the second of two added at once", async () => {
    const input = {
      name: "Twin Payroll",
      kind: "external",
      country: "IE",
      region: null,
    } as const;

    const results = await Promise.all([
      data.addPayrollProvider(input),
      data.addPayrollProvider(input),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      {
        ok: false,
        failure: "nameTaken",
        holder: { name: "Twin Payroll", archived: false },
      },
    ]);
  });
});

describe("listPayrollProviderChanges", () => {
  it("gives a seeded one's Added Change, by System", async () => {
    const { changes, page, pages } =
      await data.listPayrollProviderChanges(recipherPayroll);

    expect({ page, pages }).toEqual({ page: 1, pages: 1 });
    expect(changes).toEqual([
      expect.objectContaining({ kind: "added", by: SYSTEM }),
    ]);
  });
});
