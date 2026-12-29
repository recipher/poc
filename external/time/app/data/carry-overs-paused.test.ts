// @vitest-environment node
import { SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { seededWorkers } from "../../db/seeded-workers.ts";
import type { DB } from "../../db/types.ts";
import type { CarryOverRule, TypeSettings } from "../lib/policies.ts";
import { requestsToDecideOf } from "../lib/requests-to-decide.server.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { setUpDay } from "../test/set-up-day.ts";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// Paused days outlast the Leave year (ADR 0097, ADR 0098): a closed
// year's Entitlement, and the Carry-over fixed from it, stay cut by them,
// rounded up to the half day, or in hours the minute. A Carry-over keeps
// the Paused by list it was fixed by, so fixing it again never reads
// today's Policy. Everyone's Leave year runs from 1 January under the
// Default Policy: 25 days of Annual leave and 12000 minutes of Flexi
// hours, each on monthly Accrual paused by Parental leave, each carrying
// all that's left for 3 months, and 10 Personal days upfront. Carry-overs
// out of 2026 are made on 5 January 2027. A whole June paused takes 25/12
// = 2.08 days, or 1000 minutes, off; a single day in June 25/360 = 0.07
// days, or 33.33 minutes.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const policies = createPoliciesData(db, alice, memoryPublisher());
const approver = createTimeOffData(db, alice, memoryPublisher());

const worker = (name: string) =>
  seededWorkers.find((worker) => worker.name === name)!;
/** Parental leave all June, recorded before the year is fixed. */
const mariana = worker("Mariana Quispe");
/** Parental leave on 1 June alone, recorded before the year is fixed. */
const aminata = worker("Aminata Diop");
/** Parental leave all June, recorded after the year is fixed. */
const sione = worker("Sione Taufa");
/** Parental leave all June, removed after the year is fixed. */
const lotte = worker("Lotte Peeters");
/** Parental leave all June, then Annual leave after today's Policy stops pausing. */
const tendai = worker("Tendai Moyo");
/** Parental leave all June, their Carry-over as one made before the list was stored. */
const luka = worker("Luka Kovačević");

const madeOn = "2027-01-05";
const today = "2027-01-11";

let annual: { id: string };
let flexi: { id: string };
let personal: { id: string };
let parental: { id: string };
let defaultPolicy: string;

const carryAll = (cap: number): CarryOverRule => ({
  tiers: [{ cap, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [],
});
const onAccrual = (
  more: { unit?: "hours"; allowance: number },
  pausedBy: readonly string[],
): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    ...more,
    carryOver: carryAll(more.allowance),
    accrual: "monthly",
    pausedBy,
  },
});

/** Sets the Default Policy's `typeId`, failing the case if refused. */
async function set(typeId: string, settings: TypeSettings) {
  const done = await policies.setPolicyType(
    defaultPolicy,
    typeId,
    settings,
    setUpDay,
  );
  if (!done.ok) throw new Error(`Refused: ${JSON.stringify(done)}`);
}

/** Records Time off for `who` of `typeId`, failing the case if refused. */
async function records(
  who: { id: string },
  typeId: string,
  firstDay: string,
  lastDay: string,
) {
  const added = await approver.addTimeOff(
    {
      workerId: who.id,
      typeId,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
    },
    today,
    { recording: true },
  );
  if (!added.ok) throw new Error(`Refused: ${JSON.stringify(added)}`);
  return added.value;
}

/** The Worker's Carry-over of `typeId` out of 2026. */
const carryOverOf = async (workerId: string, typeId: string) =>
  (await readCarryOvers(db, [workerId])).find(
    (carryOver) =>
      carryOver.typeId === typeId && carryOver.yearLastDay === "2026-12-31",
  )!;

/** The Changes to the Carry-over with `id`, oldest first. */
async function changesOf(id: string) {
  return (await readHistory(db, { record: "carry-over", id })).changes
    .slice()
    .reverse();
}

let lottesLeave: { id: string };

