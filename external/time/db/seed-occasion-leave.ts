import { SYSTEM, type Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import { sql, type Kysely } from "kysely";

import { createEntitlementsData } from "../app/data/entitlements.server.ts";
import type { OccasionChoice } from "../app/data/occasions.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import type { OccasionCase } from "../app/lib/cases.ts";
import { addDays } from "../app/lib/days.ts";
import {
  doesNotCount,
  type OccasionAmount,
  type OccasionUnit,
  type TypeSettings,
} from "../app/lib/policies.ts";
import type { TimeOffSpan } from "../app/lib/time-off.ts";
import { seededAccount } from "./seeded-accounts.ts";
import {
  seededUser,
  seededWorker,
  seedingInOne,
  skipped,
  timeOffWriting,
  valueOf,
} from "./seed-writing.ts";
import type { DB } from "./types.ts";

/**
 * Leave for an Occasion (ADR 0103) off production, so `qa` and Isolation
 * show each of its states by Impersonating: the United Kingdom's, France's
 * and Spain's Types on their Policies, Granite & Co's in France, which
 * differs from its Country's, and the leave of five Workers (the README's
 * table). Written once, under a guard of its own, only while no Policy
 * counts a Type per Occasion and Time holds no Occasion, so a stage seeded
 * before it gets it on the deploy that adds it. Like `seedRecords`, it
 * sends nothing and leaves out what a stage's Copies refuse.
 *
 * It goes after every other part: the United Kingdom's Policy is parental
 * leave's by then, and Spain's the Timesheets', which adds it and so can't
 * come second. It adds its Types to a Policy only the seed has written
 * (`isSeeds`), changing nothing that Policy sets; one anyone else added or
 * changed is left as it is, with a warning, and so is its Workers' leave.
 */
export async function seedOccasionLeave(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, noOccasionLeaveYet, (db, publisher) =>
    writeOccasionLeave(db, publisher, today),
  );
}

/** Whether no Policy counts a Type per Occasion and Time holds no Occasion. */
async function noOccasionLeaveYet(db: Kysely<DB>) {
  const perOccasion = await db
    .selectFrom("policyTypes")
    .select("policyId")
    .where((eb) =>
      eb.or([
        eb("occasionGives", "is not", null),
        eb("occasionByCase", "=", true),
      ]),
    )
    .limit(1)
    .executeTakeFirst();
  if (perOccasion) return false;
  const occasion = await db
    .selectFrom("occasions")
    .select("id")
    .limit(1)
    .executeTakeFirst();
  return !occasion;
}

/**
 * Whether the seed alone has written the Policy with `id`: every Change on
 * its History is System's, whom the seed writes Policies as and an
 * Administrator never is.
 */
async function isSeeds(db: Kysely<DB>, id: string) {
  const changes = await db
    .selectFrom("history")
    .select(sql<string>`author ->> 'id'`.as("by"))
    .where("recordKind", "=", "policy")
    .where("recordId", "=", id)
    .execute();
  return changes.length > 0 && changes.every(({ by }) => by === SYSTEM.id);
}

/** Who decides each Worker's requests: their Account's Owner. */
const priya = seededUser("Priya Shah", "priyashah@recipher.co.uk");
const ravi = seededUser("Ravi Kumar", "ravikumar@recipher.co.uk");
const sara = seededUser("Sara Nilsson", "saranilsson@recipher.co.uk");
const tom = seededUser("Tom Hughes", "tomhughes@recipher.co.uk");

/** The Types leave for an Occasion is seen with, all Leave, by their names. */
const typeNames = {
  bereavement: "Parental bereavement leave",
  dependants: "Time off for dependants",
  compassionate: "Compassionate leave",
  family: "Family-event leave",
  permisos: "Permisos",
  marriage: "Marriage leave",
} as const;

type OccasionTypes = Record<keyof typeof typeNames, string>;

/** An amount for an Occasion, `null` for no fixed amount. */
const gives = (
  allowance: number | null,
  rest: Partial<OccasionAmount> = {},
): OccasionAmount => ({ allowance, deadline: null, mostBlocks: null, ...rest });

