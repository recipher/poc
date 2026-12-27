import { accounts, members } from "@poc/account/seed";
import { runSeed } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { payRunRecord } from "@poc/events";
import { workers } from "@poc/worker/seed";
import { describe, expect, it } from "vitest";

import { localSeed, localSeedOn, seed } from "./seed.ts";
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
  legalEntityCopies: await owner
    .selectFrom("legalEntityCopies")
    .selectAll()
    .orderBy("id")
    .execute(),
  payGroupCopies: await owner
    .selectFrom("payGroupCopies")
    .selectAll()
    .orderBy("id")
    .execute(),
  payRunCopies: await owner
    .selectFrom("payRunCopies")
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

    await runSeed(owner, localSeed);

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

    await runSeed(owner, localSeed);

    expect(await everything()).toEqual(before);
  });
});

const acme = accounts.find(({ name }) => name === "Acme Construction")!;

describe("Home's seeded Copies", () => {
  it("hold every Worker Worker seeds and every Account Account seeds, whole, at version 1", async () => {
    // As a deployed stage seeds them, without what only a local one has.
    await owner.deleteFrom("workerCopies").execute();
    await owner.deleteFrom("accountCopies").execute();

    await runSeed(owner, seed);

    const { workerCopies, accountCopies } = await everything();
    expect(workerCopies).toHaveLength(68);
    expect(workerCopies).toContainEqual({
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      name: "Sanne Visser",
      status: "Active",
      email: "sannevisser@recipher.co.uk",
      country: "NL",
      accountId: acme.id,
      payGroupId: null,
      startDate: "2021-03-15",
      leavingDate: null,
      archived: false,
      version: 1,
    });
    expect(workerCopies.map(({ id }) => id)).toEqual(
      workers.map(({ id }) => id).sort(),
    );
    expect(accountCopies).toHaveLength(8);
    expect(accountCopies).toContainEqual({
      id: acme.id,
      name: "Acme Construction",
      status: "Active",
      ownerEmail: "priyashah@recipher.co.uk",
      memberEmails: members.map(({ email }) => email),
      archived: false,
      version: 1,
    });

    await runSeed(owner, localSeed);
  });

  it("never roll back a record that Events have moved on", async () => {
    const worker = {
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      name: "Sanne de Visser",
      status: "On leave",
      archived: true,
      startDate: "2021-03-16",
      payGroupId: null,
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

    await runSeed(owner, localSeed);

    const { workerCopies, accountCopies } = await everything();
    expect(workerCopies).toContainEqual(expect.objectContaining(worker));
    expect(accountCopies).toContainEqual(expect.objectContaining(account));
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

    await runSeed(owner, localSeed);

    expect(await everything()).toEqual(before);
  });

  it("fill a seeded row from before the Copies kept more than a status", async () => {
    const before = await everything();
    const luka = "01KEDEEB00QN9NMTWKHRHS5RQ9";
    await owner
      .updateTable("workerCopies")
      .set({ name: null, email: null, country: null, startDate: null })
      .where("id", "=", luka)
      .execute();
    await owner
      .updateTable("accountCopies")
      .set({ name: null, ownerEmail: null, memberEmails: [] })
      .where("id", "=", acme.id)
      .execute();

    await runSeed(owner, localSeed);

    expect(await everything()).toEqual(before);
  });
});

describe("Home's local fixtures, as of 1 March 2027", () => {
  const today = "2027-03-01";
  const from = async <T>(read: () => Promise<T>) => {
    await runSeed(owner, localSeedOn(today));
    return read();
  };

  it("have Workers starting and leaving within 30 days, one of each without an Account", async () => {
    const { workerCopies } = await from(everything);
    const within = (date: string | null) =>
      date !== null && date >= today && date <= "2027-03-31";
    const starters = workerCopies.filter((each) => within(each.startDate));
    // Without the one Worker itself seeds, leaving on 31 March 2027.
    const leavers = workerCopies.filter(
      (each) => within(each.leavingDate) && each.leavingDate !== "2027-03-31",
    );

    expect(starters.map(({ startDate }) => startDate).sort()).toEqual([
      "2027-03-01",
      "2027-03-06",
      "2027-03-13",
      "2027-03-21",
    ]);
    expect(leavers.map(({ leavingDate }) => leavingDate).sort()).toEqual([
      "2027-03-04",
      "2027-03-10",
      "2027-03-26",
    ]);
    expect(starters.some(({ accountId }) => accountId === null)).toBe(true);
    expect(leavers.some(({ accountId }) => accountId === null)).toBe(true);
  });

  it("have Pay runs of every Pay run status and Cycle kind, some Overdue", async () => {
    const { payRunCopies } = await from(everything);

    expect(new Set(payRunCopies.map(({ status }) => status))).toEqual(
      new Set([
        "not-started",
        "in-progress",
        "blocked",
        "completed",
        "cancelled",
      ]),
    );
    expect(new Set(payRunCopies.map(({ cycleKind }) => cycleKind))).toEqual(
      new Set(["regular", "supplementary", "off-cycle"]),
    );
    const overdue = payRunCopies.filter(
      ({ status, milestones }) =>
        !["completed", "cancelled"].includes(status) &&
        milestones.some(
          ({ state, plannedDate }) =>
            !["completed", "skipped"].includes(state) && plannedDate < today,
        ),
    );
    expect(overdue.map(({ status }) => status).sort()).toEqual([
      "blocked",
      "in-progress",
      "not-started",
    ]);
  });

  it("are Pay runs as Track announces them", async () => {
    const { payRunCopies } = await from(everything);

    for (const run of payRunCopies) {
      expect(payRunRecord.parse(run)).toEqual(run);
    }
  });

  it("have a Worker of an Account paid by an Internal Legal Entity, their Employer of record", async () => {
    const { workerCopies, payGroupCopies, legalEntityCopies } =
      await from(everything);
    const internal = legalEntityCopies
      .filter(({ accountId }) => accountId === null)
      .map(({ id }) => id);
    const groups = payGroupCopies
      .filter(({ legalEntityId }) => internal.includes(legalEntityId))
      .map(({ id }) => id);

    expect(
      workerCopies
        .filter(({ payGroupId }) => groups.includes(payGroupId ?? ""))
        .map(({ name }) => name),
    ).toContain("Emily Carter");
  });

  it("have an Archived record of each kind, and a Pay run still active on Archived parents", async () => {
    const {
      workerCopies,
      accountCopies,
      legalEntityCopies,
      payGroupCopies,
      payRunCopies,
    } = await from(everything);
    const archived = <T extends { archived: boolean }>(rows: T[]) =>
      rows.filter((row) => row.archived);

    expect(archived(legalEntityCopies)).toHaveLength(1);
    expect(
      archived(workerCopies).some(({ name }) => name === "Gwen Howells"),
    ).toBe(true);
    expect(
      archived(accountCopies).some(({ name }) => name === "Ivy Court Lettings"),
    ).toBe(true);
    const [group] = archived(payGroupCopies);
    expect(
      payRunCopies.find(({ payGroupId }) => payGroupId === group.id),
    ).toMatchObject({ status: "in-progress" });
  });

  it("move their dates with the day they're seeded", async () => {
    await from(everything);
    const before = await everything();

    await runSeed(owner, localSeedOn("2027-03-02"));

    const after = await everything();
    expect(after.payRunCopies.map(({ id }) => id)).toEqual(
      before.payRunCopies.map(({ id }) => id),
    );
    expect(after.payRunCopies[0].payDate > before.payRunCopies[0].payDate).toBe(
      true,
    );
  });
});
