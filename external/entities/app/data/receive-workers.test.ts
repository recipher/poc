// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type {
  WorkerAnnouncedEvent,
  WorkerDetailType,
  WorkerEvent,
  WorkerRecord,
} from "@poc/events";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { receive } from "./receive.server.ts";

// Entities' Copy of Workers (ADR 0064), filled from Worker's Events: only
// what the Workers tab shows, never used to refuse a change.

const db = await testDb<DB>();

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };
const acme = "01KH2DJ200SHCYE5YWRWCEN6CD";
const payGroup = "01KH00000000000000000000P1";

/** A Worker Entities' Copy doesn't hold. */
const ada: WorkerRecord = {
  id: "01KH00000000000000000000W1",
  name: "Ada Lovelace",
  role: "Engineer",
  location: "London",
  status: "Active",
  email: "ada@example.com",
  country: "GB",
  region: null,
  startDate: "2026-01-05",
  accountId: acme,
  payGroupId: payGroup,
  archived: false,
  version: 1,
  updatedAt: "2026-12-05T10:00:00.000Z",
  updatedBy: by,
};

let events = 0;
/** A hand-made Worker Event, as Worker publishes it. */
function event(
  detailType: WorkerDetailType | WorkerAnnouncedEvent["detailType"],
  worker: Partial<WorkerRecord> = {},
): WorkerEvent | WorkerAnnouncedEvent {
  events += 1;
  return {
    source: "poc.worker",
    detailType,
    detail: {
      id: `01KH0000000000000000000E${String(events).padStart(2, "0")}`,
      by,
      worker: { ...ada, ...worker },
    },
  };
}

const copyOf = (id: string) =>
  db
    .selectFrom("workerCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("receiving Worker's Events into Entities' Copy of Workers", () => {
  it("adds a Worker it hasn't seen, keeping only what the Workers tab shows", async () => {
    await receive(db, event("Worker added"));

    expect(await copyOf(ada.id)).toEqual({
      id: ada.id,
      name: "Ada Lovelace",
      accountId: acme,
      payGroupId: payGroup,
      archived: false,
      version: 1,
    });
  });

  it("applies a change of name, Account and Pay group at a higher version", async () => {
    const id = "01KH00000000000000000000W2";
    await receive(db, event("Worker added", { id }));

    await receive(
      db,
      event("Worker changed", {
        id,
        name: "Ada King",
        accountId: null,
        payGroupId: "01KH00000000000000000000P2",
        version: 2,
      }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Ada King",
      accountId: null,
      payGroupId: "01KH00000000000000000000P2",
      archived: false,
      version: 2,
    });
  });

  it("keeps an Archived Worker, marked Archived, and restores it", async () => {
    const id = "01KH00000000000000000000W3";
    await receive(db, event("Worker added", { id }));

    await receive(
      db,
      event("Worker archived", { id, archived: true, version: 2 }),
    );
    expect(await copyOf(id)).toMatchObject({ archived: true, version: 2 });

    await receive(
      db,
      event("Worker restored", { id, archived: false, version: 3 }),
    );
    expect(await copyOf(id)).toMatchObject({ archived: false, version: 3 });
  });

  it("ignores an older version arriving after a newer one", async () => {
    const id = "01KH00000000000000000000W4";
    await receive(
      db,
      event("Worker changed", { id, name: "Ada Two", version: 2 }),
    );

    await receive(db, event("Worker added", { id, version: 1 }));

    expect(await copyOf(id)).toMatchObject({ name: "Ada Two", version: 2 });
  });

  it("reads a missing Pay group as none, as from a publisher before Workers had one", async () => {
    const id = "01KH00000000000000000000W5";
    const before = event("Worker added", { id });
    delete before.detail.worker.payGroupId;

    await receive(db, before);

    expect(await copyOf(id)).toMatchObject({ payGroupId: null });
  });
});

describe("receiving Worker announced, as Worker's npm run announce fills the Copy", () => {
  it("adds a Worker who existed before the Copy, Archived ones included", async () => {
    const id = "01KH00000000000000000000W6";

    await receive(
      db,
      event("Worker announced", { id, archived: true, version: 4 }),
    );

    expect(await copyOf(id)).toEqual({
      id,
      name: "Ada Lovelace",
      accountId: acme,
      payGroupId: payGroup,
      archived: true,
      version: 4,
    });
  });

  it("brings an older Copy up to the announced version", async () => {
    const id = "01KH00000000000000000000W7";
    await receive(db, event("Worker added", { id }));

    await receive(
      db,
      event("Worker announced", {
        id,
        name: "Ada King",
        accountId: null,
        version: 3,
      }),
    );

    expect(await copyOf(id)).toMatchObject({
      name: "Ada King",
      accountId: null,
      version: 3,
    });
  });

  it("ignores one at an older version than the Copy holds, or the same", async () => {
    const id = "01KH00000000000000000000W8";
    await receive(
      db,
      event("Worker changed", { id, name: "Ada King", version: 5 }),
    );

    await receive(
      db,
      event("Worker announced", { id, name: "Ada Byron", version: 4 }),
    );
    await receive(
      db,
      event("Worker announced", { id, name: "Ada Byron", version: 5 }),
    );

    expect(await copyOf(id)).toMatchObject({ name: "Ada King", version: 5 });
  });
});
