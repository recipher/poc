// @vitest-environment node
import { sql } from "kysely";
import { describe, expect, it } from "vitest";

import { seededAccount } from "../../db/seeded-accounts.ts";
import { noCarryOver, type TypeSettings } from "../lib/policies.ts";
import { toolFixtures, type Worker } from "../test/tool-fixtures.ts";

// A Region Policy, or an Account's for a Region (ADR 0121), that brings a
// Type into calendar days (ADR 0119): its preview and its Recount reach the
// Workers it's a layer of, and nobody else in the Country. In Tonga, which
// Time holds no Holidays for.

const { owner, policies, approver, offered, aWorker, added } =
  await toolFixtures();
const today = "2026-06-15";
const region = "TO-04";
const accountId = seededAccount("Acme Construction");

const perYear = (unit: "days" | "calendarDays"): TypeSettings => ({
  approval: false,
  backdating: "unlimited",
  counting: { per: "leaveYear", unit, allowance: 3, carryOver: noCarryOver },
});
const entry = perYear("calendarDays");

/** A Worker in Tonga, in `region` and on `accountId`, where given. */
async function workerIn(at: {
  region: string | null;
  accountId: string | null;
}) {
  const worker = await aWorker();
  await sql`update worker_copies set region = ${at.region}, account_id = ${at.accountId} where id = ${worker.id}`.execute(
    owner,
  );
  return worker;
}

/** Workers in the Region and out of it, on the Account and on none. */
const workers = {
  inRegion: await workerIn({ region, accountId: null }),
  inRegionOnAccount: await workerIn({ region, accountId }),
  inAnotherOnAccount: await workerIn({ region: "TO-05", accountId }),
  inNone: await workerIn({ region: null, accountId: null }),
};

/** A Type in Working days, with `dates` off of it for each Worker. */
async function takenByAll(
  name: string,
  dates: { firstDay: string; lastDay: string },
) {
  const { id: typeId } = await offered(name, "leave", perYear("days"));
  const taken: { worker: Worker; id: string }[] = [];
  for (const worker of Object.values(workers)) {
    const { id } = await added(worker, { typeId, ...dates }, today);
    taken.push({ worker, id });
  }
  /** How many days each Worker's counts now, and why it last changed. */
  const counted = async () => {
    const read = async ({ worker, id }: (typeof taken)[number]) => {
      const { timeOff, history } = (await approver.ownTimeOff(
        worker.id,
        id,
        today,
      ))!;
      return [timeOff.days, history.length > 1 ? history[0]!.reason : null];
    };
    return Promise.all(taken.map(read));
  };
  return { typeId, taken, counted };
}

const asItWas = [2, null];
const again = [4, "Unit changed"];

describe.each([
  {
    of: "a Region Policy",
    layer: { country: "TO", region, accountId: null },
    // Friday to Monday, as the other's are.
    dates: { firstDay: "2026-08-07", lastDay: "2026-08-10" },
    ended: { firstDay: "2024-08-09", lastDay: "2024-08-12" },
    reached: [workers.inRegion, workers.inRegionOnAccount],
    counts: [again, again, asItWas, asItWas],
  },
  {
    of: "an Account's Policy for a Region",
    layer: { country: "TO", region, accountId },
    dates: { firstDay: "2026-09-04", lastDay: "2026-09-07" },
    ended: { firstDay: "2024-09-06", lastDay: "2024-09-09" },
    reached: [workers.inRegionOnAccount],
    counts: [asItWas, again, asItWas, asItWas],
  },
] as const)(
  "$of switched to calendar days",
  ({ of, layer, dates, ...expected }) => {
    it("previews and counts again its own Workers' Time off alone", async () => {
      const { typeId, counted } = await takenByAll(`Switched by ${of}`, dates);
      const effect = {
        workers: expected.reached.length,
        below: expected.reached.map(({ name }) => name),
      };
      const at = () =>
        policies.policyAt(layer.country, layer.accountId, layer.region);
      const preview = () =>
        policies.switchEffect(layer, { typeId, entry }, today);

      // Before it's added, and once it's in use.
      expect(await at()).toBeUndefined();
      expect(await preview()).toEqual(effect);
      expect(await at()).toBeUndefined();
      // As a whole Policy set up in one go too.
      const setup = {
        leaveYear: null,
        holidays: null,
        timesheet: null,
        entries: { [typeId]: entry },
        inheritedUnits: {},
      };
      expect(await policies.setupEffect(layer, setup, today)).toEqual({
        ...effect,
        typeIds: [typeId],
      });
      expect(await at()).toBeUndefined();
      const policy = await policies.addPolicy(
        layer.country,
        layer.accountId,
        layer.region,
      );
      if (!policy.ok) throw new Error("The Policy was refused");
      expect(await preview()).toEqual(effect);
      expect(await counted()).toEqual([asItWas, asItWas, asItWas, asItWas]);

      const set = await policies.setPolicyType(
        policy.value.id,
        typeId,
        entry,
        today,
      );
      expect(set).toMatchObject({ ok: true });
      expect(await counted()).toEqual(expected.counts);
    });

    it("leaves a Leave year that has ended as it was, keeping what it counted in for its own Workers alone", async () => {
      const { typeId, taken, counted } = await takenByAll(
        `Ended before ${of}’s switch`,
        expected.ended,
      );
      const policy = await policies.addPolicy(
        layer.country,
        layer.accountId,
        layer.region,
      );
      if (!policy.ok) throw new Error("The Policy was refused");
      expect(
        await policies.setPolicyType(policy.value.id, typeId, entry, today),
      ).toMatchObject({ ok: true });

      expect(await counted()).toEqual(taken.map(() => asItWas));
      const kept = await owner
        .selectFrom("countedUntil")
        .select(["workerId", "unit"])
        .where("typeId", "=", typeId)
        .execute();
      expect(new Set(kept.map(({ workerId }) => workerId))).toEqual(
        new Set(expected.reached.map(({ id }) => id)),
      );
      expect(kept.every(({ unit }) => unit === "days")).toBe(true);
    });
  },
);
