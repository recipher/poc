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
    // Workers had no Region when this migration was written.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, region, ...fields } = sanne;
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
    expect(queued.map((row) => row.recordId)).toEqual(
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
