// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { SYSTEM } from "@poc/db";
import { readHistory } from "@poc/history";

import { readCarryOvers } from "../app/data/held-carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffReads } from "../app/data/time-off-reads.server.ts";
import { carriedUseOf } from "../app/lib/carry-overs.ts";
import { doesNotCount, noCarryOver } from "../app/lib/policies.ts";
import { worker } from "../app/test/worker.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seededWorkers } from "./seeded-workers.ts";
import { seedRecords } from "./seed-records.ts";
import type { DB } from "./types.ts";

// Time's own records off production: its Types, Policies,
// Adjustments and Time off, seeded through its data functions on the
// suite's fixed today, as the e2e run seeds them.

const owner = await testDb<DB>({ owner: true });

const today = "2026-06-15";
const acme = seededAccount("Acme Construction");

const policies = createPoliciesData(
  owner,
  { id: "system", name: "System", email: "" },
  memoryPublisher(),
);

/** Each Time off, by Worker then first day, as the pages would list it. */
const timeOff = () =>
  owner
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .select((eb) => [
      "workerCopies.name as worker",
      "types.name as type",
      "timeOff.state",
      "timeOff.firstDay",
      "timeOff.lastDay",
      "timeOff.startsAfternoon",
      "timeOff.endsMorning",
      eb
        .selectFrom("timeOffDays")
        .select(sql<number>`sum(amount)::float8`.as("days"))
        .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
        .as("days"),
    ])
    .orderBy("workerCopies.name")
    .orderBy("timeOff.firstDay")
    .execute();

const adjustments = () =>
  owner
    .selectFrom("adjustments")
    .innerJoin("types", "types.id", "adjustments.typeId")
    .innerJoin("workerCopies", "workerCopies.id", "adjustments.workerId")
    .select([
      "workerCopies.name as worker",
      "types.name as type",
      sql<number>`adjustments.days::float8`.as("days"),
      "adjustments.reason",
      "adjustments.leaveYearStart",
      "adjustments.madeBy",
    ])
    .orderBy("adjustments.madeAt")
    .orderBy("adjustments.id")
    .execute();

/** The seeded Worker named `name`'s id. */
const workerId = (name: string) => worker(name).id;

/**
 * The Annual leave Carry-over of the Worker named `name`, and what became
 * of its days on today, by their Standing Time off in the Leave year it
 * counts in; none when it's yet to be made.
 */
async function annualCarriedOf(name: string, yearLastDay: string) {
  const id = workerId(name);
  const annual = (await policies.listTypes()).find(
    ({ name }) => name === "Annual leave",
  )!;
  const carryOver = (await readCarryOvers(owner, [id])).find(
    ({ typeId }) => typeId === annual.id,
  );
  if (!carryOver) return undefined;
  const days = await createTimeOffReads(
    owner,
    SYSTEM,
    memoryPublisher(),
  ).standingDays(id, carryOver.anchor, yearLastDay, today);
  return { carryOver, use: carriedUseOf(carryOver, days, today, null) };
}

const counts = async () => ({
  types: await owner.selectFrom("types").select("id").execute(),
  policies: await owner.selectFrom("policies").select("version").execute(),
  policyTypes: await owner.selectFrom("policyTypes").selectAll().execute(),
  adjustments: await adjustments(),
  timeOff: await timeOff(),
  days: await owner.selectFrom("timeOffDays").selectAll().execute(),
  history: await owner.selectFrom("history").select("id").execute(),
  carryOvers: await owner.selectFrom("carryOvers").selectAll().execute(),
});

beforeAll(async () => {
  await seedRecords(owner, today);
});

