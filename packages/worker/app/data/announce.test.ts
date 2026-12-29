import type { WorkerAnnouncedEvent } from "@poc/events";
import { memoryPublisher, PublishError } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import { payGroups } from "../../db/seeded-entities.ts";
import type { DB } from "../../db/types.ts";
import { announceWorkers } from "./announce.server.ts";
import { createWorkerData } from "./workers.server.ts";

// Its own database, so the Workers and versions here are the only ones.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const system = { id: "system", name: "System", email: "" };

const sanne = seeded.find(({ name }) => name === "Sanne Visser")!;
const luka = seeded.find(({ name }) => name === "Luka Kovačević")!;
const monthly = payGroups[0]!;

describe("npm run announce", () => {
  it("puts one Worker announced per Worker on the Bus, Archived ones included, whole and at its current version", async () => {
    const data = createWorkerData(db, alice, memoryPublisher(), fakeWriter());
    await data.archiveWorker(luka.id);
    const bus = memoryPublisher<WorkerAnnouncedEvent>();

    const announced = await announceWorkers(db, bus);

    expect(announced).toBe(seeded.length);
    expect(bus.published).toHaveLength(seeded.length);
    expect(
      new Set(bus.published.map(({ detail }) => detail.worker.id)),
    ).toEqual(new Set(seeded.map(({ id }) => id)));
    expect(
      bus.published.every(
        ({ source, detailType }) =>
          source === "poc.worker" && detailType === "Worker announced",
      ),
    ).toBe(true);
    expect(
      bus.published.find(({ detail }) => detail.worker.id === sanne.id)!.detail,
    ).toEqual({
      id: expect.stringMatching(/^[0-9A-Z]{26}$/),
      by: system,
      worker: {
        ...sanne,
        payGroupId: null,
        archived: false,
        version: 1,
        updatedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
        updatedBy: expect.objectContaining({ id: expect.any(String) }),
      },
    });
    expect(
      bus.published.find(({ detail }) => detail.worker.id === luka.id)!.detail
        .worker,
    ).toMatchObject({ archived: true, version: 2, updatedBy: alice });
  });

  it("carries each Worker's Pay group, so a refilled Copy lists them in it", async () => {
    await db
      .updateTable("workers")
      .set({ payGroupId: monthly.id })
      .where("id", "=", sanne.id)
      .execute();
    const bus = memoryPublisher<WorkerAnnouncedEvent>();

    await announceWorkers(db, bus);

    expect(
      bus.published.find(({ detail }) => detail.worker.id === sanne.id)!.detail
        .worker,
    ).toMatchObject({ payGroupId: monthly.id });
  });

  it("announces them again, each with a new Event id, when run again", async () => {
    const first = memoryPublisher<WorkerAnnouncedEvent>();
    const second = memoryPublisher<WorkerAnnouncedEvent>();

    await announceWorkers(db, first);
    await announceWorkers(db, second);

    expect(second.published.map(({ detail }) => detail.worker)).toEqual(
      first.published.map(({ detail }) => detail.worker),
    );
    const ids = [...first.published, ...second.published].map(
      ({ detail }) => detail.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("writes nothing: no version, Change or outbox row", async () => {
    const before = await db.selectFrom("workers").selectAll().execute();

    await announceWorkers(db, memoryPublisher<WorkerAnnouncedEvent>());

    expect(await db.selectFrom("workers").selectAll().execute()).toEqual(
      before,
    );
    expect(await db.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("goes on past a refused batch, then throws naming how many weren't announced", async () => {
    const bus = memoryPublisher<WorkerAnnouncedEvent>({
      refuses: ({ detail }) => detail.worker.id === sanne.id,
    });

    await expect(announceWorkers(db, bus)).rejects.toThrow(PublishError);

    expect(bus.published).toHaveLength(seeded.length - 1);
  });

  it("puts at most 10 on the Bus at a time, as PutEvents takes", async () => {
    const bus = memoryPublisher<WorkerAnnouncedEvent>();

    await announceWorkers(db, bus);

    // The 72 seeded Workers.
    expect(bus.batches.map((batch) => batch.length)).toEqual([
      10, 10, 10, 10, 10, 10, 10, 2,
    ]);
  });
});
