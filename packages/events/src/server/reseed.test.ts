import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { readHistory } from "@poc/history";
import { beforeEach, describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import { drainOutbox, memoryPublisher, reseed } from "./index.ts";

// A seed runs as the database's owner.
const db = await testDb<FixtureDatabase>({ owner: true });

const seededAt = new Date("2026-01-01T00:00:00Z");

const id = "01KJ4M8Z2B3W5Q6R7T8V9XYZA1";

/** A seeded Legal Entity, run by the Payroll provider `payrollProviderId`. */
const seeded = (payrollProviderId: string, legalName = "Recipher Ltd") => ({
  id,
  legalName,
  country: "GB",
  registrationNumber: "09876543",
  accountId: null,
  payrollProviderId,
});

/** Reseeds `row`, keeping its Payroll provider out of its Events. */
const reseedKeepingOut = (row: ReturnType<typeof seeded>) =>
  db.transaction().execute((trx) =>
    reseed(trx, {
      table: "legalEntities",
      rows: [row],
      seededAt,
      unannounced: ["payrollProviderId"],
    }),
  );

/** The Events the reseeds announced, emptying the outbox. */
async function announced() {
  const publisher = memoryPublisher();
  await drainOutbox(db, publisher);
  return publisher.published;
}

beforeEach(async () => {
  await db.deleteFrom("legalEntities").execute();
  await db.deleteFrom("history").execute();
  await announced();
});

describe("reseed", () => {
  it("announces every column but created_* by default", async () => {
    await reseedKeepingOut(seeded("PROVIDER-A"));

    await db.transaction().execute((trx) =>
      reseed(trx, {
        table: "legalEntities",
        rows: [seeded("PROVIDER-B", "Recipher Limited")],
        seededAt,
      }),
    );

    const [event] = await announced();
    expect(event!.detail).toMatchObject({
      legalEntity: {
        legalName: "Recipher Limited",
        payrollProviderId: "PROVIDER-B",
      },
      before: { legalName: "Recipher Ltd", payrollProviderId: "PROVIDER-A" },
    });
  });

  it("keeps an unannounced column out of the Event's record and before, but not out of its Change", async () => {
    await reseedKeepingOut(seeded("PROVIDER-A"));

    await reseedKeepingOut(seeded("PROVIDER-B", "Recipher Limited"));

    const [event] = await announced();
    expect(event!.detailType).toBe("Legal Entity changed");
    expect(event!.detail).not.toHaveProperty("legalEntity.payrollProviderId");
    expect(event!.detail).toMatchObject({
      legalEntity: { legalName: "Recipher Limited", version: 2 },
      before: { legalName: "Recipher Ltd" },
    });
    expect(event!.detail).not.toHaveProperty("before.payrollProviderId");
    const { changes } = await readHistory(db, { record: "legal-entity", id });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      before: { legalName: "Recipher Ltd", payrollProviderId: "PROVIDER-A" },
      after: { legalName: "Recipher Limited", payrollProviderId: "PROVIDER-B" },
    });
  });

  it("puts back a row differing only in an unannounced column, with its Change, announcing nothing", async () => {
    await reseedKeepingOut(seeded("PROVIDER-A"));

    await reseedKeepingOut(seeded("PROVIDER-B"));

    expect(await announced()).toEqual([]);
    expect(
      await db
        .selectFrom("legalEntities")
        .select(["payrollProviderId", "version"])
        .executeTakeFirst(),
    ).toEqual({ payrollProviderId: "PROVIDER-B", version: 2 });
    const { changes } = await readHistory(db, { record: "legal-entity", id });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      before: { payrollProviderId: "PROVIDER-A" },
      after: { payrollProviderId: "PROVIDER-B" },
    });
  });

  it("still announces a restore of an Archived row that differs only in an unannounced column", async () => {
    await reseedKeepingOut(seeded("PROVIDER-A"));
    await db.updateTable("legalEntities").set({ archived: true }).execute();

    await reseedKeepingOut(seeded("PROVIDER-B"));

    const [event] = await announced();
    expect(event!.detailType).toBe("Legal Entity changed");
    expect(event!.detail).not.toHaveProperty("legalEntity.payrollProviderId");
    expect(event!.detail).toMatchObject({ before: { archived: true } });
  });

  it("adds what `carried` gives a row's Event, from the seed's transaction, to its record but not its Change", async () => {
    await reseedKeepingOut(seeded("PROVIDER-A"));
    await db.updateTable("legalEntities").set({ archived: true }).execute();

    const asked: string[][] = [];
    await db.transaction().execute((trx) =>
      reseed(trx, {
        table: "legalEntities",
        rows: [seeded("PROVIDER-A", "Recipher Limited")],
        seededAt,
        unannounced: ["payrollProviderId"],
        carried: async (on, ids) => {
          expect(on).toBe(trx);
          asked.push([...ids]);
          return () => ({ closures: [{ date: "2027-01-15", name: null }] });
        },
      }),
    );

    expect(asked).toEqual([[id]]);
    const [event] = await announced();
    expect(event!.detail).toMatchObject({
      legalEntity: {
        legalName: "Recipher Limited",
        closures: [{ date: "2027-01-15", name: null }],
      },
    });
    expect(event!.detail).not.toHaveProperty("before.closures");
    const { changes } = await readHistory(db, {
      records: [{ record: "legal-entity", id }],
    });
    expect(changes[0]!.after).not.toHaveProperty("closures");
  });
});
