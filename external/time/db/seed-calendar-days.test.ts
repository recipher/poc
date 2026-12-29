// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { memoryPublisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely } from "kysely";
import { describe, expect, it, vi } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import { createTimeData } from "../app/data/workers.server.ts";
import { templateFor } from "../app/lib/country-templates/index.ts";
import { daysNotCountedText } from "../app/lib/day-counts.ts";
import { countedText } from "../app/lib/units.ts";
import { workerYearOf } from "../app/lib/worker-year.server.ts";
import { contextOf } from "../app/test/render.tsx";
import { setUpDay } from "../app/test/set-up-day.ts";
import { seedCalendarDays } from "./seed-calendar-days.ts";
import { seedCountryTemplates } from "./seed-country-templates.ts";
import { leaveTypesNamed } from "./seed-policies.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededOn } from "./seeded-on.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { localSeedOn } from "./seed.ts";
import type { DB } from "./types.ts";

// Leave in calendar days (ADR 0119), seeded on an empty database after the
// Country templates, on the e2e run's fixed today: a Worker for each Day
// count, as the README lists them. Then what it does on a stage an
// Administrator has worked on.

const today = "2026-06-15";
const harbour = seededAccount("Harbour Property Group");
const maria = {
  id: "auth0|maria",
  name: "Maria Costa",
  email: "maria@example.com",
};
const templates = (["EC", "PT", "UY"] as const).map((country) =>
  templateFor(country)!,
);
const { owner, warned } = await seededOn(
  today,
  (db) => Promise.resolve(localSeedOn(today)(db)),
  (db) => seedCountryTemplates(db, today, templates),
  seedCalendarDays,
);

/** The Annual leave of the Worker named `name`, as My time off shows it. */
async function annualLeaveOf(name: string, db: Kysely<DB> = owner) {
  const workerId = seededWorkers.find((worker) => worker.name === name)!.id;
  const timeOff = createTimeOffData(db, SYSTEM, memoryPublisher());
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), {
      policies: createPoliciesData(db, SYSTEM, memoryPublisher()),
      timeOff,
      today,
    }),
    new Request("http://time.test/my-time-off/2026"),
    { workerId, year: "2026", path: "/my-time-off" },
  );
  const balance = view.balances.find(
    ({ type, bounds }) =>
      type.name === "Annual leave" &&
      bounds.start <= today &&
      bounds.end >= today,
  )!;
  const asked = await db
    .selectFrom("timeOff")
    .select("id")
    .where("workerId", "=", workerId)
    .execute();
  return {
    notCounted: daysNotCountedText(balance.dayCount ?? { days: "every" }),
    leave: await Promise.all(
      asked.map(async ({ id }) => {
        const found = (await timeOff.ownTimeOff(workerId, id, today))!.timeOff;
        return `${found.firstDay} to ${found.lastDay}: ${countedText(found.days!, found.unit)}, ${found.state}`;
      }),
    ),
  };
}

const stored = async () => ({
  policies: await owner.selectFrom("policies").selectAll().execute(),
  policyTypes: await owner.selectFrom("policyTypes").selectAll().execute(),
  timeOff: await owner.selectFrom("timeOff").selectAll().execute(),
  history: await owner.selectFrom("history").select("id").execute(),
});

