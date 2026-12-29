// @vitest-environment node
import { readdir } from "node:fs/promises";
import { migrate, SYSTEM } from "@poc/db";
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { drainTupleOutbox } from "@poc/fga/server";
import { fakeWriter } from "@poc/fga/testing";
import { describe, expect, it } from "vitest";

import { workerTuples } from "../app/data/worker-tuples.server.ts";
import { createWorkerData } from "../app/data/workers.server.ts";
import { migrations } from "./migrations/index.ts";
import { workers as seeded } from "./seed.ts";
import { legalEntities, payGroups } from "./seeded-entities.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

it("lists every migration in the folder in the index, and nothing else", async () => {
  const files = await readdir(new URL("./migrations", import.meta.url));
  const names = files
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .map((file) => file.replace(/\.ts$/, ""));

  expect(Object.keys(migrations).sort()).toEqual(names.sort());
});

const options = {
  app: "worker",
  appPassword: appConnection("worker").password,
  migrations,
};

/** Migrates down until `name` is the latest migration applied. */
async function downTo(name: string): Promise<void> {
  for (;;) {
    const { migration } = await migrate(owner, {
      ...options,
      direction: "down",
    });
    if (migration === name || migration === undefined) return;
  }
}

describe("creating the History", () => {
  it("starts each existing Worker's History with one Change by System, at its version, holding its fields", async () => {
    const sanne = seeded.find((worker) => worker.name === "Sanne Visser")!;
    // Back to before the History, with a Worker moved on since it was
    // seeded.
    await downTo("2026121100_create_worker_outbox");
    await owner
      .updateTable("workers")
      .set({ archived: true, role: "Site manager", version: 4 })
      .where("id", "=", sanne.id)
      .execute();

    await migrate(owner, options);

    const data = createWorkerData(app, SYSTEM, memoryPublisher(), fakeWriter());
    // Workers had no Region, Service date or Leaving date when this migration was written.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, region, serviceDate, leavingDate, ...fields } = sanne;
    expect((await data.listChanges(id)).changes).toEqual([
      {
        id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/),
        kind: "started",
        version: 4,
        by: SYSTEM,
        at: expect.any(Date),
        before: null,
        after: { ...fields, role: "Site manager", archived: true },
      },
    ]);
    for (const worker of seeded) {
      const { changes } = await data.listChanges(worker.id);
      expect(changes).toEqual([
        expect.objectContaining({
          kind: "started",
          by: SYSTEM,
          version: worker.id === id ? 4 : 1,
        }),
      ]);
    }
  });
});

describe("the tuple backfill", () => {
  it("enqueues every existing Worker, Archived ones too, for a drain to write its tuples", async () => {
    const sanne = seeded.find((worker) => worker.name === "Sanne Visser")!;
    // Back to before the tuple outbox, with a Worker Archived since.
    await downTo("2026121300_add_worker_history_reason");
    await owner
      .updateTable("workers")
      .set({ archived: true })
      .where("id", "=", sanne.id)
      .execute();

    await migrate(owner, options);

    const queued = await app
      .selectFrom("tupleOutbox")
      .select("recordId")
      .orderBy("id")
      .execute();
    const everyone = await app
      .selectFrom("workers")
      .select("id")
      .orderBy("id")
      .execute();
    // Once here, and once again to link each to its Country.
    expect([...new Set(queued.map((row) => row.recordId))]).toEqual(
      everyone.map((row) => row.id),
    );

    const writer = fakeWriter();
    await drainTupleOutbox(app, writer, workerTuples);
    for (const worker of seeded) {
      expect(writer.written).toContainEqual({
        user: `user:${worker.email}`,
        relation: "owner",
        object: `worker:${worker.id}`,
      });
      expect(writer.written).toContainEqual({
        user: `user:${worker.email}`,
        relation: "member",
        object: "app:worker",
      });
    }
    expect(writer.deleted).toEqual([]);
    expect(await app.selectFrom("tupleOutbox").select("id").execute()).toEqual(
      [],
    );
  });
});

