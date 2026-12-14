// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { createPoliciesData } from "../app/data/policies.server.ts";
import { seededAccount } from "./seeded-accounts.ts";
import { seedRecords } from "./seed-records.ts";
import type { DB } from "./types.ts";
import { noCarryOver } from "../app/lib/policies.ts";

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

const counts = async () => ({
  types: await owner.selectFrom("types").select("id").execute(),
  policies: await owner.selectFrom("policies").select("version").execute(),
  policyTypes: await owner.selectFrom("policyTypes").selectAll().execute(),
  adjustments: await adjustments(),
  timeOff: await timeOff(),
  days: await owner.selectFrom("timeOffDays").selectAll().execute(),
  history: await owner.selectFrom("history").select("id").execute(),
});

beforeAll(async () => {
  await seedRecords(owner, today);
});

describe("Time's seeded records", () => {
  it("holds the Types, Study leave Archived, each with its Added Change", async () => {
    expect(await policies.listTypes()).toEqual([
      expect.objectContaining({ name: "Annual leave", family: "leave" }),
      expect.objectContaining({ name: "Parental leave", family: "leave" }),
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
    expect(changes.filter(({ kind }) => kind === "added")).toHaveLength(5);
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
    const annual = (allowance: number) => ({
      approval: true,
      backdating: "none",
      allowance,
      carryOver: noCarryOver,
    });

    expect(held).toHaveLength(6);
    expect(at(null)).toMatchObject({
      leaveYear: { day: 1, month: 1 },
      entries: {
        "Annual leave": annual(25),
        Sickness: {
          approval: false,
          backdating: "unlimited",
          allowance: null,
          carryOver: noCarryOver,
        },
        "Parental leave": {
          approval: true,
          backdating: "none",
          allowance: null,
          carryOver: noCarryOver,
        },
        "Time off in lieu": annual(0),
      },
    });
    expect(at("GB")).toMatchObject({
      leaveYear: null,
      entries: { "Annual leave": annual(28) },
    });
    expect(at("NL")).toMatchObject({
      leaveYear: null,
      entries: { "Annual leave": annual(20) },
    });
    expect(at("JP")).toMatchObject({
      leaveYear: { day: 1, month: 4 },
      entries: { "Annual leave": annual(10) },
    });
    expect(at("GT")).toMatchObject({
      leaveYear: null,
      entries: { "Time off in lieu": "withdrawn" },
    });
    expect(at("NL", acme)).toMatchObject({
      leaveYear: null,
      entries: {
        "Annual leave": annual(27),
        Sickness: {
          approval: false,
          backdating: 7,
          allowance: null,
          carryOver: noCarryOver,
        },
      },
    });
    for (const policy of [at("GB"), at("NL"), at("JP"), at("GT")]) {
      expect(Object.keys(policy!.entries)).toHaveLength(1);
    }
    expect(Object.keys(at("NL", acme)!.entries)).toHaveLength(2);
  });

  it("holds the Adjustments, made by an Administrator for this Leave year", async () => {
    const held = await adjustments();

    for (const { madeBy } of held) expect(madeBy.name).toBe("System");
    expect(held).toEqual([
      expect.objectContaining({
        worker: "Sanne Visser",
        type: "Annual leave",
        days: 3,
        reason: "Carried over from last year",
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

  it("holds Time off in every state, dated from today, with its counted days", async () => {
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

    expect(await timeOff()).toEqual([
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
        "2026-05-22",
        5,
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

  it("adds nothing when run again, or when Time holds any Type", async () => {
    const before = await counts();

    await seedRecords(owner, today);
    await seedRecords(owner, "2027-02-01");

    expect(await counts()).toEqual(before);
  });
});
