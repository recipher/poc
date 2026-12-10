// @vitest-environment node
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/** Inserts an Internal Legal Entity in `country` with `registrationNumber`. */
const insert = (country: Country, registrationNumber: string | null) =>
  owner
    .insertInto("legalEntities")
    .values({
      id: newId(),
      legalName: "Another Ltd",
      country,
      registrationNumber,
      accountId: null,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();

describe("legal_entities' registration numbers", () => {
  it("clash within a Country, ignoring case and spaces", async () => {
    // Acme's Scottish one is seeded as `SC 123456` in GB.
    await expect(insert("GB", "sc123456")).rejects.toThrow(
      /legal_entities_registration_number_key/,
    );
  });

  it("don't clash across Countries", async () => {
    await expect(insert("IE", "SC 123456")).resolves.toBeDefined();
  });

  it("count hyphens and other punctuation", async () => {
    // Brightside's is seeded as `84-1234567` in US.
    await expect(insert("US", "841234567")).resolves.toBeDefined();
  });

  it("never clash when there's none", async () => {
    await insert("FR", null);
    await expect(insert("FR", null)).resolves.toBeDefined();
  });
});
