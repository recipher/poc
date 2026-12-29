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

// A Type that gives joiners the whole first Leave year, as Sweden's and
// Norway's 25 days are: set in a Policy, layered, and kept by the Carry-over
// its year closes with. Each case uses its own Country.

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const publisher = memoryPublisher<TimeEvent>();
const policies = createPoliciesData(db, alice, publisher);
const timeOff = createTimeOffData(db, alice, publisher);
const today = "2026-06-15";

/** Mints a ULID-shaped id, none given twice. */
let ids = 0;
const idOf = (tag: string) =>
  `01KH000000000000000000${tag}${String((ids += 1)).padStart(3, "0")}`;

/** Receives a Worker as Worker publishes them, or `was` again, changed. */
async function received(
  country: Country,
  overrides: Partial<WorkerRecord> = {},
  was?: WorkerRecord,
) {
  const worker: WorkerRecord = {
    id: idOf("W"),
    name: "Astrid Lind",
    role: "Engineer",
    location: "Somewhere",
    status: "Active",
    email: `astrid${ids}@example.com`,
    country,
    region: null,
    startDate: "2026-05-04",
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

/** 25 days a Leave year, with `of` of its other settings. */
const annual = (of: Partial<PerLeaveYear> = {}): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver, ...of },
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

describe("a Policy that gives joiners the whole first Leave year", () => {
  it("gives someone joining Sweden's in May all 25 days, and a share once it's off", async () => {
    const typeId = await typeNamed("Swedish annual leave");
    const sweden = await policyAt("SE");
    await set(sweden, typeId, annual({ wholeFirstYear: true }));
    const { id } = await received("SE");

    expect(await entitled(id, typeId)).toMatchObject({
      days: 25,
      wholeFrom: "2026-05-04",
    });

    await set(sweden, typeId, annual());
    // 4 May to 31 December is 242 days: 25 × 242/365 = 16.6.
    expect((await entitled(id, typeId))?.days).toBe(17);
  });

  it("does so in calendar days too, a Leaving date still cutting it", async () => {
    const typeId = await typeNamed("Norwegian annual leave");
    await set(
      await policyAt("NO"),
      typeId,
      annual({ unit: "calendarDays", allowance: 30, wholeFirstYear: true }),
    );

    const joiner = await received("NO");
    const leaver = await received("NO", { leavingDate: "2026-09-30" });
    expect((await entitled(joiner.id, typeId))?.days).toBe(30);
    // 1 January to 30 September is 273 days: 30 × 273/365 = 22.4.
    expect((await entitled(leaver.id, typeId))?.days).toBe(23);
  });

  it("is taken from the layer above where a Policy leaves it, and may be turned off", async () => {
    const typeId = await typeNamed("Layered annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ wholeFirstYear: true }));
    const denmark = await policyAt("DK");
    const { id } = await received("DK");

    await set(denmark, typeId, annual({ allowance: 28 }));
    expect((await entitled(id, typeId))?.days).toBe(28);

    await set(
      denmark,
      typeId,
      annual({ allowance: 28, wholeFirstYear: false }),
    );
    // 28 × 242/365 = 18.6.
    expect((await entitled(id, typeId))?.days).toBe(19);

    // Earned monthly here, so what's above doesn't apply.
    await set(denmark, typeId, annual({ allowance: 28, accrual: "monthly" }));
    const monthly = await entitled(id, typeId);
    expect(monthly?.days).toBe(19);
    expect(monthly?.wholeFrom).toBeUndefined();
  });

  it("is refused where the layers above earn it monthly", async () => {
    const typeId = await typeNamed("Monthly annual leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    const finland = await policyAt("FI");

    expect(
      await policies.setPolicyType(
        finland,
        typeId,
        annual({ wholeFirstYear: true }),
        today,
      ),
    ).toEqual({ ok: false, failure: "wholeFirstYearMonthly" });
    await set(
      finland,
      typeId,
      annual({ wholeFirstYear: true, accrual: "upfront" }),
    );
    expect(
      await policies.setPolicyType(
        finland,
        typeId,
        annual({ wholeFirstYear: true, accrual: "monthly" }),
        today,
      ),
    ).toEqual({ ok: false, failure: "wholeFirstYearMonthly" });
  });

  it("means nothing once the layer above makes it monthly", async () => {
    const typeId = await typeNamed("Later monthly leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual());
    const latvia = await policyAt("LV");
    await set(latvia, typeId, annual({ wholeFirstYear: true }));
    const { id } = await received("LV");
    expect((await entitled(id, typeId))?.days).toBe(25);

    await set(byDefault, typeId, annual({ accrual: "monthly" }));
    expect((await entitled(id, typeId))?.days).toBe(17);

    // Its Steps, saved with the rest as it stands, are still taken.
    const stepped = {
      wholeFirstYear: true,
      steps: { countFrom: "reachedIn", list: [{ months: 60, allowance: 28 }] },
    } as const;
    await set(latvia, typeId, annual(stepped));
    await set(byDefault, typeId, annual());
    expect((await entitled(id, typeId))?.days).toBe(25);
  });

  it("passes through a layer that earns it monthly, as pro-rating does", async () => {
    const typeId = await typeNamed("Passed-on leave");
    const { id: byDefault } = await policies.defaultPolicy();
    await set(byDefault, typeId, annual({ wholeFirstYear: true }));
    await set(await policyAt("EE"), typeId, annual({ accrual: "monthly" }));
    const { rows } = await sql<{ id: string }>`
      select id from account_copies limit 1
    `.execute(owner);
    const accountId = rows[0]!.id;
    const added = await policies.addPolicy({
      country: "EE",
      region: null,
      accountId,
    });
    if (!added.ok) throw new Error("The Account Policy was refused");
    await set(added.value.id, typeId, annual({ accrual: "upfront" }));

    const other = await received("EE");
    const theirs = await received("EE", { accountId });
    expect((await entitled(other.id, typeId))?.days).toBe(17);
    expect((await entitled(theirs.id, typeId))?.days).toBe(25);
  });
});

describe("a Carry-over of a Leave year given whole", () => {
  it("keeps the year whole, its History saying so, whatever its Policy becomes and when the Start date is corrected", async () => {
    await sql`update carry_over_go_live set go_live = '2026-12-01'`.execute(
      owner,
    );
    const whole = await typeNamed("Whole-year leave");
    const shared = await typeNamed("Shared-year leave");
    const iceland = await policyAt("IS");
    const carries = {
      carryOver: { ...noCarryOver, tiers: [{ cap: 20, expiryMonths: null }] },
    } satisfies Partial<PerLeaveYear>;
    await set(iceland, whole, annual({ ...carries, wholeFirstYear: true }));
    await set(iceland, shared, annual(carries));
    const joiner = await received("IS");

    await makeCarryOvers(db, "2027-01-01");

    const made = (await closingOf(joiner.id, whole))!;
    // The cap whole too, as the Allowance is.
    expect(made).toMatchObject({
      wholeFirstYear: true,
      allowance: 25,
      leftOver: 25,
      days: 20,
    });
    // 25 × 242/365 = 16.6, and 20 × 242/365 = 13.3.
    const cut = (await closingOf(joiner.id, shared))!;
    expect(cut).toMatchObject({ leftOver: 17, days: 13.5 });
    expect(cut).not.toHaveProperty("wholeFirstYear");
    const { changes } = await readHistory(db, {
      record: "carry-over",
      id: made.id,
    });
    expect(changes[0]!.after).toMatchObject({ wholeFirstYear: true });

    // Each Policy the other way round: neither closed year moves.
    await set(iceland, whole, annual(carries));
    await set(iceland, shared, annual({ ...carries, wholeFirstYear: true }));
    const later = "2027-01-10";
    expect((await entitled(joiner.id, whole, 2026, later))?.days).toBe(25);
    expect((await entitled(joiner.id, shared, 2026, later))?.days).toBe(17);

    // Fixed again by what each stored, with a later Start date.
    await received("IS", { startDate: "2026-07-01" }, joiner);
    expect(await closingOf(joiner.id, whole)).toMatchObject({
      leftOver: 25,
      days: 20,
    });
    // 1 July to 31 December is 184 days: 25 × 184/365 = 12.6.
    expect(await closingOf(joiner.id, shared)).toMatchObject({ leftOver: 13 });
  });
});
