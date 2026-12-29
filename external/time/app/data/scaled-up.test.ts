// @vitest-environment node
import { testDb } from "@poc/db/testing";
import type { TimeEvent, WorkerRecord } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Country } from "@poc/ui/lib/countries";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import {
  noCarryOver,
  type PerLeaveYear,
  type TypeSettings,
} from "../lib/policies.ts";
import { workerYearOf } from "../lib/worker-year.server.ts";
import { contextOf } from "../test/render.tsx";
import { makeCarryOvers } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { receive } from "./receive.server.ts";
import { createTimeOffData } from "./time-off.server.ts";
import { createTimeData } from "./workers.server.ts";
import { createWorkingPatternsData } from "./working-patterns.server.ts";

// A Type that scales its Allowance up for more than full-time, as Germany's
// 20 days on five a week are 24 on six: set in a Policy, layered, and kept by
// the Carry-over its year closes with. Each case uses its own Country.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);
const patterns = createWorkingPatternsData(db, alice, publisher);
const today = "2026-06-15";

/** Mints a ULID-shaped id, none given twice. */
let ids = 0;
const idOf = (tag: string) =>
  `01KJ000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

/** Receives a Worker as Worker publishes them, or `was` again, changed. */
async function received(
  country: Country,
  overrides: Partial<WorkerRecord> = {},
  was?: WorkerRecord,
) {
  const worker: WorkerRecord = {
    id: idOf("W"),
    name: "Jonas Weber",
    role: "Engineer",
    location: "Somewhere",
    status: "Active",
    email: `jonas${ids}@example.com`,
    country,
    region: null,
    startDate: "2020-01-06",
    accountId: null,
    payGroupId: null,
    archived: false,
    updatedAt: "2026-06-05T10:00:00.000Z",
    updatedBy: alice,
    ...was,
    version: (ids += 1),
    ...overrides,
  };
  await receive(
    db,
    {
      source: "poc.worker",
      detailType: "Worker changed",
      detail: { id: idOf("E"), by: alice, worker },
    } as Parameters<typeof receive>[1],
    today,
  );
  return worker;
}

/** A Worker in `country` on `days` days a week, 8h each, all this year. */
async function working(country: Country, days: number) {
  const worker = await received(country);
  const added = await patterns.addPattern(
    {
      workerId: worker.id,
      from: "2026-01-01",
      weeks: 1,
      minutes: Array.from({ length: 7 }, (_, day) => (day < days ? 480 : 0)),
    },
    today,
  );
  if (!added.ok) throw new Error("The Working pattern was refused");
  return worker;
}

/** 20 days a Leave year, with `of` of its other settings. */
const annual = (of: Partial<PerLeaveYear> = {}): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: { per: "leaveYear", allowance: 20, carryOver: noCarryOver, ...of },
});

const typeNamed = async (name: string) => {
  const added = await policies.addType({ name, family: "leave" });
  if (!added.ok) throw new Error(`${name} was refused`);
  return added.value.id;
};

const policyAt = async (country: Country) => {
  const added = await policies.addPolicy({
    country,
    region: null,
    accountId: null,
  });
  if (!added.ok) throw new Error(`${country} was refused`);
  return added.value.id;
};

async function set(policyId: string, typeId: string, settings: TypeSettings) {
  const result = await policies.setPolicyType(
    policyId,
    typeId,
    settings,
    today,
  );
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result)}`);
}

/** What the Worker has of `typeId` in the Leave year `year`, as My time off reads it. */
async function entitled(
  workerId: string,
  typeId: string,
  year = 2026,
  on = today,
) {
  const { view } = await workerYearOf(
    contextOf(createTimeData(db), { policies, timeOff, today: on }),
    new Request(`http://time.test/my-time-off/${year}`),
    { workerId, year: String(year), path: "/my-time-off" },
  );
  return view.balances.find(
    (balance) => balance.year === year && balance.type.id === typeId,
  )?.entitlement;
}

