import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { countries } from "@poc/ui/lib/countries";
import type { Insertable } from "kysely";
import { describe, expect, it } from "vitest";

import type { AccountMembers, Accounts, DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const account = {
  id: "01KH00000000000000000000AA",
  name: "Juniper Builds",
  ownerEmail: "adabyrne@recipher.co.uk",
  country: "IE" as const,
  plan: "Team" as const,
  status: "Active" as const,
  customerSince: "2026-02-02",
  seats: 5,
  createdBy: SYSTEM,
  updatedBy: SYSTEM,
};

const insert = (changes: object) =>
  owner
    .insertInto("accounts")
    .values({ ...account, ...changes })
    .execute();

describe("accounts", () => {
  it("accepts a valid Account, stamping when it was made", async () => {
    await insert({});

    const juniper = await owner
      .selectFrom("accounts")
      .select(["customerSince", "createdAt", "updatedAt"])
      .where("id", "=", account.id)
      .executeTakeFirstOrThrow();
    expect(juniper.customerSince).toBe("2026-02-02");
    expect(juniper.createdAt).toBeInstanceOf(Date);
    expect(juniper.updatedAt).toBeInstanceOf(Date);
  });

  it("starts an Account not Archived, and never lets Archived be null", async () => {
    await insert({ id: "01KH00000000000000000000AJ" });

    const juniper = await owner
      .selectFrom("accounts")
      .select("archived")
      .where("id", "=", "01KH00000000000000000000AJ")
      .executeTakeFirstOrThrow();
    expect(juniper.archived).toBe(false);
    await expect(
      insert({ id: "01KH00000000000000000000AK", archived: null }),
    ).rejects.toThrow(/not-null constraint/);
  });

  it("never lets an Account have no Owner email", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AQ", ownerEmail: null }),
    ).rejects.toThrow(/not-null constraint/);
  });

  it("lets one Owner email own many Accounts", async () => {
    await insert({
      id: "01KH00000000000000000000AS",
      ownerEmail: "ada@x.test",
    });
    await insert({
      id: "01KH00000000000000000000AT",
      ownerEmail: "ada@x.test",
    });
  });

  it("rejects an id that isn't a ULID", async () => {
    await expect(insert({ id: "a1" })).rejects.toThrow(/check constraint/);
  });

  it("rejects an unknown plan or status", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AB", plan: "Gold" }),
    ).rejects.toThrow(/check constraint/);
    await expect(
      insert({ id: "01KH00000000000000000000AC", status: "Paused" }),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects negative seats", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AD", seats: -1 }),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects an Author without an id, name and email", async () => {
    await expect(
      insert({
        id: "01KH00000000000000000000AE",
        createdBy: { id: "system", name: "System" },
      }),
    ).rejects.toThrow(/check constraint/);
    await expect(
      insert({
        id: "01KH00000000000000000000AF",
        updatedBy: { id: 1, name: "System", email: "" },
      }),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects an Account without a country", async () => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { country, ...withoutCountry } = account;
    await expect(
      owner
        .insertInto("accounts")
        .values({
          ...withoutCountry,
          id: "01KH00000000000000000000AG",
        } as Insertable<Accounts>)
        .execute(),
    ).rejects.toThrow(/not-null constraint/);
  });

  it("rejects a country that isn't an assigned ISO 3166-1 alpha-2 code", async () => {
    for (const [i, country] of ["UK", "EU", "fr", "XK", "GBR"].entries()) {
      await expect(
        insert({ id: `01KH00000000000000000000B${i}`, country }),
      ).rejects.toThrow(/check constraint/);
    }
  });

  it("rejects a null country", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AH", country: null }),
    ).rejects.toThrow(/not-null constraint/);
  });

  it("starts an Account with no Region", async () => {
    await insert({ id: "01KH00000000000000000000AZ" });
    const row = await owner
      .selectFrom("accounts")
      .select("region")
      .where("id", "=", "01KH00000000000000000000AZ")
      .executeTakeFirstOrThrow();
    expect(row.region).toBeNull();
  });

  it("accepts a Region shaped as an ISO 3166-2 code", async () => {
    for (const [i, region] of ["IE-L", "GB-SCT", "FR-971"].entries()) {
      await insert({ id: `01KH00000000000000000000C${i}`, region });
    }
  });

  it("rejects a Region not shaped as an ISO 3166-2 code", async () => {
    for (const [i, region] of ["", "ie-l", "Leinster", "IE-ABCD"].entries()) {
      await expect(
        insert({ id: `01KH00000000000000000000D${i}`, region }),
      ).rejects.toThrow(/check constraint/);
    }
  });

  it("accepts every assigned ISO 3166-1 alpha-2 code", async () => {
    await owner
      .insertInto("accounts")
      .values(
        countries.map((country, i) => ({
          ...account,
          id: `01KH1${String(i).padStart(21, "0")}`,
          country,
        })),
      )
      .execute();
  });
});

