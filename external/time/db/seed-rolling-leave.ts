import { SYSTEM, type Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import { createEntitlementsData } from "../app/data/entitlements.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { createWorkingPatternsData } from "../app/data/working-patterns.server.ts";
import { addDays } from "../app/lib/days.ts";
import type { DayUnit, TypeSettings } from "../app/lib/policies.ts";
import type { RollingRuns } from "../app/lib/rolling-setting.ts";
import type { TimeOffSpan } from "../app/lib/time-off.ts";
import { mondayOf } from "../app/lib/timesheet.ts";
import { seededAccount } from "./seeded-accounts.ts";
import {
  leaveTypesNamed,
  type SeededPolicy,
  writeOnSeededPolicies,
} from "./seed-policies.ts";
import {
  dateCarryOverChanges,
  seededUser,
  seedingInOne,
  skipped,
  timeOffWriting,
} from "./seed-writing.ts";
import type { DB } from "./types.ts";

/**
 * Leave in a Rolling period (ADR 0103) off production, so `qa` and
 * Isolation show each of its states by Impersonating: the United Kingdom's,
 * the Netherlands' and the United States' Types on their Policies, New
 * York's on Cobalt Facilities' in the United States, as no Policy is a
 * state's, and the leave of six Workers (the README's table). Written once,
 * under a guard of its own, only while no Policy counts a Type per Rolling
 * period and Time holds no Adjustment to one, so a stage seeded before it
 * gets it on the deploy that adds it. Like `seedRecords`, it sends nothing
 * and leaves out what a stage's Copies refuse.
 *
 * It goes last, onto Policies the parts before it made, by
 * `writeOnSeededPolicies`' rule, as leave for an Occasion does.
 */
export async function seedRollingLeave(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, noRollingLeaveYet, async (db, publisher) => {
    await writeRollingLeave(db, publisher, today);
    // A Working pattern begun in a closed Leave year fixes its Carry-over again.
    await dateCarryOverChanges(db, today);
  });
}

/** Whether no Policy counts a Type per Rolling period and Time holds no Adjustment to one. */
async function noRollingLeaveYet(db: Kysely<DB>) {
  const perRolling = await db
    .selectFrom("policyTypes")
    .select("policyId")
    .where("rollingRuns", "is not", null)
    .limit(1)
    .executeTakeFirst();
  if (perRolling) return false;
  const adjustment = await db
    .selectFrom("rollingAdjustments")
    .select("id")
    .limit(1)
    .executeTakeFirst();
  return !adjustment;
}

/** Who decides each Worker's requests: their Account's Owner. */
const priya = seededUser("Priya Shah", "priyashah@recipher.co.uk");
const sara = seededUser("Sara Nilsson", "saranilsson@recipher.co.uk");

/** The Types leave in a Rolling period is seen with, all Leave, by their names. */
const typeNames = {
  carers: "Carer’s leave",
  shortTerm: "Short-term care leave",
  longTerm: "Long-term care leave",
  fmla: "FMLA leave",
  prenatal: "Prenatal leave",
} as const;

type RollingTypes = Record<keyof typeof typeNames, string>;

/** `allowance` in 12 months, in Working days or whole minutes. */
const in12Months = (
  allowance: number,
  runs: RollingRuns,
  { unit = "days", proRate = true }: { unit?: DayUnit; proRate?: boolean } = {},
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "rolling",
    unit,
    allowance,
    length: { count: 12, unit: "months" },
    runs,
    proRate,
  },
});

/**
 * What each Policy gains, examples and not legal advice. A week of the
 * law's is the Worker's own, so 5 Working days, pro-rated: one for carer's
 * leave (SI 2024/251), two and six for the Netherlands' care leave (Wazo
 * 5:2 and 5:10) and 12 for FMLA (29 CFR 825.200), whose limit with other
 * leave no Policy can share. New York's 20 hours (Labor Law § 196-b) are
 * the same whatever the Worker's week, and its 52 weeks run as 12 months,
 * as its own guidance reads them.
 */
const policiesOf = (types: RollingTypes): SeededPolicy[] => [
  {
    key: "GB",
    country: "GB",
    accountId: null,
    entries: [[types.carers, in12Months(5, "backward")]],
  },
  {
    key: "NL",
    country: "NL",
    accountId: null,
    entries: [
      [types.shortTerm, in12Months(10, "forward")],
      [types.longTerm, in12Months(30, "forward")],
    ],
  },
  {
    key: "US",
    country: "US",
    accountId: null,
    entries: [[types.fmla, in12Months(60, "backward")]],
  },
  {
    key: "US/cobalt",
    under: "US",
    country: "US",
    accountId: seededAccount("Cobalt Facilities"),
    entries: [
      [
        types.prenatal,
        in12Months(20 * 60, "forward", { unit: "hours", proRate: false }),
      ],
    ],
  },
];

/** The Policy each Worker's leave is given by, by key. */
const givenBy = {
  "Daniel Okafor": "GB",
  "Priyanka Nair": "GB",
  "Oliver Bennett": "GB",
  "Sanne Visser": "NL",
  "Marcus Johnson": "US",
  "Ashley Nguyen": "US/cobalt",
} as const;

