import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData } from "./workers.server.ts";

// Writes get their own database, so they don't disturb the reads' tests.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const user = { ...alice, roles: ["administrator"] };
const data = createWorkerData(db, user);

const mia: WorkerInput = {
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  country: "GB",
  email: "mia.novak@example.com",
  startDate: "2026-02-02",
};

const sanne = seeded.find((worker) => worker.name === "Sanne Visser")!;
const { id: sanneId, ...sanneInput } = sanne;
const luka = seeded.find((worker) => worker.name === "Luka Kovačević")!;

/** Who created and last changed a Worker, and when: no page shows them. */
const audit = (id: string) =>
  owner
    .selectFrom("workers")
    .select(["createdBy", "updatedBy", "updatedAt"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

describe("adding a Worker", () => {
  it("adds it with a new ULID, by the User, and finds it in the list", async () => {
    const added = await data.addWorker(mia);

    expect(added).toEqual({
      ok: true,
      value: { id: expect.stringMatching(/^[0-9A-Z]{26}$/), ...mia },
    });
    const { id } = (added as { value: { id: string } }).value;
    expect(await data.findWorker(id)).toEqual({ id, ...mia });
    expect(await data.searchWorkers("mia novak")).toEqual([{ id, ...mia }]);
    expect(await audit(id)).toMatchObject({
      createdBy: alice,
      updatedBy: alice,
    });
  });

  it("refuses an email another Worker has, ignoring case", async () => {
    const twin = {
      ...mia,
      name: "Sanne Again",
      email: "Sanne.Visser@EXAMPLE.com",
    };

    expect(await data.addWorker(twin)).toEqual({
      ok: false,
      failure: "emailTaken",
    });
    expect(await data.searchWorkers("sanne again")).toEqual([]);
  });
});

describe("editing a Worker", () => {
  it("replaces every field, recording the User as its Author", async () => {
    const before = await audit(sanneId);
    const changed = { ...mia, email: "sanne@example.com" };

    expect(await data.editWorker(sanneId, changed)).toEqual({
      ok: true,
      value: { id: sanneId, ...changed },
    });
    expect(await data.findWorker(sanneId)).toEqual({
      id: sanneId,
      ...changed,
    });
    const after = await audit(sanneId);
    expect(after).toMatchObject({ createdBy: SYSTEM, updatedBy: alice });
    expect(after.updatedAt.getTime()).toBeGreaterThan(
      before.updatedAt.getTime(),
    );
  });

  it("lets a Worker keep its own email in another case", async () => {
    const { id, ...input } = luka;
    const email = luka.email.toUpperCase();

    expect(await data.editWorker(id, { ...input, email })).toEqual({
      ok: true,
      value: { ...luka, email },
    });
  });

  it("refuses an email another Worker has, ignoring case", async () => {
    const lotte = seeded.find((worker) => worker.name === "Lotte Peeters")!;
    const { id, ...input } = lotte;
    const before = await audit(id);

    expect(
      await data.editWorker(id, {
        ...input,
        name: "Lotte P",
        email: "LUKA.kovacevic@example.com",
      }),
    ).toEqual({ ok: false, failure: "emailTaken" });
    expect(await data.findWorker(id)).toEqual(lotte);
    expect(await audit(id)).toEqual(before);
  });

  it("writes nothing for an edit that changes nothing", async () => {
    const marta = seeded[5]!;
    const { id, ...unchanged } = marta;
    const before = await audit(id);

    expect(await data.editWorker(id, unchanged)).toEqual({
      ok: true,
      value: marta,
    });
    expect(await audit(id)).toEqual(before);
    expect(before.updatedBy).toEqual(SYSTEM);
  });

  it("finds nothing to edit for an unknown id", async () => {
    expect(
      await data.editWorker("01KH00000000000000000000AA", sanneInput),
    ).toEqual({ ok: false, failure: "notFound" });
    expect(await data.editWorker("nope", sanneInput)).toEqual({
      ok: false,
      failure: "notFound",
    });
  });
});
