// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { countries } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const worker = {
  id: "01KH00000000000000000000AA",
  name: "Mia Novak",
  role: "Painter",
  status: "Active" as const,
  location: "York",
  country: "GB" as const,
  email: "mia.novak@example.com",
  startDate: "2026-02-02",
  createdBy: SYSTEM,
  updatedBy: SYSTEM,
};

const insert = (changes: object) =>
  owner
    .insertInto("workers")
    .values({ ...worker, ...changes })
    .execute();

describe("workers", () => {
  it("accepts a valid Worker, stamping when it was made", async () => {
    await insert({});

    const mia = await owner
      .selectFrom("workers")
      .select(["createdAt", "updatedAt"])
      .where("id", "=", worker.id)
      .executeTakeFirstOrThrow();
    expect(mia.createdAt).toBeInstanceOf(Date);
    expect(mia.updatedAt).toBeInstanceOf(Date);
  });

  it("starts a Worker not Archived, and never lets Archived be null", async () => {
    await insert({ id: "01KH00000000000000000000AJ", email: "aj@example.com" });

    const mia = await owner
      .selectFrom("workers")
      .select("archived")
      .where("id", "=", "01KH00000000000000000000AJ")
      .executeTakeFirstOrThrow();
    expect(mia.archived).toBe(false);
    await expect(
      insert({
        id: "01KH00000000000000000000AK",
        email: "ak@example.com",
        archived: null,
      }),
    ).rejects.toThrow(/not-null constraint/);
  });

  it("rejects an id that isn't a ULID", async () => {
    await expect(insert({ id: "w1" })).rejects.toThrow(/check constraint/);
  });

  it("rejects an unknown status", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AB", status: "Retired" }),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects a Worker without a country", async () => {
    await expect(
      insert({
        id: "01KH00000000000000000000AF",
        email: "c@example.com",
        country: undefined,
      }),
    ).rejects.toThrow(/null value/);
  });

  it.each(["UK", "EU", "fr", "XK", "CQ"])(
    "rejects %s, which isn't an assigned ISO 3166-1 alpha-2 code",
    async (country) => {
      await expect(
        insert({ id: "01KH00000000000000000000AG", country }),
      ).rejects.toThrow(/check constraint/);
    },
  );

  it("rejects a null country", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AH", country: null }),
    ).rejects.toThrow(/null value/);
  });

  it("accepts every assigned ISO 3166-1 alpha-2 code", async () => {
    const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    const rows = countries.map((country, i) => ({
      ...worker,
      id: `01KJ00000000000000000000${crockford[i >> 5]}${crockford[i & 31]}`,
      email: `${country}@example.com`,
      country,
    }));
    const rollback = new Error("rollback");

    await expect(
      owner.transaction().execute(async (trx) => {
        await trx.insertInto("workers").values(rows).execute();
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it("rejects an email another Worker has, in any case", async () => {
    await expect(
      insert({
        id: "01KH00000000000000000000AC",
        email: "SANNEVISSER@recipher.co.uk",
      }),
    ).rejects.toThrow(/duplicate key/);
  });

  it("rejects an Author without an id, name and email", async () => {
    await expect(
      insert({
        id: "01KH00000000000000000000AD",
        email: "a@example.com",
        createdBy: { id: "system", name: "System" },
      }),
    ).rejects.toThrow(/check constraint/);
    await expect(
      insert({
        id: "01KH00000000000000000000AE",
        email: "b@example.com",
        updatedBy: { id: 1, name: "System", email: "" },
      }),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("a Worker's Account", () => {
  it("starts a Worker with no Account", async () => {
    await insert({ id: "01KH00000000000000000000BA", email: "ba@example.com" });

    const mia = await owner
      .selectFrom("workers")
      .select("accountId")
      .where("id", "=", "01KH00000000000000000000BA")
      .executeTakeFirstOrThrow();
    expect(mia.accountId).toBeNull();
  });

  it("takes an Account the Copy doesn't hold, since the Copy can lag", async () => {
    await insert({
      id: "01KH00000000000000000000BB",
      email: "bb@example.com",
      accountId: "01KH00000000000000000000ZZ",
    });

    const mia = await owner
      .selectFrom("workers")
      .select("accountId")
      .where("id", "=", "01KH00000000000000000000BB")
      .executeTakeFirstOrThrow();
    expect(mia.accountId).toBe("01KH00000000000000000000ZZ");
  });
});

describe("a Worker's Leaving date", () => {
  it("starts a Worker with none, as the old server's inserts leave it", async () => {
    await insert({ id: "01KH00000000000000000000VA", email: "va@example.com" });

    const mia = await owner
      .selectFrom("workers")
      .select("leavingDate")
      .where("id", "=", "01KH00000000000000000000VA")
      .executeTakeFirstOrThrow();
    expect(mia.leavingDate).toBeNull();
  });

  it("holds a date, read back as written", async () => {
    await insert({
      id: "01KH00000000000000000000VB",
      email: "vb@example.com",
      leavingDate: "2027-03-31",
    });

    const mia = await owner
      .selectFrom("workers")
      .select("leavingDate")
      .where("id", "=", "01KH00000000000000000000VB")
      .executeTakeFirstOrThrow();
    expect(mia.leavingDate).toBe("2027-03-31");
  });
});

describe("a Worker's Service date", () => {
  const serviceDate = async (id: string) =>
    (
      await owner
        .selectFrom("workers")
        .select("serviceDate")
        .where("id", "=", id)
        .executeTakeFirstOrThrow()
    ).serviceDate;

  it("starts a Worker with none, as the old server's inserts leave it", async () => {
    await insert({ id: "01KH00000000000000000000VC", email: "vc@example.com" });

    expect(await serviceDate("01KH00000000000000000000VC")).toBeNull();
  });

  it("holds a date, read back as written, and lets the old server move the Start date before it", async () => {
    const id = "01KH00000000000000000000VD";
    await insert({ id, email: "vd@example.com", serviceDate: "2021-03-01" });
    // The server one deploy behind knows no Service date to check against.
    await owner
      .updateTable("workers")
      .set({ startDate: "2020-01-06" })
      .where("id", "=", id)
      .execute();

    expect(await serviceDate(id)).toBe("2021-03-01");
  });
});

describe("account_copies", () => {
  const copy = {
    id: "01KH00000000000000000000CA",
    name: "Acme Construction",
    country: "GB",
    region: "GB-ENG",
    ownerEmail: "priyashah@recipher.co.uk",
    archived: false,
    version: 3,
  };

  it("holds an Account's id, name, country, Region, Owner email, members, archived and version", async () => {
    await owner.insertInto("accountCopies").values(copy).execute();

    expect(
      await owner
        .selectFrom("accountCopies")
        .selectAll()
        .where("id", "=", copy.id)
        .executeTakeFirst(),
    ).toEqual({ ...copy, memberEmails: [] });
  });

  it("holds each Account once", async () => {
    await expect(
      owner.insertInto("accountCopies").values(copy).execute(),
    ).rejects.toThrow(/duplicate key/);
  });

  it.each(["name", "country", "archived", "version"])(
    "never lets %s be null",
    async (column) => {
      await expect(
        owner
          .insertInto("accountCopies")
          .values({ ...copy, id: "01KH00000000000000000000CB", [column]: null })
          .execute(),
      ).rejects.toThrow(/not-null constraint/);
    },
  );

  it("lets the Owner email be null, as an Event from before Owner emails has none", async () => {
    const ownerless = {
      ...copy,
      id: "01KH00000000000000000000CC",
      ownerEmail: null,
    };
    await owner.insertInto("accountCopies").values(ownerless).execute();

    expect(
      await owner
        .selectFrom("accountCopies")
        .select("ownerEmail")
        .where("id", "=", ownerless.id)
        .executeTakeFirst(),
    ).toEqual({ ownerEmail: null });
  });
});
