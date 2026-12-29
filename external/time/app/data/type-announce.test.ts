// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { createPoliciesData } from "./policies.server.ts";
import { noCarryOver } from "../lib/policies.ts";
import { setUpDay } from "../test/set-up-day.ts";

// Every write to a Type announces it through Time's outbox (ADR 0044), and
// no write to a Policy does. The cases read the outbox, so announcing gets
// its own database.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const ulid = expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/);
const iso = expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/);

let publisher = memoryPublisher<TimeEvent>();
let data = createPoliciesData(db, alice, publisher);

beforeEach(() => {
  publisher = memoryPublisher<TimeEvent>();
  data = createPoliciesData(db, alice, publisher);
});

/** What's left in the outbox, oldest first. */
async function outbox() {
  return db
    .selectFrom("outbox")
    .select(["source", "detailType", "detail"])
    .orderBy("id")
    .execute();
}

/** Adds a Type, failing the case if it's refused. */
async function added(name: string, family: "leave" | "absence" = "leave") {
  const result = await data.addType({ name, family });
  if (!result.ok) throw new Error(`${name} was refused`);
  return result.value;
}

describe("announcing Types", () => {
  it("announces an added Type, whole, at version 1, and empties the outbox", async () => {
    const type = await added("Annual leave");

    expect(publisher.published).toEqual([
      {
        source: "poc.time",
        detailType: "Type added",
        detail: {
          id: ulid,
          by: alice,
          type: {
            id: type.id,
            name: "Annual leave",
            family: "leave",
            archived: false,
            version: 1,
            updatedAt: iso,
            updatedBy: alice,
          },
        },
      },
    ]);
    expect(await outbox()).toEqual([]);
  });

  it("announces a rename, whole, with its name's before", async () => {
    const type = await added("Sick", "absence");

    await data.renameType(type.id, "Sickness");

    expect(publisher.published.at(-1)).toEqual({
      source: "poc.time",
      detailType: "Type changed",
      detail: {
        id: ulid,
        by: alice,
        type: {
          id: type.id,
          name: "Sickness",
          family: "absence",
          archived: false,
          version: 2,
          updatedAt: iso,
          updatedBy: alice,
        },
        before: { name: "Sick" },
      },
    });
  });

  it("announces Archiving and restoring, each with what it was", async () => {
    const type = await added("Study leave");

    await data.setTypeArchived(type.id, true, setUpDay);
    await data.setTypeArchived(type.id, false, setUpDay);

    expect(
      publisher.published.map(({ detailType, detail }) => ({
        detailType,
        archived: "type" in detail && detail.type.archived,
        version: "type" in detail && detail.type.version,
        before: "before" in detail ? detail.before : undefined,
      })),
    ).toEqual([
      {
        detailType: "Type added",
        archived: false,
        version: 1,
        before: undefined,
      },
      {
        detailType: "Type archived",
        archived: true,
        version: 2,
        before: { archived: false },
      },
      {
        detailType: "Type restored",
        archived: false,
        version: 3,
        before: { archived: true },
      },
    ]);
  });

  it("announces nothing for a write that changes nothing", async () => {
    const type = await added("Parental leave");
    const announced = publisher.batches.length;

    await data.renameType(type.id, "Parental leave");
    await data.setTypeArchived(type.id, false, setUpDay);

    expect(publisher.batches).toHaveLength(announced);
    expect(await outbox()).toEqual([]);
  });

  it("announces nothing for a write it refuses", async () => {
    await added("Jury service", "absence");
    const announced = publisher.batches.length;

    await data.addType({ name: "jury service", family: "absence" });
    await data.renameType("01KZ00000000000000000000ZZ", "Anything");

    expect(publisher.batches).toHaveLength(announced);
    expect(await outbox()).toEqual([]);
  });

  it("keeps an Event the Bus refuses in the outbox, and the write stands, for the next drain", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = createPoliciesData(
      db,
      alice,
      memoryPublisher<TimeEvent>({ throws: new Error("The Bus is down") }),
    );

    const result = await refused.addType({ name: "TOIL", family: "leave" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await outbox()).toEqual([
      {
        source: "poc.time",
        detailType: "Type added",
        detail: expect.objectContaining({
          type: expect.objectContaining({ id: result.value.id, name: "TOIL" }),
        }),
      },
    ]);

    // The next write's drain publishes it.
    await data.setTypeArchived(result.value.id, true, setUpDay);
    expect(publisher.published.map(({ detailType }) => detailType)).toEqual([
      "Type added",
      "Type archived",
    ]);
    expect(await outbox()).toEqual([]);
    expect(error).toHaveBeenCalledWith(
      "Couldn't publish the outbox after a write; the sweep will.",
      new Error("The Bus is down"),
    );
  });
});

describe("Policies", () => {
  it("are never announced: setting, clearing and the Leave year write no Event", async () => {
    const type = await added("Volunteering");
    const policy = await data.defaultPolicy();
    const announced = publisher.batches.length;

    await data.setPolicyType(
      policy.id,
      type.id,
      {
        approval: true,
        backdating: "none",
        counting: { per: "leaveYear", allowance: 2, carryOver: noCarryOver },
      },
      setUpDay,
    );
    await data.clearPolicyType(policy.id, type.id, setUpDay);
    await data.setLeaveYear(policy.id, { day: 6, month: 4 });

    expect(publisher.batches).toHaveLength(announced);
    expect(await outbox()).toEqual([]);
  });
});
