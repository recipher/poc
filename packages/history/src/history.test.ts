import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../test/fixture.ts";
import { addChange, readHistory } from "./index.ts";

const db = await testDb<FixtureDatabase>();

const by = { id: "auth0|alice", name: "Alice Admin", email: "alice@x.test" };

const christmas = (id = newId()) => ({
  id,
  version: 1,
  name: "Christmas Day",
  date: "2027-12-25",
  regions: [],
  removed: false,
  createdAt: "2026-12-08T10:00:00.000Z",
  updatedBy: by,
});

describe("a record's History", () => {
  it("keeps a record of any kind the App names", async () => {
    const holiday = christmas();

    await addChange(db, {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: holiday,
    });

    const history = await readHistory(db, {
      record: "holiday",
      id: holiday.id,
    });
    expect(history).toMatchObject({ page: 1, pages: 1 });
    expect(history.changes).toEqual([
      {
        id: expect.any(String),
        kind: "added",
        version: 1,
        by,
        at: expect.any(Date),
        before: null,
        after: {
          name: "Christmas Day",
          date: "2027-12-25",
          regions: [],
          removed: false,
        },
      },
    ]);
  });

  it("keeps only the fields a Change changed, and gives back their before", async () => {
    const holiday = christmas();
    await addChange(db, {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: holiday,
    });

    const before = await addChange(db, {
      record: "holiday",
      kind: "edited",
      by,
      before: holiday,
      after: { ...holiday, version: 2, name: "Xmas", regions: ["GB-ENG"] },
    });

    expect(before).toEqual({ name: "Christmas Day", regions: [] });
    const { changes } = await readHistory(db, {
      record: "holiday",
      id: holiday.id,
    });
    expect(
      changes.map(({ kind, version, before, after }) => ({
        kind,
        version,
        before,
        after,
      })),
    ).toEqual([
      {
        kind: "edited",
        version: 2,
        before: { name: "Christmas Day", regions: [] },
        after: { name: "Xmas", regions: ["GB-ENG"] },
      },
      expect.objectContaining({ kind: "added", version: 1 }),
    ]);
  });

  it("keeps the whole record before and after when asked, changed or not", async () => {
    const holiday = christmas();
    await addChange(db, {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: holiday,
    });

    const before = await addChange(db, {
      record: "holiday",
      kind: "edited",
      by,
      whole: true,
      before: { name: "Christmas Day", regions: [] },
      after: { id: holiday.id, version: 2, name: "Xmas", regions: [] },
    });

    expect(before).toEqual({ name: "Christmas Day", regions: [] });
    const { changes } = await readHistory(db, {
      record: "holiday",
      id: holiday.id,
    });
    expect(changes[0]).toMatchObject({
      before: { name: "Christmas Day", regions: [] },
      after: { name: "Xmas", regions: [] },
    });
  });

  it("keeps each kind of record's History apart", async () => {
    const id = newId();
    await addChange(db, {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: christmas(id),
    });

    expect(await readHistory(db, { record: "region", id })).toEqual({
      changes: [],
      page: 1,
      pages: 1,
      size: 10,
      total: 0,
    });
  });

  it("pages newest first, a page past the end showing the last", async () => {
    const holiday = christmas();
    await addChange(db, {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: holiday,
    });
    for (const version of [2, 3]) {
      await addChange(db, {
        record: "holiday",
        kind: "edited",
        by,
        before: { ...holiday, name: `v${version - 1}` },
        after: { ...holiday, version, name: `v${version}` },
      });
    }

    const page = await readHistory(db, {
      record: "holiday",
      id: holiday.id,
      page: 9,
      size: 2,
    });

    expect(page).toMatchObject({ page: 2, pages: 2 });
    expect(page.changes.map((change) => change.version)).toEqual([1]);
  });

  it("keeps the reason a Change gives, such as an Email change by System", async () => {
    const holiday = christmas();
    await addChange(db, {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: holiday,
    });

    await addChange(db, {
      record: "holiday",
      kind: "edited",
      by: SYSTEM,
      reason: "Email change",
      before: holiday,
      after: { ...holiday, version: 2, name: "Xmas" },
    });

    const { changes } = await readHistory(db, {
      record: "holiday",
      id: holiday.id,
    });
    expect(changes[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      reason: "Email change",
    });
    expect(changes[1]).not.toHaveProperty("reason");
  });

  it("keeps a removed Change, to a record a write took out but kept", async () => {
    const holiday = christmas();
    await addChange(db, {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: holiday,
    });

    await addChange(db, {
      record: "holiday",
      kind: "removed",
      by: SYSTEM,
      before: holiday,
      after: { ...holiday, version: 2, removed: true },
    });

    const { changes } = await readHistory(db, {
      record: "holiday",
      id: holiday.id,
    });
    expect(changes[0]).toMatchObject({
      kind: "removed",
      version: 2,
      before: { removed: false },
      after: { removed: true },
    });
  });

  it("refuses a second Change at the same version of a record", async () => {
    const holiday = christmas();
    const change = {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: holiday,
    } as const;
    await addChange(db, change);

    await expect(addChange(db, change)).rejects.toThrow();
  });
});