/** Counting per Occasion, entered as far back as it happened, never pro-rated. */
const perOccasion = (
  unit: OccasionUnit,
  amount: OccasionAmount | { cases: readonly OccasionCase[] },
  { approval = true } = {},
): TypeSettings => ({
  approval,
  backdating: "unlimited",
  counting: { per: "occasion", unit, proRate: false, gives: amount },
});

/** A Case and what it gives. */
const aCase = (name: string, ...given: Parameters<typeof gives>) => ({
  name,
  ...gives(...given),
});

const ownMarriage = "Own marriage or PACS";
const closeRelative = "Death of any close relative";
const movingHome = "Moving home";

/**
 * France's Cases (Code du travail, L3142-4 and L3142-1-1). The law's
 * jours ouvrables, Monday to Saturday, are counted here as Working days.
 */
const frenchCases: readonly OccasionCase[] = [
  aCase(ownMarriage, 4),
  aCase("A child’s marriage", 1),
  aCase("Birth or adoption of a child", 3),
  aCase("Death of a child", 12),
  aCase("Mourning a child under 25", 8, {
    deadline: { by: "finish", count: 1, unit: "years" },
    mostBlocks: 2,
  }),
  aCase("Death of a spouse, partner, parent or sibling", 3),
  aCase("Learning of a child’s disability or serious illness", 10),
];

/**
 * Granite & Co's in France: 5 days for a marriage, a Case renamed to cover
 * more people, which reads as one left out and one added, and one more.
 */
const graniteCases: readonly OccasionCase[] = [
  ...frenchCases.map((one) =>
    one.name === ownMarriage
      ? { ...one, allowance: 5 }
      : one.name === "Death of a spouse, partner, parent or sibling"
        ? { ...one, name: closeRelative, allowance: 5 }
        : one,
  ),
  aCase(movingHome, 1),
];

const spanishParent = "Death of a spouse, partner, parent or child";
const spanishRelative = "Death of another close relative";
const withinFourWeeks = {
  deadline: { by: "start", count: 4, unit: "weeks" },
} as const;

/**
 * Spain's Cases (Estatuto de los Trabajadores, art. 37.3). The 10 days are
 * Real Decreto-ley 42/2026's, which Congress validated on 22 December 2026
 * (BOE-A-2026-27039). The 2 days more for travel are an Adjustment.
 */
const spanishCases: readonly OccasionCase[] = [
  aCase(spanishParent, 10, withinFourWeeks),
  aCase(spanishRelative, 3, withinFourWeeks),
  aCase("A relative’s serious illness or hospital stay", 5),
  aCase(movingHome, 1),
  aCase("A public duty, voting included", null),
];

/**
 * What each Policy gains, examples and not legal advice, an Account's after
 * its Country's, whose key it's `under`.
 */
const policiesOf = (types: OccasionTypes) =>
  [
    {
      key: "GB",
      country: "GB",
      accountId: null,
      entries: [
        [
          types.bereavement,
          perOccasion(
            "weeks",
            gives(2, {
              deadline: { by: "finish", count: 56, unit: "weeks" },
              mostBlocks: 2,
            }),
          ),
        ],
        [
          types.dependants,
          perOccasion("days", gives(null), { approval: false }),
        ],
        [types.compassionate, perOccasion("days", gives(5))],
      ],
    },
    {
      key: "FR",
      country: "FR",
      accountId: null,
      entries: [[types.family, perOccasion("days", { cases: frenchCases })]],
    },
    {
      key: "FR/granite",
      under: "FR",
      country: "FR",
      accountId: seededAccount("Granite & Co"),
      entries: [[types.family, perOccasion("days", { cases: graniteCases })]],
    },
    {
      key: "ES",
      country: "ES",
      accountId: null,
      entries: [
        [types.permisos, perOccasion("days", { cases: spanishCases })],
        [types.marriage, perOccasion("calendarDays", gives(15))],
      ],
    },
  ] satisfies {
    key: string;
    under?: string;
    country: Country;
    accountId: string | null;
    entries: [string, TypeSettings][];
  }[];