describe("Time's seeded records", () => {
  it("holds the Types, Study leave Archived, each with its Added Change, parental leave's among them", async () => {
    expect(await policies.listTypes()).toEqual([
      expect.objectContaining({ name: "Adoption leave", family: "leave" }),
      expect.objectContaining({ name: "Annual leave", family: "leave" }),
      expect.objectContaining({ name: "Maternity leave", family: "leave" }),
      expect.objectContaining({ name: "Parental leave", family: "leave" }),
      expect.objectContaining({ name: "Paternity leave", family: "leave" }),
      expect.objectContaining({
        name: "Shared parental leave",
        family: "leave",
      }),
      expect.objectContaining({
        name: "Study leave",
        family: "leave",
        archived: true,
      }),
      expect.objectContaining({ name: "Time off in lieu", family: "leave" }),
      expect.objectContaining({ name: "Sickness", family: "absence" }),
    ]);
    const changes = await owner
      .selectFrom("history")
      .select(["kind", "author"])
      .where("recordKind", "=", "type")
      .execute();
    expect(changes.filter(({ kind }) => kind === "added")).toHaveLength(9);
    expect(changes.filter(({ kind }) => kind === "archived")).toHaveLength(1);
  });

  it("holds the Default Policy's Types, and the Country and Account Policies on it", async () => {
    const types = Object.fromEntries(
      (await policies.listTypes()).map(({ id, name }) => [id, name]),
    );
    const named = (entries: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(entries).map(([id, entry]) => [types[id], entry]),
      );
    const held = await policies.policiesInUse();
    const at = (country: string | null, accountId: string | null = null) => {
      const policy = held.find(
        (policy) =>
          policy.country === country && policy.accountId === accountId,
      );
      return policy && { ...policy, entries: named(policy.entries) };
    };
    const annual = (
      allowance: number,
      carryOver: {
        tiers: readonly { cap: number | null; expiryMonths: number | null }[];
        deficitCarries: boolean;
        protectedBy: readonly unknown[];
      } = noCarryOver,
    ) => ({
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance, carryOver },
    });

    // Parental leave's: the United Kingdom's, Cobalt Facilities' there,
    // Germany's, Sweden's and the United States' (seed-parental-leave.test.ts).
    expect(held).toHaveLength(12);
    expect(at(null)).toMatchObject({
      leaveYear: { day: 1, month: 1 },
      entries: {
        "Annual leave": annual(25),
        Sickness: {
          approval: false,
          backdating: "unlimited",
          counting: doesNotCount,
        },
        "Parental leave": {
          approval: true,
          backdating: "none",
          counting: doesNotCount,
        },
        "Time off in lieu": annual(0),
      },
    });
    expect(at("NL")).toMatchObject({
      leaveYear: null,
      entries: { "Annual leave": annual(20) },
    });
    expect(at("JP")).toMatchObject({
      leaveYear: { day: 1, month: 4 },
      entries: {
        "Annual leave": annual(10, {
          tiers: [{ cap: 3, expiryMonths: 3 }],
          deficitCarries: false,
          protectedBy: [],
        }),
      },
    });
    expect(at("GT")).toMatchObject({
      leaveYear: null,
      entries: {
        "Annual leave": annual(25, {
          tiers: [{ cap: 10, expiryMonths: null }],
          deficitCarries: true,
          protectedBy: [],
        }),
        "Time off in lieu": "withdrawn",
      },
    });
    expect(at("NL", acme)).toMatchObject({
      leaveYear: null,
      entries: {
        "Annual leave": annual(27, {
          tiers: [
            { cap: 20, expiryMonths: 6 },
            { cap: 7, expiryMonths: 60 },
          ],
          deficitCarries: false,
          protectedBy: [],
        }),
        Sickness: {
          approval: false,
          backdating: 7,
          counting: doesNotCount,
        },
      },
    });
    // Ireland's, empty, which Acme's there sits under.
    expect(at("IE")).toMatchObject({ leaveYear: null, entries: {} });
    expect(at("IE", acme)).toMatchObject({
      leaveYear: { day: 15, month: 6 },
      entries: {
        "Annual leave": annual(25, {
          tiers: [{ cap: 5, expiryMonths: 3 }],
          deficitCarries: false,
          protectedBy: [],
        }),
      },
    });
    for (const policy of [at("NL"), at("JP"), at("IE", acme)]) {
      expect(Object.keys(policy!.entries)).toHaveLength(1);
    }
    expect(Object.keys(at("GT")!.entries)).toHaveLength(2);
    expect(Object.keys(at("NL", acme)!.entries)).toHaveLength(2);
  });

  it("holds the Adjustments, made by an Administrator for this Leave year", async () => {
    const held = await adjustments();

    for (const { madeBy } of held) expect(madeBy.name).toBe("System");
    expect(held).toEqual([
      // Parental leave's (seed-parental-leave.test.ts).
      expect.objectContaining({
        worker: "Lena Hoffmann",
        type: "Annual leave",
        days: -15,
        leaveYearStart: "2026-01-01",
      }),
      expect.objectContaining({
        worker: "Nimal Perera",
        type: "Annual leave",
        days: 2,
        leaveYearStart: "2026-01-01",
      }),
      expect.objectContaining({
        worker: "Nimal Perera",
        type: "Annual leave",
        days: -2,
        leaveYearStart: "2026-01-01",
      }),
      expect.objectContaining({
        worker: "Catalina Muñoz",
        type: "Time off in lieu",
        days: 1.5,
        leaveYearStart: "2026-01-01",
      }),
    ]);
  });

  it("holds Time off in every state around today, with its counted days", async () => {
    const span = (
      worker: string,
      type: string,
      state: string,
      firstDay: string,
      lastDay: string | null,
      days: number | null,
      halves: { startsAfternoon?: boolean; endsMorning?: boolean } = {},
    ) => ({
      worker,
      type,
      state,
      firstDay,
      lastDay,
      startsAfternoon: halves.startsAfternoon ?? false,
      endsMorning: halves.endsMorning ?? false,
      days,
    });

    // From two months back: last Leave year's, and the early days of
    // this one's, are the Carry-overs' (below). Cobalt Facilities' are
    // parental leave's (seed-parental-leave.test.ts).
    const cobaltNames = new Set(
      seededWorkers
        .filter(
          ({ accountId }) => accountId === seededAccount("Cobalt Facilities"),
        )
        .map(({ name }) => name),
    );
    const around = (await timeOff()).filter(
      ({ firstDay, worker }) =>
        firstDay >= "2026-04-15" && !cobaltNames.has(worker),
    );
    expect(around).toEqual([
      // Acme's, in the Netherlands: taken, a Half day, and booked.
      span(
        "Aoife Byrne",
        "Annual leave",
        "requested",
        "2026-07-06",
        "2026-07-10",
        5,
      ),
      // Brightside's: one Declined, one Cancelled after its approval.
      span(
        "Esther Maetala",
        "Annual leave",
        "declined",
        "2026-06-22",
        "2026-06-26",
        5,
      ),
      span(
        "Esther Maetala",
        "Annual leave",
        "cancelled",
        "2026-07-13",
        "2026-07-17",
        5,
      ),
      // Unallocated: Sickness Recorded and gone.
      span(
        "Hannah Price",
        "Sickness",
        "recorded",
        "2026-06-08",
        "2026-06-09",
        2,
      ),
      // Using the days carried into his Leave year from 1 April.
      span(
        "Kenji Watanabe",
        "Annual leave",
        "approved",
        "2026-05-11",
        "2026-05-14",
        4,
      ),
      // Taken, and a request for tom to decide.
      span(
        "Luka Kovačević",
        "Annual leave",
        "approved",
        "2026-04-20",
        "2026-04-24",
        5,
      ),
      span(
        "Luka Kovačević",
        "Annual leave",
        "requested",
        "2026-06-29",
        "2026-07-01",
        3,
      ),
      // Over their Balance: a day of Time off in lieu, with none granted.
      span(
        "Nimal Perera",
        "Time off in lieu",
        "approved",
        "2026-06-25",
        "2026-06-25",
        1,
      ),
      // Spanning the Leave year's end, around the UK's Christmas Holidays.
      span(
        "Oliver Bennett",
        "Annual leave",
        "approved",
        "2026-12-30",
        "2027-01-05",
        4,
      ),
      // Open Sickness, counted through today.
      span("Rosa Tzul", "Sickness", "recorded", "2026-06-12", null, 2),
      span(
        "Sanne Visser",
        "Annual leave",
        "approved",
        "2026-05-18",
        "2026-05-19",
        2,
      ),
      span(
        "Sanne Visser",
        "Annual leave",
        "approved",
        "2026-06-29",
        "2026-06-29",
        0.5,
        { endsMorning: true },
      ),
      span(
        "Sanne Visser",
        "Annual leave",
        "approved",
        "2026-07-20",
        "2026-07-24",
        5,
      ),
    ]);
  });

  it("writes each Time off's History by the Users who'd have acted, and nothing to the outbox", async () => {
    const authors = await owner
      .selectFrom("history")
      .select([
        "kind",
        sql<string>`author->>'name'`.as("name"),
        sql<string>`after->>'state'`.as("state"),
        "reason",
      ])
      .where("recordKind", "=", "time-off")
      .orderBy("id")
      .execute();

    expect(authors).toContainEqual({
      kind: "added",
      name: "Sanne Visser",
      state: "requested",
      reason: null,
    });
    expect(authors).toContainEqual({
      kind: "edited",
      name: "Priya Shah",
      state: "approved",
      reason: null,
    });
    expect(authors).toContainEqual({
      kind: "edited",
      name: "Tom Hughes",
      state: "declined",
      reason: expect.any(String),
    });
    expect(authors).toContainEqual({
      kind: "edited",
      name: "Esther Maetala",
      state: "cancelled",
      reason: null,
    });
    expect(authors).toContainEqual({
      kind: "added",
      name: "Tom Hughes",
      state: "approved",
      reason: null,
    });
    expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual([]);
  });

  describe("Carry-overs, made as the System makes them", () => {
    it("caps Oliver Bennett's at 5, expired on 31 March, part used and part lapsed", async () => {
      // Made by the United Kingdom's rule, its Protected days kept by
      // parental leave and Sickness, none of which he took.
      const types = await policies.listTypes();
      const kept = (name: string, expiryMonths: number) => ({
        typeId: types.find((type) => type.name === name)!.id,
        expiryMonths,
      });
      expect(await annualCarriedOf("Oliver Bennett", "2026-12-31")).toEqual({
        carryOver: expect.objectContaining({
          yearFirstDay: "2025-01-01",
          yearLastDay: "2025-12-31",
          anchor: "2026-01-01",
          rule: {
            tiers: [{ cap: 5, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: expect.arrayContaining([
              kept("Sickness", 18),
              kept("Maternity leave", 12),
              kept("Paternity leave", 12),
              kept("Adoption leave", 12),
              kept("Shared parental leave", 12),
              kept("Parental leave", 12),
            ]),
          },
          allowance: 28,
          leftOver: 8,
          days: 5,
        }),
        use: {
          expiryDate: "2026-03-31",
          used: 2,
          unused: 3,
          expired: true,
          lapse: 3,
        },
      });
    });

    it("fixes Hannah Price's again, as closed-year Time off was cancelled after it was made", async () => {
      const carried = await annualCarriedOf("Hannah Price", "2026-12-31");
      expect(carried).toEqual({
        carryOver: expect.objectContaining({
          anchor: "2026-01-01",
          leftOver: 3,
          days: 3,
        }),
        use: {
          expiryDate: "2026-03-31",
          used: 3,
          unused: 0,
          expired: true,
          lapse: 0,
        },
      });
      const { changes } = await readHistory(owner, {
        record: "carry-over",
        id: carried!.carryOver.id,
      });
      expect(changes).toEqual([
        expect.objectContaining({
          kind: "edited",
          by: SYSTEM,
          reason: "Time off in the year changed",
          before: { leftOver: 0, days: 0 },
          after: { leftOver: 3, days: 3 },
        }),
        expect.objectContaining({ kind: "added", by: SYSTEM }),
      ]);
    });

    it("dates each Carry-over's Changes in the seed's world, made on its anchor day, not by the clock", async () => {
      const carried = await annualCarriedOf("Hannah Price", "2026-12-31");
      const { changes } = await readHistory(owner, {
        record: "carry-over",
        id: carried!.carryOver.id,
      });

      expect(
        changes.map(({ kind, at }) => [
          kind,
          new Date(at).toISOString().slice(0, 10),
        ]),
      ).toEqual([
        ["edited", today],
        ["added", "2026-01-01"],
      ]);
    });

    it("carries Sanne Visser's extra days for 5 years and leaves her statutory ones in the reminder window, to use by 30 June, with days still unused", async () => {
      expect(await annualCarriedOf("Sanne Visser", "2026-12-31")).toEqual({
        carryOver: expect.objectContaining({
          anchor: "2026-01-01",
          rule: {
            tiers: [
              { cap: 20, expiryMonths: 6 },
              { cap: 7, expiryMonths: 60 },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
          allowance: 27,
          leftOver: 11,
          days: 4,
          parts: [
            expect.objectContaining({
              tier: 2,
              passing: false,
              expiryMonths: 60,
              useBy: "2030-12-31",
              days: 7,
            }),
          ],
        }),
        use: {
          expiryDate: "2026-06-30",
          used: 2.5,
          unused: 1.5,
          expired: false,
          lapse: 0,
        },
      });
    });

    it("leaves Kenji Watanabe's in the window, from his Leave year starting 1 April, but fully used", async () => {
      expect(await annualCarriedOf("Kenji Watanabe", "2027-03-31")).toEqual({
        carryOver: expect.objectContaining({
          yearFirstDay: "2025-04-01",
          yearLastDay: "2026-03-31",
          anchor: "2026-04-01",
          rule: {
            tiers: [{ cap: 3, expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
          leftOver: 4,
          days: 3,
        }),
        use: {
          expiryDate: "2026-06-30",
          used: 3,
          unused: 0,
          expired: false,
          lapse: 0,
        },
      });
    });

    it("carries Rosa Tzul's deficit, and Sofía Morales's days, under the cap, for good", async () => {
      expect(await annualCarriedOf("Rosa Tzul", "2026-12-31")).toMatchObject({
        carryOver: {
          rule: {
            tiers: [{ cap: 10, expiryMonths: null }],
            deficitCarries: true,
            protectedBy: [],
          },
          leftOver: -2,
          days: -2,
        },
      });
      expect(await annualCarriedOf("Sofía Morales", "2026-12-31")).toEqual({
        carryOver: expect.objectContaining({ leftOver: 6, days: 6 }),
        use: {
          expiryDate: null,
          used: 0,
          unused: 6,
          expired: false,
          lapse: 0,
        },
      });
    });

    it("leaves Aoife Byrne's unmade, her Leave year from 15 June having ended yesterday, for the job", async () => {
      expect(await readCarryOvers(owner, [workerId("Aoife Byrne")])).toEqual(
        [],
      );
    });

    it("carries nothing on the Default Policy, writing off Catalina Muñoz's deficit", async () => {
      expect(
        await annualCarriedOf("Catalina Muñoz", "2026-12-31"),
      ).toMatchObject({
        carryOver: { rule: noCarryOver, leftOver: -2, days: 0 },
      });
      const carrying = await owner
        .selectFrom("carryOvers")
        .innerJoin("workerCopies", "workerCopies.id", "carryOvers.workerId")
        .innerJoin(
          "carryOverTierParts",
          "carryOverTierParts.carryOverId",
          "carryOvers.id",
        )
        .select("workerCopies.name")
        .where("carryOverTierParts.tier", "=", 1)
        .where((eb) =>
          eb.or([
            eb("carryOverTierParts.days", "<>", "0"),
            eb("carryOvers.deficit", "<>", "0"),
          ]),
        )
        .orderBy("workerCopies.name")
        .execute();
      // Besides those above, the other Workers on Policies that carry:
      // Callum Reid's 5, all lapsed, Héctor Cifuentes's 10, for good, and
      // 5 for each of Cobalt's, but Emily Carter and Jonas Weber, whose
      // days left are all Protected (seed-parental-leave.test.ts), and for
      // each of the four in the United States for Region Policies.
      expect(carrying.map(({ name }) => name)).toEqual([
        "Ashley Nguyen",
        "Callum Reid",
        "Daniel Okafor",
        "Elena Vargas",
        "Erik Lindqvist",
        "Hannah Price",
        "Héctor Cifuentes",
        "Kenji Watanabe",
        "Lena Hoffmann",
        "Maja Nyström",
        "Marcus Johnson",
        "Naomi Clarke",
        "Oliver Bennett",
        "Priyanka Nair",
        "Rosa Tzul",
        "Sanne Visser",
        "Sofía Morales",
        "Tyler Brooks",
        "Wyatt Collins",
      ]);
    });

    it("gives each its Added Change by System, and sends nothing", async () => {
      const made = await owner.selectFrom("carryOvers").selectAll().execute();
      const added = await owner
        .selectFrom("history")
        .select(["recordId", "author"])
        .where("recordKind", "=", "carry-over")
        .where("kind", "=", "added")
        .execute();

      expect(made.length).toBeGreaterThan(50);
      expect(new Set(added.map(({ recordId }) => recordId))).toEqual(
        new Set(made.map(({ id }) => id)),
      );
      for (const { author } of added) expect(author).toEqual(SYSTEM);
      const tierParts = await owner
        .selectFrom("carryOverTierParts")
        .select("remindedAt")
        .execute();
      for (const { remindedAt } of tierParts) expect(remindedAt).toBeNull();
      expect(await owner.selectFrom("outbox").selectAll().execute()).toEqual(
        [],
      );
    });
  });

  it("adds nothing when run again, or when Time holds any Type", async () => {
    const before = await counts();

    await seedRecords(owner, today);
    await seedRecords(owner, "2027-02-01");

    expect(await counts()).toEqual(before);
  });
});
