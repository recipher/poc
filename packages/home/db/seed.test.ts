import { runSeed } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { seed } from "./seed.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

const everything = async () => ({
  stats: await owner
    .selectFrom("stats")
    .selectAll()
    .orderBy("position")
    .execute(),
  activity: await owner
    .selectFrom("activity")
    .selectAll()
    .orderBy("id")
    .execute(),
  week: await owner.selectFrom("week").selectAll().orderBy("day").execute(),
});

describe("Home's seed", () => {
  it("holds today's figures, activity and week", async () => {
    const { stats, activity, week } = await everything();

    expect(stats).toHaveLength(4);
    expect(stats[3]).toEqual({
      position: 4,
      label: "Revenue",
      value: "£48,250",
      change: "+8% on last week",
    });
    expect(activity).toHaveLength(6);
    expect(activity.at(-1)).toEqual({
      id: "01M8XMGFJ069AZ61PTSJ3HJ5K9",
      at: new Date("2026-12-03T09:42:00Z"),
      text: "Alice Chen completed a boiler service in London",
    });
    expect(week.map(({ jobs }) => jobs)).toEqual([58, 64, 71, 49, 53, 17, 5]);
  });

  it("derives each activity's ULID from when it happened", async () => {
    const { activity } = await everything();

    // A ULID's first 10 characters are its time, in milliseconds.
    for (const { id, at } of activity) {
      const ms = [...id.slice(0, 10)].reduce(
        (time, char) =>
          time * 32 + "0123456789ABCDEFGHJKMNPQRSTVWXYZ".indexOf(char),
        0,
      );
      expect(new Date(ms)).toEqual(at);
    }
  });

  it("changes nothing when run again", async () => {
    const before = await everything();

    await runSeed(owner, seed);

    expect(await everything()).toEqual(before);
  });

  it("puts changed seeded rows back to the seed's values", async () => {
    const before = await everything();
    await owner
      .updateTable("stats")
      .set({ value: "£1" })
      .where("position", "=", 4)
      .execute();
    await owner
      .updateTable("activity")
      .set({ text: "Nothing happened" })
      .execute();
    await owner.updateTable("week").set({ jobs: 0 }).execute();

    await runSeed(owner, seed);

    expect(await everything()).toEqual(before);
  });
});
