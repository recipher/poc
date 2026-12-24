// What a change to how a Policy counts a Type would do to what's already
// there (ADR 0103), worked out before it's saved and writing nothing.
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
  type PolicyLayer,
  resolveType,
  stackOf,
  type StackWorker,
} from "../lib/effective-policy.ts";
import { occasionFiguresOf } from "../lib/occasion-figures.ts";
import { occasionUnits, unitOf } from "../lib/policies.ts";
import { standingStates } from "../lib/time-off.ts";
import { readPatterns } from "./held-patterns.server.ts";
import { readOccasions } from "./occasions.server.ts";
import { openSince } from "./open-absence.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import type { Policy } from "./policies-data.ts";

/** A Worker in use a Policy is a layer of. */
type WorkerUnderLayer = StackWorker & { id: string; startDate: string };

/** How a Type counts for a Worker before a change and after it. */
interface Turned {
  worker: WorkerUnderLayer;
  before: CountingWay;
  /** None where the Type is no longer offered. */
  after: CountingWay | undefined;
}

/** How far down a stack a layer is: the Default, a Country's, an Account's. */
const depthOf = ({
  country,
  accountId,
}: Pick<Policy, "country" | "accountId">) =>
  country === null ? 0 : accountId === null ? 1 : 2;

/** How `stack` counts the Type with `typeId`, or nothing where it isn't offered. */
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

/** Whether a change stops Occasions taking any more. */
const closesOccasions = ({ before, after }: Turned) =>
  before.per === "occasion" && after?.per !== "occasion";

/**
 * Whether a change leaves Time off with no Occasion counting against
 * nothing, where it did count.
 */
const stopsCounting = ({ before, after }: Turned) =>
  after?.per === "occasion" &&
  (before.per === "leaveYear" || before.per === "rolling");

/** Whether a change has Rolling periods count leave already there. */
const rollsLeave = ({ before, after }: Turned) => startsRolling(before, after);

/** Whether a change stops a Leave year's Adjustments counting. */
const stopsAdjustments = ({ before, after }: Turned) =>
  before.per === "leaveYear" &&
  (after?.per === "occasion" || after?.per === "rolling");

/** Whether a change stops a Rolling period's Adjustments counting. */
const stopsDated = ({ before, after }: Turned) => stopsRolling(before, after);

/** Whether a change of unit leaves Occasions in the one they fixed. */
const keepsUnits = ({ before, after }: Turned) =>
  before.per === "occasion" &&
  after?.per === "occasion" &&
  before.unit !== after.unit;

/** The Workers in use, Archived ones aside, `layer` is a layer of. */
const workersUnder = (
  db: Kysely<DB>,
  { country, accountId }: Pick<Policy, "country" | "accountId">,
): Promise<WorkerUnderLayer[]> =>
  db
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => [
      "workerCopies.id",
      "workerCopies.country",
      "workerCopies.accountId",
      "workerCopies.startDate",
      eb.fn
        .coalesce("accountCopies.archived", eb.val(false))
        .as("accountArchived"),
    ])
    .where("workerCopies.archived", "=", false)
    .$if(country !== null, (qb) =>
      qb.where("workerCopies.country", "=", country as Country),
    )
    .$if(accountId !== null, (qb) =>
      qb
        .where("workerCopies.accountId", "=", accountId)
        .where("accountCopies.archived", "=", false),
    )
    .execute();

/**
 * What each of `workers` has for an Occasion of the Type with `typeId`
 * with Standing Time off, on `today`: whether it has some left, no fixed
 * amount included, and its unit.
 */
async function occasionsHeld(
  db: Kysely<DB>,
  workers: readonly WorkerUnderLayer[],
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

/** The ids of `workers`, as a query's `any(…)`. */
const anyOf = (workers: readonly WorkerUnderLayer[]) =>
  sql<string>`any(${workers.map(({ id }) => id)}::text[])`;

/** The ids of `workers` with Standing Time off of a Type and no Occasion or Arrival. */
async function withoutOccasion(
  db: Kysely<DB>,
  workers: readonly WorkerUnderLayer[],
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
  workers: readonly WorkerUnderLayer[],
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
 * What it would do on `today` to have the Policy at `layer`, in use or yet
 * to be added, count the Type with `typeId` as `way` says (`set`), hand it
 * back to the layers above (`clear`), or withdraw it (`withdraw`): each in
 * numbers among the Workers in use it reaches, those whose own Account's
 * Policy says otherwise aside. Only where per Occasion is on either side
 * of the change, or it starts or stops Rolling periods, or runs them the
 * other way.
 */
export async function countingEffects(
  db: Kysely<DB>,
  layer: Pick<Policy, "country" | "accountId">,
  { typeId, ...way }: CountingWay & { typeId: string },
  today: string,
): Promise<CountingEffects> {
  const [policies, workers] = await Promise.all([
    readPoliciesInUse(db, layer.country ?? undefined),
    workersUnder(db, layer),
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
    from: (workers: WorkerUnderLayer[]) => Promise<T[]>,
  ) => {
    const workers = touched(how);
    return workers.length === 0 ? [] : from(workers);
  };
  const [occasions, withNone, yearly, dated] = await Promise.all([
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
