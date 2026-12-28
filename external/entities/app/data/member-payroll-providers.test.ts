// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { type CheckClient, fgaAsker, FgaUnavailable } from "@poc/fga";
import { drainTupleOutbox } from "@poc/fga/server";
import { fakeTupleStore } from "@poc/fga/testing";
import { beforeEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { entitiesTuples } from "./entities-tuples.server.ts";
import { createEntitiesData } from "./legal-entities.server.ts";

// Which Payroll providers' Legal Entities a member's lists show: FGA's
// answer, cached (ADR 0035), over the tuples Entities' own drains write.

const db = await testDb<DB>();
const store = fakeTupleStore();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@ours.test" };
const data = createEntitiesData(db, alice, memoryPublisher<EntitiesEvent>(), {
  writer: store,
  ownDomains: ["ours.test"],
  today: () => "2026-12-28",
});
const perry = "perry@northgate.test";
const northgate = "01KJ4M8Z2B3W5Q6R7T8V9PP003";

let listings = 0;
let answering = true;
/** An FGA that gives a member `can_view_legal_entities`, by `store`. */
const client: CheckClient = {
  async check({ user, object }) {
    if (!answering) throw new Error("down");
    return {
      allowed: store.tuples.some(
        (tuple) =>
          tuple.user === user &&
          tuple.object === object &&
          tuple.relation === "member",
      ),
    };
  },
  batchCheck: () => Promise.reject(new Error("unasked")),
  async listObjects({ user, type }) {
    listings++;
    return {
      objects: store.tuples
        .filter(
          (tuple) =>
            tuple.user === user &&
            tuple.relation === "member" &&
            tuple.object.startsWith(`${type}:`),
        )
        .map(({ object }) => object),
    };
  },
};
/** What perry's lists go by, asked in a request of its own. */
const perrys = () =>
  data.memberPayrollProviders(
    fgaAsker({ client, email: perry, log: () => {} }),
  );

beforeEach(async () => {
  answering = true;
  await drainTupleOutbox(db, store, entitiesTuples);
  listings = 0;
});

describe("memberPayrollProviders", () => {
  it("is cached, and changes as soon as they're added, their provider is Archived or restored, or they're removed", async () => {
    await data.addPayrollProviderDomain(northgate, "northgate.test");
    expect(await perrys()).toEqual([]);

    await data.addPayrollProviderMember(northgate, perry);
    expect(await perrys()).toEqual([northgate]);
    listings = 0;
    expect(await perrys()).toEqual([northgate]);
    expect(listings).toBe(0);

    await data.archivePayrollProvider(northgate);
    expect(await perrys()).toEqual([]);
    await data.restorePayrollProvider(northgate);
    expect(await perrys()).toEqual([northgate]);

    await data.removePayrollProviderMember(northgate, perry);
    expect(await perrys()).toEqual([]);
  });

  it("goes by FGA now, not the cache, once their access has gone", async () => {
    await data.addPayrollProviderMember(northgate, perry);
    expect(await perrys()).toEqual([northgate]);

    // Taken away with the cached list left as it was.
    store.tuples = [];

    expect(await perrys()).toEqual([]);
    expect(listings).toBe(1);
  });

  it("is never a cached answer while FGA doesn't answer", async () => {
    store.tuples = [
      {
        user: `user:${perry}`,
        relation: "member",
        object: `payroll_provider:${northgate}`,
      },
    ];
    expect(await perrys()).toEqual([northgate]);
    answering = false;

    await expect(perrys()).rejects.toBeInstanceOf(FgaUnavailable);
  });
});