describe("the backfill of links to Countries and Regions", () => {
  it("enqueues every existing Worker, Unallocated and Archived ones too, for a drain to link", async () => {
    const [archived, unallocated] = seeded;
    await downTo("2026122800_add_worker_service_date");
    await owner
      .updateTable("workers")
      .set({ archived: true })
      .where("id", "=", archived!.id)
      .execute();
    await owner
      .updateTable("workers")
      .set({ accountId: null })
      .where("id", "=", unallocated!.id)
      .execute();
    await owner.deleteFrom("tupleOutbox").execute();

    await migrate(owner, options);

    const writer = fakeWriter();
    await drainTupleOutbox(app, writer, workerTuples);
    const everyone = await app
      .selectFrom("workers")
      .select(["id", "country", "region"])
      .execute();
    const links = everyone.flatMap(({ id, country, region }) =>
      [country, region].filter(Boolean).map((code) => ({
        user: `coverage:${code}`,
        relation: "coverage",
        object: `worker:${id}`,
      })),
    );
    const written = writer.written.filter(
      ({ relation }) => relation === "coverage",
    );
    expect(written).toHaveLength(links.length);
    expect(written).toEqual(expect.arrayContaining(links));
    expect(writer.deleted).toEqual([]);
  });
});

describe("removing seeded Pay group Copies Entities lacks", () => {
  const legalEntityId = (legalName: string) =>
    legalEntities.find((each) => each.legalName === legalName)!.id;
  const acmeLtd = legalEntityId("Acme Construction Ltd");
  const acmeScotland = legalEntityId("Acme Construction (Scotland) Ltd");
  const seededAcmeMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG004";
  const seededScotlandMonthly = "01KJ4M8Z2B3W5Q6R7T8V9PG006";
  /** Back to before it, with every seeded Pay group's Copy, as seeded. */
  const beforeIt = async () => {
    await downTo("2026122500_add_account_copy_member_emails");
    await owner
      .insertInto("payGroupCopies")
      .values(
        payGroups.map((payGroup) => ({
          ...payGroup,
          archived: false,
          version: 1,
        })),
      )
      .onConflict((oc) => oc.doNothing())
      .execute();
  };
  const payGroupIds = async () =>
    (
      await owner
        .selectFrom("payGroupCopies")
        .select("id")
        .orderBy("id")
        .execute()
    ).map(({ id }) => id);

  it("removes a seeded one another Pay group of its Legal Entity is named as, unless a Worker is paid in it", async () => {
    const sanne = seeded.find((worker) => worker.name === "Sanne Visser")!;
    // Entities' own Monthly for each, under ids of its own, as its Pay
    // groups migration gave them, and a Worker paid in a seeded one.
    await beforeIt();
    await owner
      .insertInto("payGroupCopies")
      .values([
        {
          id: "01KZZZZZZZZZZZZZZZZZZZZZA1",
          name: "monthly",
          legalEntityId: acmeLtd,
          archived: false,
          version: 1,
        },
        {
          id: "01KZZZZZZZZZZZZZZZZZZZZZA2",
          name: "Monthly",
          legalEntityId: acmeScotland,
          archived: false,
          version: 1,
        },
      ])
      .execute();
    await owner
      .updateTable("workers")
      .set({ payGroupId: seededScotlandMonthly })
      .where("id", "=", sanne.id)
      .execute();
    const before = await payGroupIds();

    try {
      await migrate(owner, options);

      expect(await payGroupIds()).toEqual(
        before.filter((id) => id !== seededAcmeMonthly),
      );
    } finally {
      await owner
        .deleteFrom("payGroupCopies")
        .where("id", "like", "01KZZZZZZZZZZZZZZZZZZZZZA%")
        .execute();
      await owner
        .updateTable("workers")
        .set({ payGroupId: null })
        .where("id", "=", sanne.id)
        .execute();
    }
  });

  it("leaves every seeded one alone where Entities has it", async () => {
    await beforeIt();
    const before = await payGroupIds();

    await migrate(owner, options);

    expect(before).toHaveLength(15);
    expect(await payGroupIds()).toEqual(before);
  });
});
