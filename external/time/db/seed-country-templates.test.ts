// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { makeCarryOvers } from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import type { PoliciesData } from "../app/data/policies-data.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import {
  countryTemplates,
  templateFor,
} from "../app/lib/country-templates/index.ts";
import type { CountryTemplate } from "../app/lib/country-templates/template.ts";
import { noCarryOver } from "../app/lib/policies.ts";
import { seedCountryTemplates } from "./seed-country-templates.ts";
import { seededWorker } from "./seed-writing.ts";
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
  const result = await policies.addPolicy(country, null);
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

/**
 * Chile's template, but with Annual leave in calendar days, which a Worker
 * there with some in their open Leave year keeps it from.
 */
const chile = templateFor("CL")!;
const inCalendarDays: CountryTemplate = {
  ...chile,
  setup: {
    ...chile.setup,
    entries: {
      ...chile.setup.entries,
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          allowance: 30,
          accrual: "upfront",
          waitingPeriod: "none",
          wholeFirstYear: false,
          carryOver: noCarryOver,
        },
      },
    },
  },
};

let before: Awaited<ReturnType<typeof stored>>;
const { owner, warn } = await seededOn(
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
/** What the templates' own seed warned of, a line each. */
let leftOut: string[] = [];
beforeAll(async () => {
  warn.mockClear();
  await seedCountryTemplates(owner, today, templates);
  leftOut = warn.mock.calls.map(([line]) => String(line));
}, 60_000);
const policies = createPoliciesData(owner, SYSTEM, memoryPublisher());

describe("Time's seeded Country templates", () => {
  it("adopts the template of each Country with no Policy, as System, or says why not", async () => {
    const had = new Set(before.policies.map(({ country }) => country));
    const without = templates.filter(({ country }) => !had.has(country));
    expect(without.map(({ country }) => country)).toContain("CL");

    for (const { country, version } of without) {
      const policy = await policies.policyAt(country, null);
      if (!policy) {
        expect(leftOut).toContainEqual(
          expect.stringContaining(`the ${country} template`),
        );
        continue;
      }
      expect(policy.template).toEqual({ code: country, version });
      const { changes } = await readHistory(owner, {
        record: "policy",
        id: policy.id,
      });
      expect(new Set(changes.map(({ by }) => by.id))).toEqual(
        new Set([SYSTEM.id]),
      );
    }
    expect((await policies.policyAt("CL", null))?.template?.code).toBe("CL");
  });

  it("leaves the demo seeds' Policies, and one an Administrator added or removed, as they were", async () => {
    const after = await stored(owner);
    const ids = new Set(before.policies.map(({ id }) => id));

    expect({
      policies: after.policies.filter(({ id }) => ids.has(id)),
      types: after.types.filter(({ policyId }) => ids.has(policyId)),
    }).toEqual(before);
    expect(await policies.policyAt("NZ", null)).toMatchObject({
      template: null,
      entries: {},
    });
    expect(await policies.policyAt("DK", null)).toBeUndefined();
  });

  it("leaves nothing to send, and the job nothing to make but what ended yesterday", async () => {
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
    expect(await makeCarryOvers(owner, "2026-06-14")).toBe(0);
  });

  it("changes nothing when run again", async () => {
    const written = async () => ({
      ...(await stored(owner)),
      types: await owner.selectFrom("types").selectAll().execute(),
      history: await owner.selectFrom("history").selectAll().execute(),
      carryOvers: await owner.selectFrom("carryOvers").select("id").execute(),
    });
    const once = await written();
    // Any left out is tried, and left out, again.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await seedCountryTemplates(owner, today, templates);

    expect(await written()).toEqual(once);
    expect(warn.mock.calls.map(([line]) => String(line))).toEqual(leftOut);
  });

  describe("on a stage in use, with a Worker's Annual leave this year in Chile", () => {
    /** Runs `test` on the demo seeds' own state, put back afterwards. */
    async function onAStage(test: (trx: Kysely<DB>) => Promise<void>) {
      const trx = await owner.startTransaction().execute();
      try {
        const ids = (country: Country) =>
          trx
            .selectFrom("policies")
            .select("id")
            .where("country", "=", country);
        for (const country of ["CL", "DK"] as const) {
          await trx
            .deleteFrom("policyTypeCountingSince")
            .where("policyId", "in", ids(country))
            .execute();
          await trx
            .deleteFrom("policyTypes")
            .where("policyId", "in", ids(country))
            .execute();
          await trx
            .deleteFrom("policies")
            .where("country", "=", country)
            .execute();
        }
        const annual = (await as(trx).listTypes()).find(
          ({ name }) => name === "Annual leave",
        )!;
        const catalina = seededWorker("Catalina Muñoz");
        const asked = await createTimeOffData(
          trx,
          catalina.author,
          memoryPublisher(),
        ).addTimeOff(
          {
            workerId: catalina.id,
            typeId: annual.id,
            firstDay: "2026-08-03",
            lastDay: "2026-08-04",
            startsAfternoon: false,
            endsMorning: false,
          },
          today,
        );
        expect(asked).toMatchObject({ ok: true });
        await trx.deleteFrom("outbox").execute();
        await test(trx);
      } finally {
        await trx.rollback().execute();
      }
    }

    it("leaves out whole a template that's refused, with a warning, and adopts the rest", async () => {
      await onAStage(async (trx) => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

        await seedCountryTemplates(trx, today, [
          inCalendarDays,
          templateFor("DK")!,
        ]);

        expect(warn.mock.calls).toEqual([
          [
            expect.stringMatching(
              /the CL template: Annual leave, countsInOpenYear/,
            ),
          ],
        ]);
        expect(await as(trx).policyAt("CL", null)).toBeUndefined();
        expect((await as(trx).policyAt("DK", null))?.template?.code).toBe("DK");
        expect(await trx.selectFrom("outbox").selectAll().execute()).toEqual(
          [],
        );
      });
    });

    it("adopts a template that joins later, leaving those there", async () => {
      await onAStage(async (trx) => {
        await seedCountryTemplates(trx, today, [chile]);
        const first = await as(trx).policyAt("CL", null);
        expect(first?.template?.code).toBe("CL");
        expect(await as(trx).policyAt("DK", null)).toBeUndefined();

        await seedCountryTemplates(trx, today, [
          { ...chile, version: 2 },
          templateFor("DK")!,
        ]);

        expect(await as(trx).policyAt("CL", null)).toEqual(first);
        expect((await as(trx).policyAt("DK", null))?.template?.code).toBe("DK");
      });
    });
  });
});