beforeAll(async () => {
  defaultPolicy = (await policies.defaultPolicy()).id;
  const add = async (name: string, family: "leave" | "absence") => {
    const added = await policies.addType({ name, family });
    if (!added.ok) throw new Error(`${name} was refused`);
    return added.value;
  };
  annual = await add("Annual leave", "leave");
  flexi = await add("Flexi hours", "leave");
  personal = await add("Personal days", "leave");
  parental = await add("Parental leave", "leave");
  await set(parental.id, {
    approval: false,
    backdating: "unlimited",
    counting: { per: "none" },
  });
  await set(annual.id, onAccrual({ allowance: 25 }, [parental.id]));
  await set(
    flexi.id,
    onAccrual({ unit: "hours", allowance: 12000 }, [parental.id]),
  );
  await set(personal.id, {
    approval: false,
    backdating: "unlimited",
    counting: { per: "leaveYear", allowance: 10, carryOver: carryAll(10) },
  });
  await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
    owner,
  );

  for (const who of [mariana, tendai, luka]) {
    await records(who, parental.id, "2026-06-01", "2026-06-30");
  }
  lottesLeave = await records(lotte, parental.id, "2026-06-01", "2026-06-30");
  await records(aminata, parental.id, "2026-06-01", "2026-06-01");

  await makeCarryOvers(db, madeOn);
});

describe("a Carry-over out of a Leave year with paused days", () => {
  it("is fixed from the Entitlement the paused days cut, rounded up to the half day", async () => {
    // 25 − 2.08 = 22.92, rounded up to 23, all of it carried.
    expect(await carryOverOf(mariana.id, annual.id)).toMatchObject({
      allowance: 25,
      leftOver: 23,
      days: 23,
    });
    // 25 − 0.07 = 24.93, rounded up to 25.
    expect(await carryOverOf(aminata.id, annual.id)).toMatchObject({
      leftOver: 25,
    });
  });

  it("is fixed in hours rounded up to the minute", async () => {
    expect(await carryOverOf(mariana.id, flexi.id)).toMatchObject({
      unit: "hours",
      leftOver: 11000,
      days: 11000,
    });
    // 12000 − 33.33 = 11966.67, rounded up to 11967.
    expect(await carryOverOf(aminata.id, flexi.id)).toMatchObject({
      leftOver: 11967,
      days: 11967,
    });
  });

  it("stores the Paused by list of a Type on monthly Accrual, and none of an upfront one", async () => {
    const carryOver = await carryOverOf(mariana.id, annual.id);
    expect(carryOver.pausedBy).toEqual([parental.id]);
    expect(await carryOverOf(mariana.id, personal.id)).not.toHaveProperty(
      "pausedBy",
    );
    expect((await changesOf(carryOver.id))[0]).toEqual(
      expect.objectContaining({
        kind: "added",
        after: expect.objectContaining({ pausedBy: [parental.id] }),
      }),
    );
  });

  it("is fixed again, cut, when Time off of a pausing Type is recorded after the year was fixed", async () => {
    const before = await carryOverOf(sione.id, annual.id);
    expect(before).toMatchObject({ leftOver: 25, days: 25 });

    await records(sione, parental.id, "2026-06-01", "2026-06-30");

    expect(await carryOverOf(sione.id, annual.id)).toEqual({
      ...before,
      leftOver: 23,
      days: 23,
    });
    expect(await carryOverOf(sione.id, flexi.id)).toMatchObject({
      leftOver: 11000,
    });
    expect((await changesOf(before.id)).at(-1)).toEqual(
      expect.objectContaining({
        kind: "edited",
        by: SYSTEM,
        reason: "Time off in the year changed",
        before: expect.objectContaining({ leftOver: 25 }),
        after: expect.objectContaining({ leftOver: 23 }),
      }),
    );
  });

  it("is fixed again, given the days back, when Time off of a pausing Type is removed", async () => {
    const before = await carryOverOf(lotte.id, annual.id);
    expect(before).toMatchObject({ leftOver: 23, days: 23 });

    const cancelled = await approver.cancelTimeOff(
      { id: lottesLeave.id, workerId: lotte.id },
      today,
    );
    expect(cancelled.ok).toBe(true);

    expect(await carryOverOf(lotte.id, annual.id)).toEqual({
      ...before,
      leftOver: 25,
      days: 25,
    });
  });

  it("is fixed again by the Paused by list it stored, never today's Policy", async () => {
    expect(await carryOverOf(tendai.id, annual.id)).toMatchObject({
      leftOver: 23,
    });
    await set(annual.id, onAccrual({ allowance: 25 }, []));

    // A day of Annual leave on Monday 7 December 2026.
    await records(tendai, annual.id, "2026-12-07", "2026-12-07");

    expect(await carryOverOf(tendai.id, annual.id)).toMatchObject({
      pausedBy: [parental.id],
      leftOver: 22,
      days: 22,
    });
    await set(annual.id, onAccrual({ allowance: 25 }, [parental.id]));
  });

  it("reads one made before Carry-overs stored the list as paused by none", async () => {
    const { id } = await carryOverOf(luka.id, annual.id);
    // As the migration leaves one made before it.
    await owner
      .updateTable("carryOvers")
      .set({ pausedBy: [] })
      .where("id", "=", id)
      .execute();
    expect(await carryOverOf(luka.id, annual.id)).not.toHaveProperty(
      "pausedBy",
    );

    // Fixed again: the whole 25, less a day of Annual leave.
    await records(luka, annual.id, "2026-12-07", "2026-12-07");

    expect(await carryOverOf(luka.id, annual.id)).toMatchObject({
      leftOver: 24,
      days: 24,
    });
  });
});

