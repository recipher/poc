// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import { makeCarryOvers } from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { hiddenBetween } from "../app/lib/hidden-types.ts";
import { workerYearOf } from "../app/lib/worker-year.server.ts";
import { contextOf } from "../app/test/render.tsx";
import { setUpDay } from "../app/test/set-up-day.ts";
import { seedRegionLeave } from "./seed-region-leave.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { localSeedOn } from "./seed.ts";
import type { DB } from "./types.ts";

// Region Policies (ADR 0121), seeded on an empty database after every demo
// part, on the e2e run's fixed today: each state the README lists, as the
// Worker's My time off says it. Then what it does on a stage an
// Administrator has worked on.

const today = "2026-06-15";
const fairway = seededAccount("Fairway Lettings");
const granite = seededAccount("Granite & Co");
const maria = {
  id: "auth0|maria",
  name: "Maria Costa",
  email: "maria@example.com",
};
const { owner, warned } = await seededOn(
  today,
  (db) => Promise.resolve(localSeedOn(today)(db)),
  seedRegionLeave,
);
const as = (db: Kysely<DB>) => createPoliciesData(db, maria, memoryPublisher());
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());
const timeOff = createTimeOffData(owner, SYSTEM, memoryPublisher());

/** What the Worker named `name`'s Sickness card in 2026 gives, or none. */
async function sicknessOf(name: string) {
  const { id } = seededWorkers.find((worker) => worker.name === name)!;
  const { view } = await workerYearOf(
    contextOf(createTimeData(owner), { policies, timeOff, today }),
    new Request("http://time.test/my-time-off/2026"),
    { workerId: id, year: "2026", path: "/my-time-off" },
  );
  const card = view.balances.find(({ type }) => type.name === "Sickness");
  return card && { unit: card.unit, left: card.left };
}

/** Runs `check` on the database without this part's Policies, then undoes it. */
async function withoutThem(check: (db: Kysely<DB>) => Promise<void>) {
  const trx = await owner.startTransaction().execute();
  try {
    const ids = trx
      .selectFrom("policies")
      .select("id")
      .where("country", "=", "US")
      .where((eb) =>
        eb.or([
          eb("region", "is not", null),
          eb("accountId", "in", [fairway, granite]),
        ]),
      );
    for (const table of ["policyTypeCountingSince", "policyTypes"] as const) {
      await trx.deleteFrom(table).where("policyId", "in", ids).execute();
    }
    await trx
      .deleteFrom("policies")
      .where(
        "id",
        "in",
        (await ids.execute()).map(({ id }) => id),
      )
      .execute();
    await check(trx);
  } finally {
    await trx.rollback().execute();
  }
}

describe("Time's seeded Region Policies", () => {
  it("adopts California's template, as System, with nothing left out", async () => {
    expect(
      await policies.policyAt({
        country: "US",
        region: "US-CA",
        accountId: null,
      }),
    ).toMatchObject({
      template: { code: "US-CA" },
    });
    expect(warned()).toEqual([]);
  });

  it("gives a Worker in California its 40 hours' Sickness: Elena Vargas", async () => {
    expect(await sicknessOf("Elena Vargas")).toEqual({
      unit: "hours",
      left: 2400,
    });
  });

  it("gives one whose Account hides it the Account's 3 days: Tyler Brooks", async () => {
    expect(await sicknessOf("Tyler Brooks")).toEqual({ unit: "days", left: 3 });
  });

  it("gives one whose Account has a Policy for California that Policy's 56 hours: Naomi Clarke", async () => {
    expect(await sicknessOf("Naomi Clarke")).toEqual({
      unit: "hours",
      left: 3360,
    });
  });

  it("gives one with no Region the Country's rules, and lists them alone: Wyatt Collins", async () => {
    expect(await sicknessOf("Wyatt Collins")).toBeUndefined();
    const { workers } = await policies.workersWithoutRegion();
    expect(workers.map(({ name }) => name)).toEqual(["Wyatt Collins"]);
  });

  it("has only Fairway Lettings hide what California says, of Sickness", async () => {
    const listed = await policies.listPolicies();
    const california = listed.find(
      ({ region, accountId }) => region === "US-CA" && accountId === null,
    )!;

    expect(
      hiddenBetween(listed, california).map(({ policy, types }) => ({
        account: policy.accountName,
        types: types.map(({ name }) => name),
      })),
    ).toEqual([{ account: "Fairway Lettings", types: ["Sickness"] }]);
  });

  it("leaves nothing to send, and the job nothing to make", async () => {
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
    expect(await makeCarryOvers(owner, "2026-06-14")).toBe(0);
  });

  it("changes nothing when run again, or once an Administrator has removed California's", async () => {
    const stored = async () => ({
      policies: await owner.selectFrom("policies").selectAll().execute(),
      types: await owner.selectFrom("policyTypes").selectAll().execute(),
      history: await owner.selectFrom("history").select("id").execute(),
    });
    const once = await stored();
    await seedRegionLeave(owner, today);
    expect(await stored()).toEqual(once);

    const hers = as(owner);
    const { id, entries } = (await hers.policyAt({
      country: "US",
      region: "US-CA",
      accountId: null,
    }))!;
    for (const typeId of Object.keys(entries)) {
      expect(await hers.clearPolicyType(id, typeId, setUpDay)).toMatchObject({
        ok: true,
      });
    }
    expect(await hers.removePolicy(id)).toMatchObject({ ok: true });
    const removed = await stored();
    await seedRegionLeave(owner, today);
    expect(await stored()).toEqual(removed);
  });
});

describe("on a stage an Administrator has worked on", () => {
  it("leaves an Account's Policy she added as it is, with a warning, and writes the rest", async () => {
    await withoutThem(async (db) => {
      const hers = as(db);
      expect(
        await hers.addPolicy({
          country: "US",
          region: null,
          accountId: granite,
        }),
      ).toMatchObject({ ok: true });
      const warn = vi
        .spyOn(console, "warn")
        .mockClear()
        .mockImplementation(() => {});

      await seedRegionLeave(db, today);

      expect(
        await hers.policyAt({
          country: "US",
          region: null,
          accountId: granite,
        }),
      ).toMatchObject({ entries: {} });
      expect(
        await hers.policyAt({
          country: "US",
          region: "US-CA",
          accountId: granite,
        }),
      ).toBeUndefined();
      expect(
        await hers.policyAt({
          country: "US",
          region: "US-CA",
          accountId: null,
        }),
      ).toBeDefined();
      expect(
        await hers.policyAt({
          country: "US",
          region: null,
          accountId: fairway,
        }),
      ).toBeDefined();
      expect(warn.mock.calls.map(([line]) => String(line))).toEqual([
        "Time's seed left out Sickness beside California’s in the US/granite Policy: a Policy is already there, left as it is",
      ]);
    });
  });

  it("adds nothing in a Country with no Policy, so its template is still adopted later", async () => {
    await withoutThem(async (db) => {
      const usa = db
        .selectFrom("policies")
        .select("id")
        .where("country", "=", "US");
      for (const table of ["policyTypeCountingSince", "policyTypes"] as const) {
        await db.deleteFrom(table).where("policyId", "in", usa).execute();
      }
      await db.deleteFrom("policies").where("country", "=", "US").execute();

      await seedRegionLeave(db, today);

      expect(await usa.execute()).toEqual([]);
    });
  });
});