describe("Time's seeded leave in calendar days, on 15 June 2026", () => {
  it("counts every day: Andrés Paredes, off from a Friday to a Monday", async () => {
    expect(await annualLeaveOf("Andrés Paredes")).toEqual({
      notCounted: undefined,
      leave: ["2026-07-10 to 2026-07-13: 4 calendar days, approved"],
    });
  });

  it("leaves Holidays out: João Ferreira, off across Republic Day, his weekend counted", async () => {
    expect(await annualLeaveOf("João Ferreira")).toEqual({
      notCounted: "Holidays",
      leave: ["2026-10-02 to 2026-10-09: 7 calendar days, requested"],
    });
  });

  it("leaves Holidays and the rest day out: Valentina Rodríguez, a part-timer whose days off count", async () => {
    expect(await annualLeaveOf("Valentina Rodríguez")).toEqual({
      notCounted: "Holidays and Sundays",
      leave: ["2026-07-13 to 2026-07-20: 7 calendar days, requested"],
    });
  });

  it("leaves nothing out, and nothing to send", async () => {
    expect(warned()).toEqual([]);
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  it("changes nothing when run again, or once an Administrator has removed its Policy", async () => {
    const once = await stored();
    await seedCalendarDays(owner, today);
    expect(await stored()).toEqual(once);

    const policies = createPoliciesData(owner, maria, memoryPublisher());
    const { id } = (await policies.policyAt({
      country: "PT",
      region: null,
      accountId: harbour,
    }))!;
    const { annual } = await leaveTypesNamed(policies, {
      annual: "Annual leave",
    });
    expect(await policies.clearPolicyType(id, annual, setUpDay)).toMatchObject({
      ok: true,
    });
    expect(await policies.removePolicy(id)).toMatchObject({ ok: true });
    const removed = await stored();
    await seedCalendarDays(owner, today);
    expect(await stored()).toEqual(removed);
  });
});

describe("on a stage an Administrator has worked on", () => {
  const ofPolicy = (
    db: Kysely<DB>,
    country: Country,
    accountId: string | null,
  ) =>
    db
      .selectFrom("policies")
      .select("id")
      .where("country", "=", country)
      .where("accountId", accountId === null ? "is" : "=", accountId);
  /** Takes the Policy there back out, as if it had never been. */
  async function without(
    db: Kysely<DB>,
    country: Country,
    accountId: string | null,
  ) {
    const its = ofPolicy(db, country, accountId);
    for (const table of ["policyTypeCountingSince", "policyTypes"] as const) {
      await db.deleteFrom(table).where("policyId", "in", its).execute();
    }
    await db.deleteFrom("policies").where("id", "in", its).execute();
  }

  /** Runs `check` on what the seed writes after `before`, undone afterwards. */
  async function after(
    before: (db: Kysely<DB>) => Promise<unknown>,
    check: (db: Kysely<DB>, warnings: string[]) => Promise<void>,
  ) {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const trx = await owner.startTransaction().execute();
    try {
      for (const table of ["timeOffGiven", "timeOffDays", "timeOff"] as const) {
        await trx.deleteFrom(table).execute();
      }
      await without(trx, "PT", harbour);
      await before(trx);
      await seedCalendarDays(trx, today);
      await check(
        trx,
        warn.mock.calls.map(([line]) => String(line)),
      );
    } finally {
      await trx.rollback().execute();
      warn.mockRestore();
    }
  }
  const andresLeftOut =
    "Time's seed left out Andrés Paredes's leave in calendar days: the Policy that would give it wasn't written";

  it("leaves out a Worker whose Country Policy she changed, with a warning", async () => {
    await after(
      async (db) => {
        const policies = createPoliciesData(db, maria, memoryPublisher());
        const { id } = (await policies.policyAt({
          country: "EC",
          region: null,
          accountId: null,
        }))!;
        expect(
          await policies.setLeaveYear(id, { month: 4, day: 1 }),
        ).toMatchObject({ ok: true });
      },
      async (db, warnings) => {
        expect((await annualLeaveOf("Andrés Paredes", db)).leave).toEqual([]);
        expect((await annualLeaveOf("João Ferreira", db)).leave).toHaveLength(
          1,
        );
        expect(warnings).toEqual([andresLeftOut]);
      },
    );
  });

  it("writes its Policy still where the Account has one for a Region there alone", async () => {
    await after(
      async (db) => {
        const policies = createPoliciesData(db, maria, memoryPublisher());
        expect(
          await policies.addPolicy({
            country: "PT",
            region: "PT-11",
            accountId: harbour,
          }),
        ).toMatchObject({
          ok: true,
        });
      },
      async (db, warnings) => {
        const policies = createPoliciesData(db, SYSTEM, memoryPublisher());
        expect(
          await policies.policyAt({
            country: "PT",
            region: null,
            accountId: harbour,
          }),
        ).toBeDefined();
        expect((await annualLeaveOf("João Ferreira", db)).leave).toHaveLength(
          1,
        );
        expect(warnings).toEqual([]);
      },
    );
  });

  it("adds no Country Policy where there's none", async () => {
    await after(
      (db) => without(db, "EC", null),
      async (db, warnings) => {
        expect(await ofPolicy(db, "EC", null).execute()).toEqual([]);
        expect(warnings).toEqual([andresLeftOut]);
      },
    );
  });
});
