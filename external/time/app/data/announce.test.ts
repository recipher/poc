// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher, PublishError } from "@poc/events/server";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { announceTime } from "./announce.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Its own database, so the Types and versions here are the only ones.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

const data = createPoliciesData(db, alice, memoryPublisher());

/** Adds a Type, failing the case if it's refused. */
async function added(name: string, family: "leave" | "absence" = "leave") {
  const result = await data.addType({ name, family });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

const annual = await added("Annual leave");
const sickness = await added("Sickness", "absence");
await data.setTypeArchived(sickness.id, true, setUpDay);
for (const name of ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]) {
  await added(`Leave ${name}`);
}
/** Every Type added above. */
const everything = 12;

describe("npm run announce", () => {
  it("puts one Type announced per Type on the Bus, Archived ones included, whole and at its current version, by System", async () => {
    const bus = memoryPublisher<TimeEvent>();

    const count = await announceTime(db, bus);

    expect(count).toBe(everything);
    expect(bus.published).toHaveLength(everything);
    expect(
      bus.published.every(
        ({ source, detailType }) =>
          source === "poc.time" && detailType === "Type announced",
      ),
    ).toBe(true);
    const of = (id: string) =>
      bus.published.find(
        ({ detail }) => "type" in detail && detail.type.id === id,
      )!.detail;
    expect(of(annual.id)).toEqual({
      id: ulid,
      by: SYSTEM,
      type: {
        id: annual.id,
        name: "Annual leave",
        family: "leave",
        archived: false,
        version: 1,
        updatedAt: iso,
        updatedBy: alice,
      },
    });
    expect(of(sickness.id)).toMatchObject({
      type: { family: "absence", archived: true, version: 2 },
    });
  });

  it("announces them again, unchanged but each with a new Event id, when run again", async () => {
    const first = memoryPublisher<TimeEvent>();
    const second = memoryPublisher<TimeEvent>();

    await announceTime(db, first);
    await announceTime(db, second);

    const carried = (bus: typeof first) =>
      bus.published.map(({ detailType, detail }) => ({
        detailType,
        detail: { ...detail, id: "an Event id" },
      }));
    expect(carried(second)).toEqual(carried(first));
    const ids = [...first.published, ...second.published].map(
      ({ detail }) => detail.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("puts at most 10 on the Bus at a time, as PutEvents takes", async () => {
    const bus = memoryPublisher<TimeEvent>();

    await announceTime(db, bus);

    expect(bus.batches.map((batch) => batch.length)).toEqual([10, 2]);
  });

  it("goes on past a refused batch, then throws naming those it couldn't announce", async () => {
    const bus = memoryPublisher<TimeEvent>({
      refuses: ({ detail }) => "type" in detail && detail.type.id === annual.id,
    });

    await expect(announceTime(db, bus)).rejects.toThrow(PublishError);

    expect(bus.published).toHaveLength(everything - 1);
  });

  it("writes nothing: no version, Change or outbox row", async () => {
    const snapshot = async () => ({
      types: await db
        .selectFrom("types")
        .select(["id", "version"])
        .orderBy("id")
        .execute(),
      history: await db
        .selectFrom("history")
        .select((eb) => eb.fn.countAll().as("n"))
        .executeTakeFirst(),
      outbox: await db
        .selectFrom("outbox")
        .select((eb) => eb.fn.countAll().as("n"))
        .executeTakeFirst(),
    });
    const before = await snapshot();

    await announceTime(db, memoryPublisher<TimeEvent>());

    expect(await snapshot()).toEqual(before);
  });
});