/** The Policy each Worker's leave is given by, by key. */
const givenBy = {
  "Camille Lefèvre": "FR/granite",
  "Íñigo Fernández": "ES",
  "Callum Reid": "GB",
  "Priyanka Nair": "GB",
  "Daniel Okafor": "GB",
} as const;

async function writeOccasionLeave(
  db: Kysely<DB>,
  publisher: Publisher<TimeEvent>,
  today: string,
) {
  const policies = createPoliciesData(db, SYSTEM, publisher);
  const types = await typesOf(policies);

  /** The ids of the Policies written, by key. */
  const written = new Map<string, string>();
  for (const { key, under, country, accountId, entries } of policiesOf(types)) {
    if (under !== undefined && !written.has(under)) continue;
    const there = await policies.policyAt(country, accountId);
    if (there && !(await isSeeds(db, there.id))) {
      skipped(
        `leave for an Occasion in the ${key} Policy`,
        "a Policy is already there, left as it is",
      );
      continue;
    }
    const { id } =
      there ??
      valueOf(
        await policies.addPolicy(country, accountId),
        `add the ${key} Policy`,
      );
    for (const [typeId, settings] of entries) {
      const set = await policies.setPolicyType(id, typeId, settings);
      // An Administrator may have Archived a Type of the same name.
      if (!set.ok) skipped(`a Type in the ${key} Policy`, set.failure);
    }
    written.set(key, id);
  }

  const stories = occasionWriting(db, publisher, types, today);
  for (const [name, key] of Object.entries(givenBy)) {
    if (written.has(key)) {
      await stories[name as keyof typeof givenBy]();
    } else {
      skipped(
        `${name}'s leave for an Occasion`,
        "the Policy that would give it wasn't written",
      );
    }
  }

  // Once Daniel has had some: it's given no fresh amount any more, so his
  // takes no more.
  const unitedKingdom = written.get("GB");
  if (unitedKingdom !== undefined) {
    const set = await policies.setPolicyType(
      unitedKingdom,
      types.compassionate,
      { approval: true, backdating: "unlimited", counting: doesNotCount },
    );
    if (!set.ok) skipped("Compassionate leave's change", set.failure);
  }
}

/** The Types leave for an Occasion is seen with, each reused by name or added. */
async function typesOf(
  policies: ReturnType<typeof createPoliciesData>,
): Promise<OccasionTypes> {
  const held = await policies.listTypes();
  const types: Partial<OccasionTypes> = {};
  for (const [key, name] of Object.entries(typeNames)) {
    const found = held.find(
      (type) => type.name.toLowerCase() === name.toLowerCase(),
    );
    types[key as keyof OccasionTypes] =
      found?.id ??
      valueOf(await policies.addType({ name, family: "leave" }), `add ${name}`)
        .id;
  }
  return types as OccasionTypes;
}

/**
 * Each Worker's leave, asked for by them and decided by their Account's
 * Owner, dated from `today`. Íñigo's days gone by are all from before
 * Spain's Timesheets are Required, four Mondays back.
 */