async function writeRollingLeave(
  db: Kysely<DB>,
  publisher: Publisher<TimeEvent>,
  today: string,
) {
  const policies = createPoliciesData(db, SYSTEM, publisher);
  const types = await leaveTypesNamed(policies, typeNames);
  const written = await writeOnSeededPolicies(
    db,
    policies,
    policiesOf(types),
    "leave in a Rolling period",
  );
  const stories = rollingWriting(db, publisher, types, today);
  for (const [name, key] of Object.entries(givenBy)) {
    if (written.has(key)) {
      await stories[name as keyof typeof givenBy]();
    } else {
      skipped(
        `${name}'s leave in a Rolling period`,
        "the Policy that would give it wasn't written",
      );
    }
  }
}

/**
 * Each Worker's leave, asked for by them two weeks before and approved by
 * their Account's Owner, dated from `today`.
 */
function rollingWriting(
  db: Kysely<DB>,
  publisher: Publisher<TimeEvent>,
  types: RollingTypes,
  today: string,
): Record<keyof typeof givenBy, () => Promise<void>> {
  const { as, day, story } = timeOffWriting(
    db,
    publisher,
    // It asks for no Annual leave.
    { annual: "" },
    today,
  );
  type Worker = { id: string; author: Author };

  /**
   * Leave of `typeId` for `worker` on the first of `spans` that meets no
   * other Time off of theirs, asked for two weeks before it, or before
   * today where it's still to come, and approved by `approver`.
   */
  async function leave(
    worker: Worker,
    typeId: string,
    spans: readonly TimeOffSpan[],
    approver: Author,
  ) {
    const what = `leave in a Rolling period for ${worker.author.name}`;
    for (const [at, span] of spans.entries()) {
      const before = addDays(span.firstDay, -14);
      const askedOn = before < day(-14) ? before : day(-14);
      const asked = await as(worker.author).addTimeOff(
        { workerId: worker.id, typeId, ...span },
        askedOn,
      );
      if (!asked.ok) {
        if (asked.failure === "overlaps" && at < spans.length - 1) continue;
        return skipped(what, asked.failure);
      }
      const decided = await as(approver).decideTimeOff(
        { id: asked.value.id, workerId: worker.id, decision: "approved" },
        addDays(askedOn, 1),
      );
      if (!decided.ok) skipped(`a decision on ${what}`, decided.failure);
      return;
    }
  }

  /** The days `offset` from today, then each of four weeks on, or back. */
  const orWeeks = (offset: number, step: 7 | -7) =>
    Array.from({ length: 5 }, (_, week) => day(offset + week * step));

  return {
    // 3 of 5 days taken, which come back from 8 days on.
    "Daniel Okafor": () =>
      story("Daniel Okafor", (daniel, { span }) =>
        leave(daniel, types.carers, [span(day(-357), 3)], sara),
      ),
    // 4 of 5 days taken, and 3 more booked: 2 over.
    "Priyanka Nair": () =>
      story("Priyanka Nair", async (priyanka, { span }) => {
        await leave(priyanka, types.carers, [span(day(-150), 4)], sara);
        await leave(priyanka, types.carers, [span(day(20), 3)], sara);
      }),
    // 2 days added, which stop counting in 10, and 3 days taken since, or
    // up to four weeks before, where they'd meet his Annual leave.
    "Oliver Bennett": () =>
      story("Oliver Bennett", async (oliver, { span }) => {
        const adjusted = await createEntitlementsData(
          db,
          SYSTEM,
          publisher,
        ).addRollingAdjustment({
          workerId: oliver.id,
          typeId: types.carers,
          date: day(-355),
          unit: "days",
          amount: 2,
          reason: "Caring for both parents last summer",
        });
        if (!adjusted.ok) skipped("Oliver's Adjustment", adjusted.failure);
        await leave(
          oliver,
          types.carers,
          orWeeks(-120, -7).map((from) => span(from, 3)),
          priya,
        );
      }),
    // Short-term, a period open for some weeks yet, and leave booked after
    // it, which opens the next; long-term, none taken, so none open. Clear
    // of her Annual leave, by up to four weeks.
    "Sanne Visser": () =>
      story("Sanne Visser", async (sanne, { span }) => {
        await leave(
          sanne,
          types.shortTerm,
          orWeeks(-330, -7).map((from) => span(from, 4)),
          priya,
        );
        await leave(
          sanne,
          types.shortTerm,
          orWeeks(45, 7).map((from) => span(from, 3)),
          priya,
        );
      }),
    // On four days a week from four Mondays back, so 48 days, not 60, 8 of
    // them taken before that.
    "Marcus Johnson": () =>
      story("Marcus Johnson", async (marcus, { span }) => {
        await leave(marcus, types.fmla, [span(day(-70), 8)], sara);
        const added = await createWorkingPatternsData(
          db,
          sara,
          publisher,
        ).addPattern(
          {
            workerId: marcus.id,
            from: addDays(mondayOf(today), -28),
            weeks: 1,
            minutes: [480, 480, 480, 480, 0, 0, 0],
          },
          today,
        );
        if (!added.ok) skipped("Marcus's Working pattern", added.failure);
      }),
    // A day and a morning, 12 of 20 hours.
    "Ashley Nguyen": () =>
      story("Ashley Nguyen", async (ashley, { span }) => {
        await leave(ashley, types.prenatal, [span(day(-60), 1)], sara);
        await leave(
          ashley,
          types.prenatal,
          [{ ...span(day(-30), 1), endsMorning: true }],
          sara,
        );
      }),
  };
}
