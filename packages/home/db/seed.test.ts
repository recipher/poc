import { accounts } from "@poc/account/seed";
import { runSeed } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { workers } from "@poc/worker/seed";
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
  week: await owner.selectFrom("week").selectAll().orderBy("day").execute(),
  workerCopies: await owner
    .selectFrom("workerCopies")
    .selectAll()
    .orderBy("id")
    .execute(),
  accountCopies: await owner
    .selectFrom("accountCopies")
    .selectAll()
    .orderBy("id")
    .execute(),
});

describe("Home's seed", () => {
  it("holds today's seeded figures and week", async () => {
    const { stats, week } = await everything();

    expect(stats).toEqual([
      {
        position: 3,
        label: "Jobs this week",
        value: "317",
        change: "+12% on last week",
      },
      {
        position: 4,
        label: "Revenue",
        value: "£48,250",
        change: "+8% on last week",
      },
    ]);
    expect(week.map(({ jobs }) => jobs)).toEqual([58, 64, 71, 49, 53, 17, 5]);
  });

  it("seeds no activity", async () => {
    expect(await owner.selectFrom("activity").select("id").execute()).toEqual(
      [],
    );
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
    await owner.updateTable("week").set({ jobs: 0 }).execute();

    await runSeed(owner, seed);

    expect(await everything()).toEqual(before);
  });
});

describe("Home's seeded Copies", () => {
  it("hold every Worker Worker seeds and every Account Account seeds, at version 1", async () => {
    const { workerCopies, accountCopies } = await everything();

    expect(workerCopies).toHaveLength(48);
    expect(workerCopies).toContainEqual({
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      status: "Active",
      archived: false,
      version: 1,
    });
    expect(workerCopies).toEqual(
      workers
        .map(({ id, status }) => ({ id, status, archived: false, version: 1 }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );

    expect(accountCopies).toHaveLength(8);
    expect(accountCopies).toContainEqual({
      id: "01KHHVYC00NXFW6B26SM9D5VRJ",
      status: "Trial",
      archived: false,
      version: 1,
    });
    expect(accountCopies).toEqual(
      accounts
        .map(({ id, status }) => ({ id, status, archived: false, version: 1 }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  });

  it("never roll back a record that Events have moved on", async () => {
    const worker = {
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      status: "On leave",
      archived: true,
      version: 4,
    };
    const account = {
      id: "01KHHVYC00NXFW6B26SM9D5VRJ",
      status: "Churned",
      archived: true,
      version: 2,
    };
    await owner
      .updateTable("workerCopies")
      .set(worker)
      .where("id", "=", worker.id)
      .execute();
    await owner
      .updateTable("accountCopies")
      .set(account)
      .where("id", "=", account.id)
      .execute();

    await runSeed(owner, seed);

    const { workerCopies, accountCopies } = await everything();
    expect(workerCopies).toContainEqual(worker);
    expect(accountCopies).toContainEqual(account);
  });

  it("put back a seeded record missing from a Copy", async () => {
    const before = await everything();
    await owner
      .deleteFrom("workerCopies")
      .where("id", "=", "01KEDEEB00QN9NMTWKHRHS5RQ9")
      .execute();
    await owner
      .deleteFrom("accountCopies")
      .where("id", "=", "01KH2DJ200SHCYE5YWRWCEN6CD")
      .execute();

    await runSeed(owner, seed);

    expect(await everything()).toEqual(before);
  });
});
