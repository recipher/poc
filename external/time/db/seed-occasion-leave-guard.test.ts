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
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seedTimesheets } from "./seed-timesheets.ts";
import type { DB } from "./types.ts";
import { setUpDay } from "../app/test/set-up-day.ts";

// The guard of leave for an Occasion's seed, on a stage seeded before it
// that an Administrator has since worked on: it writes once, while no
// Policy counts a Type per Occasion and Time holds no Occasion; adds to a
// Policy only the seed has written; and leaves one anyone else added or
// changed as it is, with a warning, and its Workers' leave out.

const today = "2026-06-15";
const maria = {
  id: "auth0|maria",
  name: "Maria Costa",
  email: "maria@example.com",
};
const granite = seededAccount("Granite & Co");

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
  const study = await type("Exam leave");
  // A Policy of her own for France, and Spain's, the seed's, changed.
  const france = await hers.addPolicy({
    country: "FR",
    region: null,
    accountId: null,
  });
  if (!france.ok) throw new Error(france.failure);
  await hers.setPolicyType(france.value.id, study, studied, setUpDay);
  await hers.setPolicyType(
    (await hers.policyAt({ country: "ES", region: null, accountId: null }))!.id,
    study,
    studied,
    setUpDay,
  );
  // Types of the seed's names, in another case, one of them Archived.
  await type("time off for DEPENDANTS");
  await hers.setTypeArchived(await type("compassionate leave"), true, setUpDay);
}

const { owner, warn, warned } = await seededOn(
  today,
  seedRecords,
  seedTimesheets,
  administered,
  seedOccasionLeave,
);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

const counts = async () => ({
  types: await owner.selectFrom("types").select("id").execute(),
  policies: await owner.selectFrom("policies").select("version").execute(),
  policyTypes: await owner.selectFrom("policyTypes").selectAll().execute(),
  occasions: await owner.selectFrom("occasions").selectAll().execute(),
  timeOff: await owner.selectFrom("timeOff").select("id").execute(),
  history: await owner.selectFrom("history").select("id").execute(),
});

/** The names of the Types the Policy at `country` sets. */
async function typesAt(country: "GB" | "FR" | "ES") {
  const { entries } = (await policies.policyAt({
    country,
    region: null,
    accountId: null,
  }))!;
  return (await policies.listTypes())
    .filter(({ id }) => id in entries)
    .map(({ name }) => name);
}

afterEach(() => warn.mockClear());

describe("Time's seed's guard for leave for an Occasion", () => {
  it("adds to the United Kingdom's Policy, the seed's own, reusing a Type of the same name whatever its case", async () => {
    expect(await typesAt("GB")).toEqual(
      expect.arrayContaining([
        "Annual leave",
        "Parental bereavement leave",
        "time off for DEPENDANTS",
      ]),
    );
  });

  it("leaves France's, an Administrator's, and Spain's, which one changed, as they are", async () => {
    expect(await typesAt("FR")).toEqual(["Exam leave"]);
    expect(
      await policies.policyAt({
        country: "FR",
        region: null,
        accountId: granite,
      }),
    ).toBeUndefined();
    expect(await typesAt("ES")).toEqual(["Exam leave"]);
  });

  it("gives leave only to the Workers whose Policy it wrote, and sends nothing", async () => {
    const names = await owner
      .selectFrom("occasions")
      .innerJoin("workerCopies", "workerCopies.id", "occasions.workerId")
      .select("workerCopies.name")
      .orderBy("workerCopies.name")
      .execute();
    expect(names.map(({ name }) => name)).toEqual([
      "Callum Reid",
      "Priyanka Nair",
    ]);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("warns of each Policy, Type and Worker it leaves out", () => {
    expect(warned()).toEqual([
      "Time's seed left out a Type in the GB Policy: typeArchived",
      "Time's seed left out leave for an Occasion in the FR Policy: a Policy is already there, left as it is",
      "Time's seed left out leave for an Occasion in the ES Policy: a Policy is already there, left as it is",
      "Time's seed left out Camille Lefèvre's leave for an Occasion: the Policy that would give it wasn't written",
      "Time's seed left out Íñigo Fernández's leave for an Occasion: the Policy that would give it wasn't written",
      "Time's seed left out leave for an Occasion for Daniel Okafor: typeNotOffered",
      "Time's seed left out Compassionate leave's change: typeArchived",
    ]);
  });

  it("writes nothing more while a Policy counts a Type per Occasion", async () => {
    const before = await counts();

    await seedOccasionLeave(owner, today);
    await seedOccasionLeave(owner, "2027-02-01");

    expect(await counts()).toEqual(before);
    expect(warn).not.toHaveBeenCalled();
  });

  it("writes nothing while Time holds an Occasion, with no Policy counting per Occasion", async () => {
    for (const policy of await policies.policiesInUse()) {
      for (const [typeId, entry] of Object.entries(policy.entries)) {
        if (entry !== "withdrawn" && entry.counting.per === "occasion") {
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

    await seedOccasionLeave(owner, today);

    expect(await counts()).toEqual(before);
    expect(warn).not.toHaveBeenCalled();
  });
});
