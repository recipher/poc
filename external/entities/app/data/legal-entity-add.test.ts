// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// The cases add Legal Entities and Archive an Account, so adding gets its
// own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher());

const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const cobalt = "01KHHVYC00NXFW6B26SM9D5VRJ";

describe("addLegalEntity", () => {
  it("adds an Internal Legal Entity, by the User, with its Added Change", async () => {
    const added = await data.addLegalEntity({
      belongsTo: "internal",
      legalName: "Recipher GmbH",
      country: "DE",
      registrationNumber: "HRB 12345",
    });

    expect(added.ok).toBe(true);
    if (!added.ok) return;
    const id = added.value.id;
    expect(await data.findLegalEntity(id)).toEqual({
      id,
      legalName: "Recipher GmbH",
      country: "DE",
      registrationNumber: "HRB 12345",
      archived: false,
      belongsTo: null,
    });
    const { changes } = await data.listChanges(id);
    expect(changes).toEqual([
      expect.objectContaining({
        kind: "added",
        version: 1,
        by: alice,
        before: null,
        after: {
          legalName: "Recipher GmbH",
          country: "DE",
          registrationNumber: "HRB 12345",
          belongsTo: "internal",
          archived: false,
        },
      }),
    ]);
  });

  it("adds an Account's Legal Entity, its Added Change recording the Account's id", async () => {
    const added = await data.addLegalEntity({
      belongsTo: acme,
      legalName: "Acme Construction GmbH",
      country: "DE",
      registrationNumber: null,
    });

    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(await data.findLegalEntity(added.value.id)).toMatchObject({
      registrationNumber: null,
      belongsTo: { id: acme, name: "Acme Construction", archived: false },
    });
    const { changes } = await data.listChanges(added.value.id);
    expect(changes[0]!.after).toMatchObject({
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
        registrationNumber: null,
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
        registrationNumber: null,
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
      registrationNumber,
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
