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
import { seedOccasionLeave } from "./seed-occasion-leave.ts";
import { seedRecords } from "./seed-records.ts";
import { seedRollingLeave } from "./seed-rolling-leave.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import type { DB } from "./types.ts";
import { setUpDay } from "../app/test/set-up-day.ts";

// The guard of leave in a Rolling period's seed, on a stage seeded before
// it, leave for an Occasion included, that an Administrator has since
// worked on: it writes once, while no Policy counts a Type per Rolling
// period and Time holds no Adjustment to one; adds to a Policy only the
// seed has written; and leaves one anyone else added or changed as it is,
// with a warning, and its Workers' leave out.

const today = "2026-06-15";
const maria = {
  id: "auth0|maria",
  name: "Maria Costa",
  email: "maria@example.com",
};
const cobalt = seededAccount("Cobalt Facilities");

const studied: TypeSettings = {
  approval: true,
  backdating: "none",
  counting: { per: "leaveYear", allowance: 4, carryOver: noCarryOver },
};

/** What Maria, an Administrator, did before the seed's deploy. */
async function administered(db: Kysely<DB>) {
  const hers = createPoliciesData(db, maria, memoryPublisher());
  const type = async (name: string) => {
    const added = await hers.addType({ name, family: "leave" });
    if (!added.ok) throw new Error(added.failure);
    return added.value.id;
  };
  // The United States' Policy, the seed's, changed.
  const set = await hers.setPolicyType(
    (await hers.policyAt({ country: "US", region: null, accountId: null }))!.id,
    await type("Exam leave"),
    studied,
    setUpDay,
  );
  if (!set.ok) throw new Error(set.failure);
  // Types of the seed's names, in another case, one of them Archived.
  await type("CARER’S leave");
  await hers.setTypeArchived(
    await type("short-term care leave"),
    true,
    setUpDay,
  );
}

const { owner, warn, warned } = await seededOn(
  today,
  seedRecords,
  seedOccasionLeave,
  administered,
  seedRollingLeave,
);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

const counts = async () => ({
  types: await owner.selectFrom("types").select("id").execute(),
  policies: await owner.selectFrom("policies").select("version").execute(),
  policyTypes: await owner.selectFrom("policyTypes").selectAll().execute(),
  adjustments: await owner
    .selectFrom("rollingAdjustments")
    .selectAll()
    .execute(),
  patterns: await owner.selectFrom("workingPatterns").select("id").execute(),
  timeOff: await owner.selectFrom("timeOff").select("id").execute(),
  history: await owner.selectFrom("history").select("id").execute(),
});

/** The names of the Types the Policy at `country` counts per Rolling period. */
async function rollingAt(country: "GB" | "NL" | "US") {
  const { entries } = (await policies.policyAt({
    country,
    region: null,
    accountId: null,
  }))!;
  return (await policies.listTypes())
    .filter(({ id }) => {
      const entry = entries[id];
      return entry && entry !== "withdrawn" && entry.counting.per === "rolling";
    })
    .map(({ name }) => name);
}

afterEach(() => warn.mockClear());

describe("Time's seed's guard for leave in a Rolling period", () => {
  it("adds to Policies only the seed has written, reusing a Type of the same name whatever its case", async () => {
    expect(await rollingAt("GB")).toEqual(["CARER’S leave"]);
    expect(await rollingAt("NL")).toEqual(["Long-term care leave"]);
  });

  it("leaves the United States', which an Administrator changed, as it is, and adds none for Cobalt Facilities there", async () => {
    expect(await rollingAt("US")).toEqual([]);
    expect(
      await policies.policyAt({
        country: "US",
        region: null,
        accountId: cobalt,
      }),
    ).toBeUndefined();
  });

  it("gives leave only to the Workers whose Policy it wrote, and sends nothing", async () => {
    const names = await owner
      .selectFrom("timeOff")
      .innerJoin("types", "types.id", "timeOff.typeId")
      .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
      .select("workerCopies.name")
      .distinct()
      .where("types.name", "in", [
        "CARER’S leave",
        "short-term care leave",
        "FMLA leave",
        "Prenatal leave",
      ])
      .orderBy("workerCopies.name")
      .execute();
    expect(names.map(({ name }) => name)).toEqual([
      "Daniel Okafor",
      "Oliver Bennett",
      "Priyanka Nair",
    ]);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("warns of each Policy, Type and Worker it leaves out", () => {
    expect(
      warned().filter((line) => !line.includes("for an Occasion")),
    ).toEqual([
      "Time's seed left out a Type in the NL Policy: typeArchived",
      "Time's seed left out leave in a Rolling period in the US Policy: a Policy is already there, left as it is",
      "Time's seed left out leave in a Rolling period for Sanne Visser: typeNotOffered",
      "Time's seed left out leave in a Rolling period for Sanne Visser: typeNotOffered",
      "Time's seed left out Marcus Johnson's leave in a Rolling period: the Policy that would give it wasn't written",
      "Time's seed left out Ashley Nguyen's leave in a Rolling period: the Policy that would give it wasn't written",
    ]);
  });

  it("writes nothing more while a Policy counts a Type per Rolling period", async () => {
    const before = await counts();

    await seedRollingLeave(owner, today);
    await seedRollingLeave(owner, "2027-02-01");

    expect(await counts()).toEqual(before);
    expect(warn).not.toHaveBeenCalled();
  });

  it("writes nothing while Time holds an Adjustment to a Rolling period, with no Policy counting one", async () => {
    for (const policy of await policies.policiesInUse()) {
      for (const [typeId, entry] of Object.entries(policy.entries)) {
        if (entry !== "withdrawn" && entry.counting.per === "rolling") {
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
    expect(before.adjustments).toHaveLength(1);

    await seedRollingLeave(owner, today);

    expect(await counts()).toEqual(before);
    expect(warn).not.toHaveBeenCalled();
  });
});
