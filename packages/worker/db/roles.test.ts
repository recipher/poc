// @vitest-environment node
import { grantAppRole, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });
const app = await testDb<DB>();

const newWorker = {
  id: "01KH00000000000000000000AA",
  name: "Mia Novak",
  role: "Painter",
  status: "Active" as const,
  location: "York",
  country: "GB" as const,
  email: "mia.novak@example.com",
  startDate: "2026-02-02",
  createdBy: SYSTEM,
  updatedBy: SYSTEM,
};

describe("worker_app", () => {
  it("can read workers, after the role step runs again", async () => {
    await grantAppRole(owner, "worker", "worker_app");

    const sanne = await app
      .selectFrom("workers")
      .select("name")
      .where("email", "=", "sannevisser@recipher.co.uk")
      .executeTakeFirst();
    expect(sanne).toEqual({ name: "Sanne Visser" });
  });

  it("can insert and update workers, but not delete them or create tables", async () => {
    await app.insertInto("workers").values(newWorker).execute();
    await app
      .updateTable("workers")
      .set({ name: "Mia Novak-Hart" })
      .where("id", "=", newWorker.id)
      .execute();
    expect(
      await app
        .selectFrom("workers")
        .select("name")
        .where("id", "=", newWorker.id)
        .executeTakeFirst(),
    ).toEqual({ name: "Mia Novak-Hart" });

    await expect(app.deleteFrom("workers").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      app.schema.createTable("others").addColumn("id", "text").execute(),
    ).rejects.toThrow(/permission denied/);
  });

  it("can insert and update the Copy of Accounts, but not delete from it", async () => {
    const id = "01KH00000000000000000000CA";
    await app
      .insertInto("accountCopies")
      .values({ id, name: "Acme", country: "GB", archived: false, version: 1 })
      .execute();
    await app
      .updateTable("accountCopies")
      .set({ name: "Acme Construction", version: 2 })
      .where("id", "=", id)
      .execute();
    expect(
      await app
        .selectFrom("accountCopies")
        .select(["name", "version"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ name: "Acme Construction", version: 2 });

    await expect(app.deleteFrom("accountCopies").execute()).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can add to the outbox and delete from it, once published", async () => {
    await grantAppRole(owner, "worker", "worker_app");
    const id = "01KH00000000000000000000EW";

    await app
      .insertInto("outbox")
      .values({
        id,
        source: "poc.worker",
        detailType: "Worker added",
        detail: JSON.stringify({ id }),
      })
      .execute();
    await app.deleteFrom("outbox").where("id", "=", id).execute();

    expect(await app.selectFrom("outbox").select("id").execute()).toEqual([]);
  });

  it("can add to the History and read it, but never update or delete it, after the role step runs again", async () => {
    await grantAppRole(owner, "worker", "worker_app");
    const id = "01KH00000000000000000000HW";

    await app
      .insertInto("history")
      .values({
        id,
        recordKind: "worker",
        recordId: newWorker.id,
        version: 9,
        kind: "edited",
        author: JSON.stringify(SYSTEM),
        before: JSON.stringify({ name: "Mia Novak" }),
        after: JSON.stringify({ name: "Mia Novak-Hart" }),
      })
      .execute();
    expect(
      await app
        .selectFrom("history")
        .select(["kind", "after"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ kind: "edited", after: { name: "Mia Novak-Hart" } });

    await expect(
      app.updateTable("history").set({ kind: "added" }).execute(),
    ).rejects.toThrow(/permission denied/);
    await expect(app.deleteFrom("history").execute()).rejects.toThrow(
      /permission denied/,
    );
  });

  it("can add Notes and read them, but never change or remove one, after the role step runs again", async () => {
    await grantAppRole(owner, "worker", "worker_app");
    const id = "01KH00000000000000000000NW";
    const sanne = await app
      .selectFrom("workers")
      .select("id")
      .where("email", "=", "sannevisser@recipher.co.uk")
      .executeTakeFirstOrThrow();

    await app
      .insertInto("notes")
      .values({ id, workerId: sanne.id, text: "Hello.", author: SYSTEM })
      .execute();
    expect(
      await app
        .selectFrom("notes")
        .select(["text", "author"])
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({ text: "Hello.", author: SYSTEM });

    // Not even the owner, whose role may do anything else.
    for (const db of [app, owner]) {
      await expect(
        db.updateTable("notes").set({ text: "Changed." }).execute(),
      ).rejects.toThrow(/never be changed or removed/);
    }
    await expect(app.deleteFrom("notes").execute()).rejects.toThrow(
      /permission denied/,
    );
    await expect(owner.deleteFrom("notes").execute()).rejects.toThrow(
      /never be changed or removed/,
    );
  });
});