function occasionWriting(
  db: Kysely<DB>,
  publisher: Publisher<TimeEvent>,
  types: OccasionTypes,
  today: string,
): Record<keyof typeof givenBy, () => Promise<void>> {
  const { as, day, story } = timeOffWriting(
    db,
    publisher,
    // It asks for no Annual leave.
    { annual: "" },
    today,
  );
  const entitlements = createEntitlementsData(db, SYSTEM, publisher);
  type Worker = { id: string; author: Author };

  /** Whole calendar days from `firstDay` to `lastDay`. */
  const days = (firstDay: string, lastDay: string): TimeOffSpan => ({
    firstDay,
    lastDay,
    startsAfternoon: false,
    endsMorning: false,
  });

  /**
   * Leave of `typeId` `worker` asks for on `askedOn` for something new,
   * approved the day after by `approver`, if given; its Occasion's id, or
   * none when it's refused.
   */
  async function leave(
    worker: Worker,
    typeId: string,
    newOccasion: NonNullable<OccasionChoice["newOccasion"]>,
    span: TimeOffSpan,
    askedOn: string,
    approver?: Author,
  ) {
    const what = `leave for an Occasion for ${worker.author.name}`;
    const asked = await as(worker.author).addTimeOff(
      { workerId: worker.id, typeId, ...span, newOccasion },
      askedOn,
    );
    if (!asked.ok) {
      skipped(what, asked.failure);
      return undefined;
    }
    const occasion = await db
      .selectFrom("timeOff")
      .innerJoin("occasions", "occasions.id", "timeOff.occasionId")
      .select(["occasions.id", "occasions.version"])
      .where("timeOff.id", "=", asked.value.id)
      .executeTakeFirstOrThrow();
    if (approver) {
      const decided = await as(approver).decideTimeOff(
        {
          id: asked.value.id,
          workerId: worker.id,
          decision: "approved",
          occasionVersion: occasion.version,
        },
        addDays(askedOn, 1),
      );
      if (!decided.ok) skipped(`a decision on ${what}`, decided.failure);
    }
    return occasion.id;
  }

  return {
    // Two deaths, each with days of its own: the first's 5 all used, the
    // second's asked for. Between them a marriage, 2 of 5 left, and a move,
    // a day over.
    "Camille Lefèvre": () =>
      story("Camille Lefèvre", async (camille, { span }) => {
        const family = (
          caseName: string,
          date: number,
          from: number,
          count: number,
          approver?: Author,
        ) =>
          leave(
            camille,
            types.family,
            { date: day(date), caseName },
            span(day(from), count),
            day(Math.min(date + 1, from - 1)),
            approver,
          );
        await family(closeRelative, -75, -73, 5, priya);
        await family(ownMarriage, -58, -56, 3, priya);
        await family(movingHome, -40, -39, 2, priya);
        await family(closeRelative, -4, 3, 3);
      }),
    // A parent's death, its 10 days begun a week after the 4 weeks ended;
    // a grandparent's, with 2 days added for the journey, the last lapsed;
    // and 15 calendar days for a wedding, to decide.
    "Íñigo Fernández": () =>
      story("Íñigo Fernández", async (inigo, { span }) => {
        await leave(
          inigo,
          types.permisos,
          { date: day(-95), caseName: spanishParent },
          span(day(-60), 10),
          day(-70),
          ravi,
        );
        const second = await leave(
          inigo,
          types.permisos,
          { date: day(-38), caseName: spanishRelative },
          span(day(-37), 4),
          day(-38),
          ravi,
        );
        if (second !== undefined) {
          const adjusted = await entitlements.addOccasionAdjustment({
            workerId: inigo.id,
            occasionId: second,
            amount: 2,
            reason: "The funeral was in Tenerife, so the 2 days for travel",
          });
          if (!adjusted.ok) skipped("Íñigo's Adjustment", adjusted.failure);
        }
        await leave(
          inigo,
          types.marriage,
          { date: day(40) },
          days(day(40), day(54)),
          day(-2),
        );
      }),
    // One week of two taken, and the 56 weeks to take the other now over.
    "Callum Reid": () =>
      story("Callum Reid", async (callum) => {
        await leave(
          callum,
          types.bereavement,
          { date: day(-420) },
          days(day(-418), day(-412)),
          day(-419),
          tom,
        );
      }),
    // A day for a dependant, entered the same day.
    "Priyanka Nair": () =>
      story("Priyanka Nair", async (priyanka, { span }) => {
        const taken = span(day(-12), 1);
        await leave(
          priyanka,
          types.dependants,
          { date: taken.firstDay },
          taken,
          taken.firstDay,
        );
      }),
    // 2 of 5 days taken, before the Type stopped giving any.
    "Daniel Okafor": () =>
      story("Daniel Okafor", async (daniel, { span }) => {
        await leave(
          daniel,
          types.compassionate,
          { date: day(-45) },
          span(day(-44), 2),
          day(-45),
          sara,
        );
      }),
  };
}