const closingOf = async (workerId: string, typeId: string) =>
  (await readCarryOvers(db, [workerId])).find(
    (carryOver) => carryOver.typeId === typeId,
  );

describe("a Policy that scales an Allowance up above full-time", () => {
  it("gives Germany's 24 days on six a week and 12 on three, and stops at 20 once it's off", async () => {
    const typeId = await typeNamed("German annual leave");
    const germany = await policyAt("DE");
    await set(germany, typeId, annual({ scalesUp: true }));
    const six = await working("DE", 6);
    const three = await working("DE", 3);

    expect((await entitled(six.id, typeId))?.days).toBe(24);
    expect((await entitled(three.id, typeId))?.days).toBe(12);

    await set(germany, typeId, annual());
    expect((await entitled(six.id, typeId))?.days).toBe(20);
    expect((await entitled(three.id, typeId))?.days).toBe(12);
  });

  it("goes by hours a week in hours", async () => {
    const typeId = await typeNamed("Hourly annual leave");
    await set(
      await policyAt("AT"),
      typeId,
      annual({ unit: "hours", allowance: 160 * 60, scalesUp: true }),
    );
    // 48h of 40h: 160h × 1.2.
    const six = await working("AT", 6);
    expect((await entitled(six.id, typeId))?.days).toBe(192 * 60);
  });

  it("is taken from the layer above where a Policy leaves it, and may be turned off", async () => {
    const typeId = await typeNamed("Layered annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ scalesUp: true }));
    const denmark = await policyAt("DK");
    const { id } = await working("DK", 6);

    await set(denmark, typeId, annual({ allowance: 25 }));
    expect((await entitled(id, typeId))?.days).toBe(30);
    await set(denmark, typeId, annual({ allowance: 25, scalesUp: false }));
    expect((await entitled(id, typeId))?.days).toBe(25);
    // Not pro-rated here, so what's above means nothing.
    await set(denmark, typeId, annual({ allowance: 25, proRate: false }));
    expect((await entitled(id, typeId))?.days).toBe(25);
  });
});

describe("a Carry-over of a Leave year scaled up", () => {
  it("keeps it and its cap scaled, its History saying so, whatever its Policy becomes and when it's fixed again", async () => {
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const scaled = await typeNamed("Scaled leave");
    const capped = await typeNamed("Capped leave");
    const iceland = await policyAt("IS");
    const carries = {
      carryOver: { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: null }] },
    } satisfies Partial<PerLeaveYear>;
    await set(iceland, scaled, annual({ ...carries, scalesUp: true }));
    await set(iceland, capped, annual(carries));
    const six = await working("IS", 6);

    await makeCarryOvers(db, "2027-01-01");

    const made = (await closingOf(six.id, scaled))!;
    expect(made).toMatchObject({
      scalesUp: true,
      allowance: 20,
      leftOver: 24,
      days: 6,
    });
    const stopped = (await closingOf(six.id, capped))!;
    expect(stopped).toMatchObject({ leftOver: 20, days: 5 });
    expect(stopped).not.toHaveProperty("scalesUp");
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: made.id,
    });
    expect(changes[0]!.after).toMatchObject({ scalesUp: true });

    // Each Policy the other way round: neither closed year moves.
    await set(iceland, scaled, annual(carries));
    await set(iceland, capped, annual({ ...carries, scalesUp: true }));
    const later = "2027-01-10";
    expect((await entitled(six.id, scaled, 2026, later))?.days).toBe(24);
    expect((await entitled(six.id, capped, 2026, later))?.days).toBe(20);

    // Fixed again by what each stored, with a later Start date: 1 July to
    // 31 December is 184 days, so 24 × 184/365 = 12.1 and 20 × 184/365 = 10.1.
    await received("IS", { startDate: "2026-07-01" }, six);
    expect(await closingOf(six.id, scaled)).toMatchObject({
      leftOver: 12.5,
      days: 3.5,
    });
    expect(await closingOf(six.id, capped)).toMatchObject({
      leftOver: 10.5,
      days: 3,
    });
  });
});