describe("several records' Histories", () => {
  const region = (id = newId()) => ({
    id,
    version: 1,
    name: "England",
    removed: false,
  });

  it("come back as one page, newest first across records, each Change naming its record", async () => {
    const holiday = christmas();
    const england = region();
    await addChange(db, {
      record: "holiday",
      kind: "added",
      by,
      before: null,
      after: holiday,
    });
    await addChange(db, {
      record: "region",
      kind: "added",
      by,
      before: null,
      after: england,
    });
    await addChange(db, {
      record: "holiday",
      kind: "edited",
      by,
      before: holiday,
      after: { ...holiday, version: 2, name: "Xmas" },
    });

    const history = await readHistory(db, {
      records: [
        { record: "holiday", id: holiday.id },
        { record: "region", id: england.id },
      ],
    });

    expect(history).toMatchObject({ page: 1, pages: 1 });
    expect(
      history.changes.map(({ record, recordId, kind, version }) => ({
        record,
        recordId,
        kind,
        version,
      })),
    ).toEqual([
      { record: "holiday", recordId: holiday.id, kind: "edited", version: 2 },
      { record: "region", recordId: england.id, kind: "added", version: 1 },
      { record: "holiday", recordId: holiday.id, kind: "added", version: 1 },
    ]);
  });

  it("put Changes made at one time newest first by their ids", async () => {
    const holiday = christmas();
    const england = region();
    // One transaction, so both Changes have its time.
    await db.transaction().execute(async (trx) => {
      await addChange(trx, {
        record: "holiday",
        kind: "added",
        by,
        before: null,
        after: holiday,
      });
      await addChange(trx, {
        record: "region",
        kind: "added",
        by,
        before: null,
        after: england,
      });
    });

    const { changes } = await readHistory(db, {
      records: [
        { record: "region", id: england.id },
        { record: "holiday", id: holiday.id },
      ],
    });

    expect(changes[0]?.at).toEqual(changes[1]?.at);
    expect(changes.map(({ record }) => record)).toEqual(["region", "holiday"]);
  });

  it("page as one, a page past the end showing the last", async () => {
    const holiday = christmas();
    const england = region();
    for (const after of [holiday, england]) {
      await addChange(db, {
        record: after === holiday ? "holiday" : "region",
        kind: "added",
        by,
        before: null,
        after,
      });
    }
    await addChange(db, {
      record: "holiday",
      kind: "edited",
      by,
      before: holiday,
      after: { ...holiday, version: 2, name: "Xmas" },
    });

    const records = [
      { record: "holiday", id: holiday.id },
      { record: "region", id: england.id },
    ];
    const first = await readHistory(db, { records, size: 2 });
    const past = await readHistory(db, { records, page: 9, size: 2 });

    expect(first).toMatchObject({ page: 1, pages: 2, total: 3 });
    expect(
      first.changes.map(({ record, version }) => [record, version]),
    ).toEqual([
      ["holiday", 2],
      ["region", 1],
    ]);
    expect(past).toMatchObject({ page: 2, pages: 2 });
    expect(
      past.changes.map(({ record, version }) => [record, version]),
    ).toEqual([["holiday", 1]]);
  });
});
