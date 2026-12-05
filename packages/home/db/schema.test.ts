import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

describe("stats", () => {
  const stat = { position: 100, label: "Open quotes", value: "7", change: "" };

  const insert = (changes: object) =>
    owner
      .insertInto("stats")
      .values({ ...stat, ...changes })
      .execute();

  it("accepts a valid stat", async () => {
    await insert({});

    const quotes = await owner
      .selectFrom("stats")
      .select(["label", "value"])
      .where("position", "=", 100)
      .executeTakeFirstOrThrow();
    expect(quotes).toEqual({ label: "Open quotes", value: "7" });
  });

  it("rejects a stat without a label, value or change", async () => {
    await expect(insert({ position: 101, label: null })).rejects.toThrow(
      /not-null constraint/,
    );
    await expect(insert({ position: 102, value: null })).rejects.toThrow(
      /not-null constraint/,
    );
    await expect(insert({ position: 103, change: null })).rejects.toThrow(
      /not-null constraint/,
    );
  });
});

describe("activity", () => {
  const activity = {
    id: "01KH00000000000000000000AA",
    at: new Date("2026-12-04T10:00:00Z"),
    text: "Quote sent to Juniper Builds",
  };

  const insert = (changes: object) =>
    owner
      .insertInto("activity")
      .values({ ...activity, ...changes })
      .execute();

  it("accepts a valid activity", async () => {
    await insert({});

    const sent = await owner
      .selectFrom("activity")
      .select(["at", "text"])
      .where("id", "=", activity.id)
      .executeTakeFirstOrThrow();
    expect(sent).toEqual({
      at: new Date("2026-12-04T10:00:00Z"),
      text: "Quote sent to Juniper Builds",
    });
  });

  it("rejects an id that isn't a ULID", async () => {
    await expect(insert({ id: "a1" })).rejects.toThrow(/check constraint/);
  });

  it("rejects an activity without a time or text", async () => {
    await expect(
      insert({ id: "01KH00000000000000000000AB", at: null }),
    ).rejects.toThrow(/not-null constraint/);
    await expect(
      insert({ id: "01KH00000000000000000000AC", text: null }),
    ).rejects.toThrow(/not-null constraint/);
  });
});

describe("week", () => {
  // The seed fills every day, so these change Monday or add other days.
  const setMondayJobs = (jobs: number | null) =>
    owner
      .updateTable("week")
      .set({ jobs: jobs as number })
      .where("day", "=", 1)
      .execute();

  it("accepts no jobs on a day", async () => {
    await setMondayJobs(0);

    const monday = await owner
      .selectFrom("week")
      .select("jobs")
      .where("day", "=", 1)
      .executeTakeFirstOrThrow();
    expect(monday.jobs).toBe(0);
  });

  it("rejects a day outside Monday (1) to Sunday (7)", async () => {
    await expect(
      owner.insertInto("week").values({ day: 0, jobs: 1 }).execute(),
    ).rejects.toThrow(/check constraint/);
    await expect(
      owner.insertInto("week").values({ day: 8, jobs: 1 }).execute(),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects negative or missing jobs", async () => {
    await expect(setMondayJobs(-1)).rejects.toThrow(/check constraint/);
    await expect(setMondayJobs(null)).rejects.toThrow(/not-null constraint/);
  });
});
