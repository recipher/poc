import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type CountingEffect,
  type CountingEffects,
  type CountingWay,
  startsRolling,
  stopsRolling,
} from "../lib/counting-change.ts";
import {
  depthOf,
  type LayerAddress,
  type PolicyLayer,
  resolveLeaveYear,
  resolveType,
  stackOf,
} from "../lib/effective-policy.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import { occasionFiguresOf } from "../lib/occasion-figures.ts";
import { occasionUnits, unitOf } from "../lib/policies.ts";
import { standingStates } from "../lib/time-off.ts";
import {
  type WorkerUnderPolicy,
  workersUnder,
} from "./affected-workers.server.ts";
import { leaveYearsBy, readClosedYears } from "./closed-years.server.ts";
import { readPatterns } from "./held-patterns.server.ts";
import { readOccasions } from "./occasions.server.ts";
import { openSince } from "./standing-time-off.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { readYearlyAdditionsHere } from "./yearly-additions.server.ts";

interface Turned {
  worker: WorkerUnderPolicy;
  before: CountingWay;
  after: CountingWay | undefined;
}

function wayIn(
  stack: readonly PolicyLayer[],
  typeId: string,
): CountingWay | undefined {
  const settings = resolveType(stack, typeId)?.settings;
  if (!settings) return undefined;
  const { counting } = settings;
  return {
    per: counting.per,
    unit: unitOf(settings),
    ...(counting.per === "rolling" && { runs: counting.runs }),
  };
}

const closesOccasions = ({ before, after }: Turned) =>
  before.per === "occasion" && after?.per !== "occasion";

const stopsCounting = ({ before, after }: Turned) =>
  after?.per === "occasion" &&
  (before.per === "leaveYear" || before.per === "rolling");

const rollsLeave = ({ before, after }: Turned) => startsRolling(before, after);

const stopsAdjustments = ({ before, after }: Turned) =>
  before.per === "leaveYear" &&
  (after?.per === "occasion" || after?.per === "rolling");

const stopsDated = ({ before, after }: Turned) => stopsRolling(before, after);

const keepsUnits = ({ before, after }: Turned) =>
  before.per === "occasion" &&
  after?.per === "occasion" &&
  before.unit !== after.unit;

async function occasionsHeld(
  db: Kysely<DB>,
  workers: readonly WorkerUnderPolicy[],
  typeId: string,
  today: string,
) {
  const holders = new Set(
    (
      await db
        .selectFrom("occasions")
        .select("workerId")
        .distinct()
        .where("typeId", "=", typeId)
        .execute()
    ).map(({ workerId }) => workerId),
  );
  const theirs = workers.filter(({ id }) => holders.has(id));
  const patterns = await readPatterns(
    db,
    theirs.map(({ id }) => id),
  );
  const each = await Promise.all(
    theirs.map(async ({ id, startDate }) => {
      const occasions = await readOccasions(
        db,
        id,
        today,
        await openSince(db, id, today),
      );
      const by = {
        startDate,
        patterns: patterns.filter(({ workerId }) => workerId === id),
        today,
      };
      return occasions
        .filter((one) => one.typeId === typeId && one.standing.length > 0)
        .map((one) => {
          const { left, unit } = occasionFiguresOf(one, by);
          return { workerId: id, someLeft: left === null || left > 0, unit };
        });
    }),
  );
  return each.flat();
}

const anyOf = (workers: readonly WorkerUnderPolicy[]) =>
  sql<string>`any(${workers.map(({ id }) => id)}::text[])`;

/** The ids of `workers` with Standing Time off of a Type and no Occasion or Arrival. */
async function withoutOccasion(
  db: Kysely<DB>,
  workers: readonly WorkerUnderPolicy[],
  typeId: string,
) {
  const rows = await db
    .selectFrom("timeOff")
    .select("workerId")
    .distinct()
    .where("typeId", "=", typeId)
    .where("state", "in", standingStates)
    .where("arrivalId", "is", null)
    .where("occasionId", "is", null)
    .where("workerId", "=", anyOf(workers))
    .execute();
  return rows.map(({ workerId }) => workerId);
}

/**
 * Whose each Adjustment of a Type is, among `workers`: those to a Leave
 * year, or in `rollingAdjustments`, to a Rolling period.
 */
async function adjustmentsHeld(
  db: Kysely<DB>,
  table: "adjustments" | "rollingAdjustments",
  workers: readonly WorkerUnderPolicy[],
  typeId: string,
) {
  const rows = await db
    .selectFrom(table)
    .select("workerId")
    .where("typeId", "=", typeId)
    .where("workerId", "=", anyOf(workers))
    .execute();
  return rows.map(({ workerId }) => workerId);
}

/**
 * Whose each Yearly addition to a Type is, among `workers`, of those that may
 * count in a Leave year that hasn't ended by `today`.
 */
