import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { afterEach, describe, expect, it } from "vitest";

import type { FixtureDatabase } from "../../test/fixture.ts";
import type { AccountEvent } from "../index.ts";
import {
  addToOutbox,
  drainOutbox,
  memoryPublisher,
  writeAndAnnounce,
} from "./index.ts";

const db = await testDb<FixtureDatabase>();

const by = { id: "auth0|alice", name: "Alice Admin", email: "alice@x.test" };

function accountEvent(): AccountEvent {
  return {
    source: "poc.account",
    detailType: "Account added",
    detail: {
      id: newId(),
      by,
      account: {
        id: "01KH00000000000000000000A1",
        name: "Acme Construction",
        owner: "Priya Shah",
        country: "GB",
        plan: "Team",
        status: "Active",
        customerSince: "2021-03-14",
        seats: 3,
        archived: false,
        version: 1,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    },
  };
}

const thing = (id: string) =>
  db
    .selectFrom("thingCopies")
    .select("name")
    .where("id", "=", id)
    .executeTakeFirst();

afterEach(async () => {
  await drainOutbox(db, memoryPublisher());
});

describe("a write that announces", () => {
  it("commits the write, publishes its Event and gives back its result", async () => {
    const event = accountEvent();
    const publisher = memoryPublisher();

    const result = await writeAndAnnounce(db, publisher, async (trx) => {
      await trx
        .insertInto("thingCopies")
        .values({ id: "W1", name: "Crane", archived: false, version: 1 })
        .execute();
      return { result: "added", announce: event };
    });

    expect(result).toBe("added");
    expect(await thing("W1")).toEqual({ name: "Crane" });
    expect(publisher.published).toEqual([event]);
  });

  it("announces nothing, and doesn't drain, for a write that changes nothing", async () => {
    const waiting = accountEvent();
    await db.transaction().execute((trx) => addToOutbox(trx, waiting));
    const publisher = memoryPublisher();

    const result = await writeAndAnnounce(db, publisher, async () => ({
      result: "unchanged",
    }));

    expect(result).toBe("unchanged");
    expect(publisher.published).toEqual([]);
  });

  it("announces nothing for a write that fails", async () => {
    const publisher = memoryPublisher();

    await expect(
      writeAndAnnounce(db, publisher, async (trx) => {
        await trx
          .insertInto("thingCopies")
          .values({ id: "W2", name: "Crane", archived: false, version: 1 })
          .execute();
        throw new Error("the write failed");
      }),
    ).rejects.toThrow("the write failed");

    expect(await thing("W2")).toBeUndefined();
    await drainOutbox(db, publisher);
    expect(publisher.published).toEqual([]);
  });
});