describe("a closed Leave year with paused days, once today's Policy pauses nothing", () => {
  // Employed since 2020, in a Country with no Holidays. Parental leave all
  // June 2026 leaves 23 of their 25 days of Annual leave. Then no Type is
  // paused by any, and Annual leave needs approval.
  const asking = {
    id: "01KH0000000000000000WP0001",
    name: "Asking Worker",
    email: "asking@example.com",
  };
  const patterned = {
    id: "01KH0000000000000000WP0002",
    name: "Patterned Worker",
    email: "patterned@example.com",
  };

  beforeAll(async () => {
    await owner
      .insertInto("workerCopies")
      .values(
        [asking, patterned].map((who) => ({
          ...who,
          role: "Apprentice",
          status: "Active",
          location: "Nukuʻalofa",
          country: "TO" as const,
          region: null,
          startDate: "2020-01-06",
          accountId: null,
          payGroupId: null,
          archived: false,
          version: 1,
        })),
      )
      .execute();
    for (const who of [asking, patterned]) {
      await records(who, parental.id, "2026-06-01", "2026-06-30");
    }
    await makeCarryOvers(db, madeOn);
    await set(flexi.id, onAccrual({ unit: "hours", allowance: 12000 }, []));
    await set(annual.id, {
      ...onAccrual({ allowance: 25 }, []),
      approval: true,
    });
  });

  it("is judged by its stored list on the card of a request in it", async () => {
    expect(await carryOverOf(asking.id, annual.id)).toMatchObject({
      pausedBy: [parental.id],
      leftOver: 23,
    });
    // 24 days asked for, of the 23.
    const asked = await approver.addTimeOff(
      {
        workerId: asking.id,
        typeId: annual.id,
        firstDay: "2026-11-02",
        lastDay: "2026-12-03",
        startsAfternoon: false,
        endsMorning: false,
      },
      today,
    );
    expect(asked).toMatchObject({
      ok: true,
      value: { state: "requested", days: 24 },
    });

    const context = contextOf(createTimeData(db), {
      policies,
      timeOff: approver,
      today,
    });
    const year = await workerYearOf(
      context,
      new Request("http://time.test/team/x/time-off/2026"),
      { workerId: asking.id, year: "2026", path: "/team/x/time-off" },
    );
    // As the Balance beside the card has it.
    expect(
      year.view.balances.find(
        ({ type, bounds }) =>
          type.id === annual.id && bounds.start === "2026-01-01",
      ),
    ).toMatchObject({ entitlement: { days: 23 }, awaiting: 24, left: -1 });

    const [request] = await requestsToDecideOf(context, year);

    expect(request).toMatchObject({
      approving: {
        agrees: [{ line: "That’s 1 day more Annual leave than is left." }],
        left: ["Left: 23 days → 1 day over"],
      },
      warnings: ["deficit"],
    });
  });

  it("is judged by its stored list in the preview of a Working pattern reaching it, as saving it fixes it", async () => {
    const patterns = createWorkingPatternsData(db, alice, memoryPublisher());
    // Four days of five from 1 July.
    const pattern = {
      workerId: patterned.id,
      from: "2026-07-01",
      weeks: 1,
      minutes: [480, 480, 480, 480, 0, 0, 0],
    };
    const preview = await patterns.previewChange(
      { intent: "add", ...pattern },
      today,
    );
    const saved = await patterns.addPattern(pattern, today);
    expect(saved.ok).toBe(true);
    // 25 × (181 + 184 × 0.8) / 365, up to 22.5, − 2.08, rounded up.
    expect(await carryOverOf(patterned.id, annual.id)).toMatchObject({
      leftOver: 20.5,
    });

    if (!preview.ok) throw new Error(`Refused: ${JSON.stringify(preview)}`);
    expect(
      preview.value.balances.find(
        ({ typeId, bounds }) =>
          typeId === annual.id && bounds.start === "2026-01-01",
      ),
    ).toMatchObject({
      before: { entitlement: 23, left: 23 },
      after: { entitlement: 20.5, left: 20.5 },
    });
  });
});
