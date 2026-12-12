// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { seed } from "./seed.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";

const workers = () =>
  owner.selectFrom("workerCopies").selectAll().orderBy("id").execute();
const accounts = () =>
  owner.selectFrom("accountCopies").selectAll().orderBy("id").execute();

describe("Time's seed", () => {
  it("holds a Copy of the platform's 54 seeded Workers, 45 of them on its 8 seeded Accounts, at version 1, none Archived", async () => {
    const held = await workers();
    const accountIds = new Set((await accounts()).map(({ id }) => id));

    expect(held).toHaveLength(54);
    expect(
      held.filter(({ accountId }) => accountId && accountIds.has(accountId)),
    ).toHaveLength(45);
    expect(held.filter(({ accountId }) => accountId === null)).toHaveLength(9);
    for (const worker of held) {
      expect(worker).toMatchObject({ archived: false, version: 1 });
    }
  });

  it("copies each Worker's whole record, as Worker seeds it", async () => {
    const sanne = (await workers()).find(
      ({ id }) => id === "01KE5Q8600QHD3G5NVDNREMKPT",
    );

    expect(sanne).toEqual({
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      name: "Sanne Visser",
      role: "Site supervisor",
      status: "Active",
      location: "Utrecht",
      country: "NL",
      region: "NL-UT",
      email: "sannevisser@recipher.co.uk",
      startDate: "2021-03-15",
      accountId: acme,
      payGroupId: null,
      archived: false,
      version: 1,
    });
  });

  it("holds a Copy of the platform's 8 seeded Accounts, with their Owners, Regions and members, and no Closures or Worked Holidays", async () => {
    const held = await accounts();

    expect(held).toHaveLength(8);
    expect(held.find(({ id }) => id === acme)).toEqual({
      id: acme,
      name: "Acme Construction",
      country: "GB",
      region: "GB-ENG",
      ownerEmail: "priyashah@recipher.co.uk",
      memberEmails: ["paulagrant@recipher.co.uk", "wendycole@recipher.co.uk"],
      closures: [],
      workedHolidays: [],
      archived: false,
      version: 1,
    });
    expect(held.find(({ name }) => name === "Granite & Co")?.region).toBeNull();
    for (const account of held) {
      expect(account.ownerEmail).toMatch(/@recipher\.co\.uk$/);
      expect(account).toMatchObject({ archived: false, version: 1 });
    }
    expect(
      held
        .filter(({ id }) => id !== acme)
        .map(({ memberEmails }) => memberEmails),
    ).toEqual(Array(7).fill([]));
  });

  it("changes nothing when run again, and never rolls back what Events moved on", async () => {
    await owner
      .updateTable("workerCopies")
      .set({ name: "Sanne de Vries", archived: true, version: 3 })
      .where("id", "=", "01KE5Q8600QHD3G5NVDNREMKPT")
      .execute();
    const before = { workers: await workers(), accounts: await accounts() };

    await seed(owner);

    expect({ workers: await workers(), accounts: await accounts() }).toEqual(
      before,
    );
  });
});
