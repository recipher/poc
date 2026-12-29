// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Kysely } from "kysely";
import { afterEach, describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import {
  doesNotCount,
  noCarryOver,
  type TypeSettings,
} from "../app/lib/policies.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedParentalLeave } from "./seed-parental-leave.ts";
import type { DB } from "./types.ts";
import { setUpDay } from "../app/test/set-up-day.ts";

// Parental leave's own guard, on a stage seeded before it: it writes once,
// while no Policy counts a Type per Arrival and Time holds no Arrival,
// reusing the Types it finds by name and leaving a Country Policy already
// there as it is, with a warning, and the Workers who depend on it out.
// The test harness seeds the Copies alone, and the go-live date is the
// day the migrations ran, so no closed Leave year gets a Carry-over.

const today = "2026-06-15";
const cobalt = seededAccount("Cobalt Facilities");
const { owner, warn, warned } = await seededOn(
  today,
  seededBefore,
  seedParentalLeave,
);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

const ukAnnual: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 26, carryOver: noCarryOver },
};

let maternity: string;

/** Each Worker with an Arrival, by name. */
const withArrivals = async () =>
  (
    await owner
      .selectFrom("arrivals")
      .innerJoin("workerCopies", "workerCopies.id", "arrivals.workerId")
      .select("workerCopies.name")
      .distinct()
      .orderBy("workerCopies.name")
      .execute()
  ).map(({ name }) => name);

const counts = async () => ({
  types: await owner.selectFrom("types").select("id").execute(),
  policies: await owner.selectFrom("policies").select("version").execute(),
  policyTypes: await owner.selectFrom("policyTypes").selectAll().execute(),
  arrivals: await owner.selectFrom("arrivals").selectAll().execute(),
  timeOff: await owner.selectFrom("timeOff").select("id").execute(),
  history: await owner.selectFrom("history").select("id").execute(),
});

/** A stage seeded before parental leave's seed was written. */
async function seededBefore(db: Kysely<DB>) {
  const policies = createPoliciesData(db, SYSTEM, memoryPublisher());
  // As an Administrator might have left a stage: the Types of Time's
  // first seed, Maternity leave added in another case, and a Policy of
  // their own for the United Kingdom.
  const type = async (name: string, family: "leave" | "absence") => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(added.failure);
    return added.value.id;
  };
  const annual = await type("Annual leave", "leave");
  await type("Sickness", "absence");
  await type("Parental leave", "leave");
  maternity = await type("maternity leave", "leave");
  const { id: defaultPolicy } = await policies.defaultPolicy();
  await policies.setPolicyType(defaultPolicy, annual, ukAnnual, setUpDay);
  const gb = await policies.addPolicy({
    country: "GB",
    region: null,
    accountId: null,
  });
  if (!gb.ok) throw new Error(gb.failure);
  await policies.setPolicyType(gb.value.id, annual, ukAnnual, setUpDay);
  // One for a Region counts a Type per Arrival, which the guard passes over.
  const region = await policies.addPolicy({
    country: "ZW",
    region: null,
    accountId: null,
  });
  if (!region.ok) throw new Error(region.failure);
  const { id } = region.value;
  const set = await policies.setPolicyType(
    id,
    maternity,
    {
      ...ukAnnual,
      counting: {
        per: "arrival",
        unit: "weeks",
        allowance: 16,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 4, closes: { count: 12, unit: "months" } },
        mostBlocks: null,
      },
    },
    setUpDay,
  );
  if (!set.ok) throw new Error(set.failure);
  await db
    .updateTable("policies")
    .set({ region: "ZW-BU" })
    .where("id", "=", id)
    .execute();
}

afterEach(() => warn.mockClear());

describe("Time's parental leave seed's guard", () => {
  it("reuses a Type with the same name, ignoring case, and adds the rest", async () => {
    const types = await policies.listTypes();
    expect(types.map(({ name }) => name).sort()).toEqual([
      "Adoption leave",
      "Annual leave",
      "Parental leave",
      "Paternity leave",
      "Shared parental leave",
      "Sickness",
      "maternity leave",
    ]);
    expect(types.find(({ name }) => name === "maternity leave")!.id).toBe(
      maternity,
    );
  });

  it("leaves the United Kingdom's Policy as it is, and Cobalt's there unadded", async () => {
    const gb = (await policies.policyAt({
      country: "GB",
      region: null,
      accountId: null,
    }))!;
    expect(Object.values(gb.entries)).toEqual([ukAnnual]);
    expect(
      await policies.policyAt({
        country: "GB",
        region: null,
        accountId: cobalt,
      }),
    ).toBeUndefined();
    expect(
      (await policies.policyAt({
        country: "DE",
        region: null,
        accountId: null,
      }))!.entries,
    ).toHaveProperty(maternity);
    expect(
      await policies.policyAt({ country: "SE", region: null, accountId: null }),
    ).toBeDefined();
    expect(
      await policies.policyAt({ country: "US", region: null, accountId: null }),
    ).toBeDefined();
  });

  it("leaves out the Workers who depend on a Policy already there, and those whose closed year's Carry-over can't keep Protected days", async () => {
    expect(await withArrivals()).toEqual([
      "Ashley Nguyen",
      "Erik Lindqvist",
      "Lena Hoffmann",
      "Maja Nyström",
      "Marcus Johnson",
    ]);
    const jonas = seededWorkers.find(({ name }) => name === "Jonas Weber")!;
    expect(
      await owner
        .selectFrom("timeOff")
        .select("id")
        .where("workerId", "=", jonas.id)
        .execute(),
    ).toEqual([]);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("warns of each Policy and Worker it leaves out", () => {
    expect(warned()).toEqual([
      "Time's seed left out parental leave's GB Policy: a Policy is already there, left as it is",
      "Time's seed left out Emily Carter's parental leave: a Policy it depends on was already there",
      "Time's seed left out Jonas Weber's parental leave: Carry-overs began after the Leave year it's in",
      "Time's seed left out Daniel Okafor's parental leave: a Policy it depends on was already there",
      "Time's seed left out Priyanka Nair's parental leave: a Policy it depends on was already there",
    ]);
  });

  it("writes nothing more while a Policy counts a Type per Arrival", async () => {
    const before = await counts();

    await seedParentalLeave(owner, today);
    await seedParentalLeave(owner, "2027-02-01");

    expect(await counts()).toEqual(before);
    expect(warn).not.toHaveBeenCalled();
  });

  it("writes nothing while Time holds an Arrival, with no Policy counting per Arrival", async () => {
    for (const policy of await policies.policiesInUse()) {
      for (const [typeId, entry] of Object.entries(policy.entries)) {
        if (entry !== "withdrawn" && entry.counting.per === "arrival") {
          const set = await policies.setPolicyType(
            policy.id,
            typeId,
            {
              ...entry,
              counting: doesNotCount,
            },
            setUpDay,
          );
          expect(set.ok).toBe(true);
        }
      }
    }
    const before = await counts();

    await seedParentalLeave(owner, today);

    expect(await counts()).toEqual(before);
    expect(warn).not.toHaveBeenCalled();
  });
});