describe("worker_copies", () => {
  const copy = {
    id: "01KH00000000000000000000CA",
    name: "Sanne Visser",
    role: "Site supervisor",
    status: "Active",
    country: "NL",
    accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
    archived: false,
    version: 3,
  };

  it("holds a Worker's id, name, role, status, country, Account, archived and version", async () => {
    await owner.insertInto("workerCopies").values(copy).execute();

    expect(
      await owner
        .selectFrom("workerCopies")
        .selectAll()
        .where("id", "=", copy.id)
        .executeTakeFirst(),
    ).toEqual(copy);
  });

  it("holds a Worker without an Account", async () => {
    const id = "01KH00000000000000000000CD";
    await owner
      .insertInto("workerCopies")
      .values({ ...copy, id, accountId: null })
      .execute();

    expect(
      await owner
        .selectFrom("workerCopies")
        .select("accountId")
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ accountId: null });
  });

  it("holds each Worker once", async () => {
    const id = "01KH00000000000000000000CB";
    await owner
      .insertInto("workerCopies")
      .values({ ...copy, id })
      .execute();

    await expect(
      owner
        .insertInto("workerCopies")
        .values({ ...copy, id })
        .execute(),
    ).rejects.toThrow(/duplicate key/);
  });

  it.each(["name", "role", "status", "country", "archived", "version"])(
    "never lets %s be null",
    async (column) => {
      await expect(
        owner
          .insertInto("workerCopies")
          .values({ ...copy, id: "01KH00000000000000000000CC", [column]: null })
          .execute(),
      ).rejects.toThrow(/not-null constraint/);
    },
  );
});

describe("legal_entity_copies", () => {
  const copy = {
    id: "01KH00000000000000000000GA",
    accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
    legalName: "Acme Construction Ltd",
    country: "GB",
    registrationNumber: "01234567",
    region: "GB-ENG",
    archived: false,
    version: 3,
  };

  it("holds a Legal Entity's id, Account, legal name, Country, Region, registration number, archived and version", async () => {
    await owner.insertInto("legalEntityCopies").values(copy).execute();

    expect(
      await owner
        .selectFrom("legalEntityCopies")
        .selectAll()
        .where("id", "=", copy.id)
        .executeTakeFirst(),
    ).toEqual(copy);
  });

  it("holds a Legal Entity without a registration number", async () => {
    const id = "01KH00000000000000000000GB";
    await owner
      .insertInto("legalEntityCopies")
      .values({ ...copy, id, registrationNumber: null })
      .execute();

    expect(
      await owner
        .selectFrom("legalEntityCopies")
        .select("registrationNumber")
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ registrationNumber: null });
  });

  it.each(["accountId", "legalName", "country", "archived", "version"])(
    "never lets %s be null",
    async (column) => {
      await expect(
        owner
          .insertInto("legalEntityCopies")
          .values({ ...copy, id: "01KH00000000000000000000GC", [column]: null })
          .execute(),
      ).rejects.toThrow(/not-null constraint/);
    },
  );
});

describe("account_members", () => {
  const member = (email: string, roles: string[]) =>
    owner
      .insertInto("accountMembers")
      .values({
        accountId: account.id,
        email,
        roles,
      } as Insertable<AccountMembers>)
      .execute();

  it("holds any of the three Account roles, and no other", async () => {
    await member("pam@roles.test", [
      "payroll_manager",
      "workforce_manager",
      "hr_manager",
    ]);

    await expect(member("amy@roles.test", ["account_manager"])).rejects.toThrow(
      /check constraint/,
    );
  });
});
