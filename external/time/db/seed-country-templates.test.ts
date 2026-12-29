// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { makeCarryOvers } from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import type { PoliciesData } from "../app/data/policies-data.ts";
import {
  countryTemplates,
  templateFor,
} from "../app/lib/country-templates/index.ts";
import { seedCountryTemplates } from "./seed-country-templates.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { localSeedOn } from "./seed.ts";
import type { DB } from "./types.ts";

// The templates' part of the seed (ADR 0120), on an empty database after
// every demo part, with an Administrator's own work in between. It adopts
// those of the Countries with a seeded Worker, however many have one, as the
// demo seeds' records are what a template meets here alone:
// `country-templates.test.ts` adopts every one.

const today = "2026-06-15";
const maria = {
  id: "auth0|maria",
  name: "Maria Costa",
  email: "maria@example.com",
};
const as = (db: Kysely<DB>) => createPoliciesData(db, maria, memoryPublisher());

async function added(policies: PoliciesData, country: Country) {
  const result = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!result.ok) throw new Error(result.failure);
  return result.value;
}

/** Every Policy and what it says of each Type, as stored. */
const stored = async (db: Kysely<DB>) => ({
  policies: await db.selectFrom("policies").selectAll().orderBy("id").execute(),
  types: await db
    .selectFrom("policyTypes")
    .selectAll()
    .orderBy("policyId")
    .orderBy("typeId")
    .execute(),
});

const chile = templateFor("CL")!;

let before: Awaited<ReturnType<typeof stored>>;
const { owner } = await seededOn(
  today,
  (db) => Promise.resolve(localSeedOn(today)(db)),
  async (db) => {
    // Maria's: New Zealand's Policy, and Denmark's, which she removed.
    const policies = as(db);
    await added(policies, "NZ");
    await policies.removePolicy((await added(policies, "DK")).id);
    await db.deleteFrom("outbox").execute();
    before = await stored(db);
  },
);
const templates = countryTemplates.filter(
  ({ country }) =>
    ["CL", "DK", "NZ"].includes(country) ||
    seededWorkers.some((worker) => worker.country === country),
);
beforeAll(() => seedCountryTemplates(owner, today, templates), 60_000);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

describe("Time's seeded Country templates", () => {
  it("adopts the template of each Country with no Policy, as System", async () => {
    const had = new Set(before.policies.map(({ country }) => country));
    const without = templates.filter(({ country }) => !had.has(country));
    expect(without.map(({ country }) => country)).toContain("CL");

    for (const { country, version } of without) {
      const policy = await policies.policyAt({
        country,
        region: null,
        accountId: null,
      });
      expect(policy?.template, country).toEqual({ code: country, version });
      const { changes } = await readHistory(owner, {
        record: "policy",
        id: policy!.id,
      });
      expect(new Set(changes.map(({ by }) => by.id))).toEqual(
        new Set([SYSTEM.id]),
      );
    }
  });

  it("leaves the demo seeds' Policies, and one an Administrator added or removed, as they were", async () => {
    const after = await stored(owner);
    const ids = new Set(before.policies.map(({ id }) => id));

    expect({
      policies: after.policies.filter(({ id }) => ids.has(id)),
      types: after.types.filter(({ policyId }) => ids.has(policyId)),
    }).toEqual(before);
    expect(
      await policies.policyAt({ country: "NZ", region: null, accountId: null }),
    ).toMatchObject({
      template: null,
      entries: {},
    });
    expect(
      await policies.policyAt({ country: "DK", region: null, accountId: null }),
    ).toBeUndefined();
  });

  it("leaves nothing to send, and the job nothing to make but what ended yesterday", async () => {
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
    expect(await makeCarryOvers(owner, "2026-06-14")).toBe(0);
  });

  it("changes nothing when run again", async () => {
    const written = async () => ({
      ...(await stored(owner)),
      named: await owner.selectFrom("types").selectAll().execute(),
      history: await owner.selectFrom("history").selectAll().execute(),
      carryOvers: await owner.selectFrom("carryOvers").select("id").execute(),
    });
    const once = await written();

    await seedCountryTemplates(owner, today, templates);

    expect(await written()).toEqual(once);
  });

  it("adopts a template that joins later, leaving those there", async () => {
    const trx = await owner.startTransaction().execute();
    try {
      for (const country of ["CL", "DK"] as const) {
        const ids = trx
          .selectFrom("policies")
          .select("id")
          .where("country", "=", country);
        for (const table of [
          "policyTypeCountingSince",
          "policyTypes",
        ] as const) {
          await trx.deleteFrom(table).where("policyId", "in", ids).execute();
        }
        await trx
          .deleteFrom("policies")
          .where("country", "=", country)
          .execute();
      }
      await seedCountryTemplates(trx, today, [chile]);
      const first = await as(trx).policyAt({
        country: "CL",
        region: null,
        accountId: null,
      });
      expect(first?.template?.code).toBe("CL");
      expect(
        await as(trx).policyAt({
          country: "DK",
          region: null,
          accountId: null,
        }),
      ).toBeUndefined();

      await seedCountryTemplates(trx, today, [
        { ...chile, version: chile.version + 1 },
        templateFor("DK")!,
      ]);

      expect(
        await as(trx).policyAt({
          country: "CL",
          region: null,
          accountId: null,
        }),
      ).toEqual(first);
      expect(
        (
          await as(trx).policyAt({
            country: "DK",
            region: null,
            accountId: null,
          })
        )?.template?.code,
      ).toBe("DK");
    } finally {
      await trx.rollback().execute();
    }
  });
});