async function yearlyAdditionsHeld(
  db: Kysely<DB>,
  policies: readonly PolicyLayer[],
  workers: readonly WorkerUnderPolicy[],
  typeId: string,
  today: string,
) {
  const ids = workers.map(({ id }) => id);
  const [additions, closed] = await Promise.all([
    readYearlyAdditionsHere(db, ids),
    readClosedYears(db, ids),
  ]);
  const thisYearOf = new Map(
    workers.map((worker) => {
      const { leaveYear } = resolveLeaveYear(stackOf(policies, worker));
      const leaveYears = leaveYearsBy(closed, worker, leaveYear);
      return [worker.id, leaveYearHolding(leaveYears, today).bounds];
    }),
  );
  return additions.flatMap(({ workerId, lastYearStart, ...addition }) =>
    addition.typeId === typeId &&
    (lastYearStart === null || lastYearStart >= thisYearOf.get(workerId)!.start)
      ? [workerId]
      : [],
  );
}

/**
 * What it would do on `today` to have the Policy at `layer`, in use or yet
 * to be added, count the Type with `typeId` as `way` says (`set`), hand it
 * back to the layers above (`clear`), or withdraw it (`withdraw`): each in
 * numbers among the Workers in use it reaches, those a layer below
 * says otherwise for aside. Only where per Occasion is on either side
 * of the change, or it starts or stops Rolling periods, or runs them the
 * other way.
 */
export async function countingEffects(
  db: Kysely<DB>,
  layer: LayerAddress<Country | null>,
  { typeId, ...way }: CountingWay & { typeId: string },
  today: string,
): Promise<CountingEffects> {
  const [policies, workers] = await Promise.all([
    readPoliciesInUse(db, layer.country ?? undefined),
    workersUnder(db, layer, { inUse: true }),
  ]);
  const depth = depthOf(layer);
  const reached = workers.flatMap((worker) => {
    const stack = stackOf(policies, worker);
    const saysOtherwise = stack.some(
      (below) => depthOf(below) > depth && below.entries[typeId],
    );
    const before = wayIn(stack, typeId);
    if (saysOtherwise || !before) return [];
    const above = stack.filter((one) => depthOf(one) < depth);
    return [{ worker, before, handedBack: wayIn(above, typeId) }];
  });
  const changes = {
    set: reached.map((one) => ({ ...one, after: way })),
    clear: reached.map((one) => ({ ...one, after: one.handedBack })),
    withdraw: reached.map((one) => ({ ...one, after: undefined })),
  } satisfies Record<keyof CountingEffects, Turned[]>;

  /** The Workers any of the three changes touches as `how` says. */
  const touched = (how: (turned: Turned) => boolean) => [
    ...new Map(
      Object.values(changes)
        .flat()
        .filter(how)
        .map(({ worker }) => [worker.id, worker]),
    ).values(),
  ];
  const read = async <T>(
    how: (turned: Turned) => boolean,
    from: (workers: WorkerUnderPolicy[]) => Promise<T[]>,
  ) => {
    const workers = touched(how);
    return workers.length === 0 ? [] : from(workers);
  };
  const [occasions, withNone, yearly, additions, dated] = await Promise.all([
    read(
      (turned) => closesOccasions(turned) || keepsUnits(turned),
      (workers) => occasionsHeld(db, workers, typeId, today),
    ),
    read(
      (turned) => stopsCounting(turned) || rollsLeave(turned),
      (workers) => withoutOccasion(db, workers, typeId),
    ),
    read(stopsAdjustments, (workers) =>
      adjustmentsHeld(db, "adjustments", workers, typeId),
    ),
    read(stopsAdjustments, (workers) =>
      yearlyAdditionsHeld(db, policies, workers, typeId, today),
    ),
    read(stopsDated, (workers) =>
      adjustmentsHeld(db, "rollingAdjustments", workers, typeId),
    ),
  ]);

  const effectOf = (turned: readonly Turned[]): CountingEffect => {
    const among = (how: (turned: Turned) => boolean) => {
      const ids = new Set(turned.filter(how).map(({ worker }) => worker.id));
      return (workerId: string) => ids.has(workerId);
    };
    const closed = among(closesOccasions);
    const turnedTo = new Map(
      turned
        .filter(keepsUnits)
        .map(({ worker, after }) => [worker.id, after?.unit]),
    );
    const keptUnits = new Set(
      occasions
        // One already in the unit the Type is changed to says nothing.
        .filter(
          ({ workerId, unit }) =>
            turnedTo.has(workerId) && turnedTo.get(workerId) !== unit,
        )
        .map(({ unit }) => unit),
    );
    return {
      noMore: new Set(
        occasions
          .filter(({ workerId, someLeft }) => someLeft && closed(workerId))
          .map(({ workerId }) => workerId),
      ).size,
      uncounted: withNone.filter(among(stopsCounting)).length,
      rolled: withNone.filter(among(rollsLeave)).length,
      yearlyAdditions: additions.filter(among(stopsAdjustments)).length,
      adjustments:
        yearly.filter(among(stopsAdjustments)).length +
        dated.filter(among(stopsDated)).length,
      keptUnits: occasionUnits.filter((unit) => keptUnits.has(unit)),
    };
  };
  return {
    set: effectOf(changes.set),
    clear: effectOf(changes.clear),
    withdraw: effectOf(changes.withdraw),
  };
}
