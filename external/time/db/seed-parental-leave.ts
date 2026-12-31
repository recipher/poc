import { SYSTEM, type Author } from "@poc/db";
import type { Kysely } from "kysely";
import type { Country } from "@poc/ui/lib/countries";

import {
  announcesNothing,
  makeCarryOvers,
} from "../app/data/carry-overs.server.ts";
import { createEntitlementsData } from "../app/data/entitlements.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { extendedWindow, windowOf } from "../app/lib/arrivals.ts";
import { addDays } from "../app/lib/days.ts";
import { leaveYearBefore, leaveYearHolding } from "../app/lib/leave-year.ts";
import type {
  ArrivalUnit,
  CarryOverRule,
  Family,
  Protector,
  TypeSettings,
  WindowCloseUnit,
  WindowSetting,
} from "../app/lib/policies.ts";
import type { TimeOffSpan } from "../app/lib/time-off.ts";
import { ofNoRegion, seededSince } from "./seed-policies.ts";
import { seededAccount } from "./seeded-accounts.ts";
import {
  dateCarryOverChanges,
  seededUser,
  seededWorker,
  seedingInOne,
  skipped,
  timeOffWriting,
  valueOf,
} from "./seed-writing.ts";
import type { DB } from "./types.ts";
import { decideAsShown } from "./decide-as-shown.ts";

// eslint-disable-next-line poc/cite-the-adr -- #812 holds the parental leave seed's design, recorded nowhere else.
/**
 * Parental leave and Protected days off production, as #812's tables of
 * Policies and Workers set them, on the nine
 * Workers on Cobalt Facilities, so Impersonating its Owner, Sara Nilsson,
 * shows every state: written once, under a guard of its own, only while
 * no Policy counts a Type per Arrival and Time holds no Arrival, so a
 * stage seeded before it gets it on the deploy that adds it. Like
 * `seedRecords`, it sends nothing and leaves out what a stage's Copies
 * refuse. On a database `seedRecords` writes, it runs inside it instead
 * (`writeParentalLeave`), before the Carry-overs are made.
 */
export async function seedParentalLeave(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, noParentalLeaveYet, async (db) => {
    await writeParentalLeave(db, today, () =>
      makeCarryOvers(db, addDays(today, -1)),
    );
    await dateCarryOverChanges(db, today);
  });
}

/** Whether no Policy counts a Type per Arrival and Time holds no Arrival. */
async function noParentalLeaveYet(db: Kysely<DB>) {
  const perArrival = await db
    .selectFrom("policyTypes")
    .select("policyId")
    .where("policyId", "in", ofNoRegion(db))
    .where("windowOpensWeeks", "is not", null)
    .limit(1)
    .executeTakeFirst();
  if (perArrival) return false;
  const arrival = await db
    .selectFrom("arrivals")
    .select("id")
    .limit(1)
    .executeTakeFirst();
  return !arrival;
}

/**
 * The Author of what an Administrator would have done: System, as in
 * `seedRecords`.
 */
const administrator: Author = SYSTEM;

/** Cobalt Facilities' Owner, who decides its Workers' requests. */
const sara = seededUser("Sara Nilsson", "saranilsson@recipher.co.uk");

const cobalt = seededAccount("Cobalt Facilities");

/** The Types parental leave is seen with, by their names. */
const typeNames = {
  annual: ["Annual leave", "leave"],
  sickness: ["Sickness", "absence"],
  parental: ["Parental leave", "leave"],
  maternity: ["Maternity leave", "leave"],
  paternity: ["Paternity leave", "leave"],
  adoption: ["Adoption leave", "leave"],
  shared: ["Shared parental leave", "leave"],
} as const satisfies Record<string, readonly [string, Family]>;

type ParentalTypes = Record<keyof typeof typeNames, string>;

/**
 * The United States' Window for Parental leave, the year from the birth:
 * Ashley Nguyen's last Block is dated by it.
 */
const usParentalWindow: WindowSetting = {
  opensWeeksBefore: 0,
  closes: { count: 1, unit: "years" },
};

/** Counting per Arrival, the server fixing approval and backdating. */
const perArrival = (
  unit: ArrivalUnit,
  allowance: number | null,
  opensWeeksBefore: number,
  [count, closesUnit]: [number, WindowCloseUnit],
  {
    mostBlocks = null,
    several = null,
  }: { mostBlocks?: number | null; several?: number | null } = {},
): TypeSettings => ({
  approval: true,
  backdating: "unlimited",
  counting: {
    per: "arrival",
    unit,
    allowance,
    allowanceForSeveral: several,
    window: { opensWeeksBefore, closes: { count, unit: closesUnit } },
    mostBlocks,
  },
});

/** Annual leave, carrying up to 5 days, kept beyond that by `protectedBy`. */
const annual = (
  allowance: number,
  expiryMonths: number | null,
  protectedBy: Protector[] = [],
): TypeSettings => {
  const carryOver: CarryOverRule = {
    tiers: [{ cap: 5, expiryMonths }],
    deficitCarries: false,
    protectedBy,
  };
  return {
    approval: true,
    backdating: "none",
    counting: { per: "leaveYear", allowance, carryOver },
  };
};

/**
 * Each Policy parental leave is seen with, examples and not legal advice,
 * keyed by its Country and, for Cobalt's, the Account.
 */
function policiesOf(types: ParentalTypes) {
  const kept = (typeId: string, expiryMonths: number) => ({
    typeId,
    expiryMonths,
  });
  return [
    {
      key: "GB",
      country: "GB",
      accountId: null,
      entries: [
        [
          types.annual,
          annual(28, 3, [
            kept(types.maternity, 12),
            kept(types.paternity, 12),
            kept(types.adoption, 12),
            kept(types.shared, 12),
            kept(types.parental, 12),
            kept(types.sickness, 18),
          ]),
        ],
        [
          types.maternity,
          perArrival("weeks", 52, 11, [1, "years"], { mostBlocks: 1 }),
        ],
        [
          types.paternity,
          perArrival("weeks", 2, 0, [52, "weeks"], { mostBlocks: 2 }),
        ],
        [
          types.adoption,
          perArrival("weeks", 52, 2, [1, "years"], { mostBlocks: 1 }),
        ],
        [
          types.shared,
          perArrival("weeks", 50, 0, [1, "years"], { mostBlocks: 3 }),
        ],
        [types.parental, perArrival("weeks", 18, 0, [18, "years"])],
      ],
    },
    {
      key: "GB/cobalt",
      country: "GB",
      accountId: cobalt,
      entries: [
        [
          types.paternity,
          perArrival("weeks", 2, 0, [52, "weeks"], { mostBlocks: 1 }),
        ],
      ],
    },
    {
      key: "DE",
      country: "DE",
      accountId: null,
      entries: [
        [
          types.annual,
          annual(30, 3, [
            kept(types.maternity, 12),
            kept(types.parental, 12),
            kept(types.sickness, 15),
          ]),
        ],
        [
          types.maternity,
          perArrival("weeks", 14, 6, [12, "weeks"], { several: 18 }),
        ],
        [
          types.parental,
          perArrival("weeks", 156, 0, [8, "years"], { mostBlocks: 3 }),
        ],
      ],
    },
    {
      key: "SE",
      country: "SE",
      accountId: null,
      entries: [
        [types.annual, annual(25, null)],
        [types.maternity, perArrival("weeks", 14, 7, [7, "weeks"])],
        [
          types.paternity,
          perArrival("days", 10, 0, [2, "months"], { several: 20 }),
        ],
        [types.parental, perArrival("weeks", null, 8, [18, "months"])],
      ],
    },
    {
      key: "US",
      country: "US",
      accountId: null,
      entries: [
        [types.annual, annual(15, 3)],
        [
          types.parental,
          perArrival("days", 60, usParentalWindow.opensWeeksBefore, [
            usParentalWindow.closes.count,
            usParentalWindow.closes.unit,
          ]),
        ],
      ],
    },
  ] satisfies {
    key: string;
    country: Country;
    accountId: string | null;
    entries: [string, TypeSettings][];
  }[];
}

/** The Policies each Worker's state depends on, by key. */
const dependsOn = {
  "Emily Carter": ["GB"],
  "Daniel Okafor": ["GB", "GB/cobalt"],
  "Priyanka Nair": ["GB"],
  "Lena Hoffmann": ["DE"],
  "Jonas Weber": ["DE"],
  "Erik Lindqvist": ["SE"],
  "Maja Nyström": ["SE"],
  "Marcus Johnson": ["US"],
  "Ashley Nguyen": ["US"],
} as const;

type ParentalWorker = keyof typeof dependsOn;

/**
 * Writes parental leave, as `seedParentalLeave` describes it, on `today`:
 * the Types, reusing any of the same name; the Policies, leaving one
 * already there as it is, with a warning, and the Workers who depend on
 * it out; Emily Carter's and Jonas Weber's leave in the closed Leave
 * year; then `makeCarryOvers`, so theirs keep Protected days; then the
 * other Workers' Arrivals. Emily and Jonas are left out, with a warning,
 * where their closed year's Carry-over is already made or the go-live
 * date is after that year, since a Carry-over never gains Protected days
 * once made (ADR 0085).
 */
export async function writeParentalLeave(
  db: Kysely<DB>,
  today: string,
  makeCarryOvers: () => Promise<unknown>,
): Promise<void> {
  const policies = createPoliciesData(db, administrator, announcesNothing);
  const types = await typesOf(policies);

  const left = new Set<string>();
  for (const { key, country, accountId, entries } of policiesOf(types)) {
    const there = await policies.policyAt({ country, region: null, accountId });
    if (there || (accountId !== null && left.has(country))) {
      left.add(key);
      if (there) {
        skipped(
          `parental leave's ${key} Policy`,
          "a Policy is already there, left as it is",
        );
      }
      continue;
    }
    const { id } = valueOf(
      await policies.addPolicy({ country, region: null, accountId }),
      `add the ${key} Policy`,
    );
    for (const [typeId, settings] of entries) {
      valueOf(
        await policies.setPolicyType(id, typeId, settings, seededSince),
        `set a Type in the ${key} Policy`,
      );
    }
  }
  const seen = (name: ParentalWorker) => {
    const missing = dependsOn[name].filter((key) => left.has(key));
    if (missing.length > 0) {
      skipped(
        `${name}'s parental leave`,
        "a Policy it depends on was already there",
      );
    }
    return missing.length === 0;
  };

  const writing = parentalWriting(db, types, today);
  for (const name of ["Emily Carter", "Jonas Weber"] as const) {
    if (seen(name) && (await closedYearOpen(db, writing, name))) {
      await writing.closedYear[name]();
    }
  }
  await makeCarryOvers();
  for (const name of [
    "Daniel Okafor",
    "Priyanka Nair",
    "Lena Hoffmann",
    "Erik Lindqvist",
    "Maja Nyström",
    "Marcus Johnson",
    "Ashley Nguyen",
  ] as const) {
    if (seen(name)) await writing.now[name]();
  }
}

/** The Types parental leave is seen with, each reused by name or added. */
async function typesOf(
  policies: ReturnType<typeof createPoliciesData>,
): Promise<ParentalTypes> {
  const held = await policies.listTypes();
  const types: Partial<ParentalTypes> = {};
  for (const [key, [name, family]] of Object.entries(typeNames)) {
    const found = held.find(
      (type) => type.name.toLowerCase() === name.toLowerCase(),
    );
    types[key as keyof ParentalTypes] =
      found?.id ??
      valueOf(await policies.addType({ name, family }), `add ${name}`).id;
  }
  return types as ParentalTypes;
}

/**
 * Whether the Leave year before today's is still to have its Carry-over
 * made for the Worker named `name`, so leave written in it now keeps
 * Protected days; with a warning when not.
 */
async function closedYearOpen(
  db: Kysely<DB>,
  writing: ReturnType<typeof parentalWriting>,
  name: ParentalWorker,
) {
  const closed = await writing.closedYearOf(name);
  if (!closed) return false;
  const { goLive } = await db
    .selectFrom("carryOverGoLive")
    .select("goLive")
    .executeTakeFirstOrThrow();
  if (closed.end < goLive) {
    skipped(
      `${name}'s parental leave`,
      "Carry-overs began after the Leave year it's in",
    );
    return false;
  }
  const made = await db
    .selectFrom("carryOvers")
    .select("id")
    .where("workerId", "=", seededWorker(name).id)
    .where("anchor", "=", addDays(closed.end, 1))
    .executeTakeFirst();
  if (made) {
    skipped(
      `${name}'s parental leave`,
      "the Carry-over it would protect is already made",
    );
    return false;
  }
  return true;
}

/**
 * Each Worker's parental leave, asked for by them and decided by Sara,
 * dated from `today`, but for the closed year's, dated from the Leave
 * year's start.
 */
function parentalWriting(db: Kysely<DB>, types: ParentalTypes, today: string) {
  const { as, day, story, request } = timeOffWriting(db, types, today);
  const entitlements = createEntitlementsData(
    db,
    administrator,
    announcesNothing,
  );
  type Worker = { id: string; author: Author };

  /** Whole calendar days from `firstDay` to `lastDay`, for leave in weeks. */
  const days = (firstDay: string, lastDay: string): TimeOffSpan => ({
    firstDay,
    lastDay,
    startsAfternoon: false,
    endsMorning: false,
  });

  /**
   * Leave of `typeId` `worker` asks for on `askedOn` for an Arrival, a new
   * one or `arrivalId`, then, if `decision` says so, decided by Sara the
   * day after; its Arrival's id, or none when it's refused.
   */
  async function arrivalLeave(
    worker: Worker,
    typeId: string,
    span: TimeOffSpan,
    askedOn: string,
    arrival:
      | { arrivalId: string }
      | {
          newArrival: {
            kind: "birth" | "placement";
            children: number;
            expectedDate: string;
          };
        },
    decision?: { decision: "approved" | "declined"; reason?: string },
  ) {
    const asked = await as(worker.author).addTimeOff(
      { workerId: worker.id, typeId, ...span, ...arrival },
      askedOn,
    );
    if (!asked.ok) {
      skipped(`parental leave for ${worker.author.name}`, asked.failure);
      return undefined;
    }
    if (decision) {
      const decided = await decideAsShown(
        as(sara),
        { id: asked.value.id, workerId: worker.id, ...decision },
        addDays(askedOn, 1),
      );
      if (!decided.ok) {
        skipped(`a decision for ${worker.author.name}`, decided.failure);
        return undefined;
      }
    }
    const { arrivalId } = await db
      .selectFrom("timeOff")
      .select("arrivalId")
      .where("id", "=", asked.value.id)
      .executeTakeFirstOrThrow();
    return arrivalId ?? undefined;
  }

  /** Puts in the actual date of a birth, as Sara. */
  async function born(
    worker: Worker,
    arrivalId: string | undefined,
    facts: { children?: number; expectedDate: string; actualDate: string },
  ) {
    if (!arrivalId) return;
    const edited = await as(sara).editArrival(
      {
        id: arrivalId,
        workerId: worker.id,
        kind: "birth",
        children: facts.children ?? 1,
        expectedDate: facts.expectedDate,
        actualDate: facts.actualDate,
      },
      "approver",
      today,
    );
    if (!edited.ok) skipped(`${worker.author.name}'s birth`, edited.failure);
  }

  const approved = { decision: "approved" } as const;
  const birth = (expectedDate: string, children = 1) => ({
    newArrival: { kind: "birth" as const, children, expectedDate },
  });

  /** The Leave year before today's, by the Worker's Effective Policy. */
  async function closedYearOf(name: ParentalWorker) {
    const found = await as(administrator).workerPolicy(seededWorker(name).id);
    if (!found) return undefined;
    const { bounds } = leaveYearHolding(found.leaveYears, today);
    return leaveYearBefore(found.leaveYears, bounds).bounds;
  }

  const closedYear = {
    // Maternity leave of 52 weeks from 13 October across two Leave years,
    // and 10 of 28 days' Annual leave taken: 18 Protected.
    "Emily Carter": () =>
      story("Emily Carter", async (emily, { span }) => {
        const closed = (await closedYearOf("Emily Carter"))!;
        const start = addDays(closed.end, 1);
        const annualDays = span(addDays(closed.start, 130), 10);
        await request(emily, annualDays, addDays(annualDays.firstDay, -14), {
          approver: sara,
          decision: "approved",
        });
        const due = addDays(start, -52);
        const firstDay = addDays(start, -80);
        const arrivalId = await arrivalLeave(
          emily,
          types.maternity,
          days(firstDay, addDays(firstDay, 363)),
          addDays(firstDay, -42),
          birth(due),
          approved,
        );
        await born(emily, arrivalId, {
          expectedDate: due,
          actualDate: addDays(start, -57),
        });
      }),
    // A long Sickness at the end of the year, and 8 of 30 days' Annual
    // leave taken: 22 Protected, to use by 31 March the year after next.
    "Jonas Weber": () =>
      story("Jonas Weber", async (jonas, { span, workingFrom }) => {
        const closed = (await closedYearOf("Jonas Weber"))!;
        const annualDays = span(addDays(closed.start, 150), 8);
        await request(jonas, annualDays, addDays(annualDays.firstDay, -14), {
          approver: sara,
          decision: "approved",
        });
        const reported = await as(jonas.author).addTimeOff(
          {
            workerId: jonas.id,
            typeId: types.sickness,
            ...days(
              workingFrom(addDays(closed.end, -44)),
              workingFrom(closed.end, -1),
            ),
          },
          addDays(closed.end, 1),
        );
        if (!reported.ok) skipped("Jonas's Sickness", reported.failure);
      }),
  };

  const now = {
    // Born 350 days ago, the Window closing in 13: a week taken, and a
    // second asked for, a Block more than Cobalt's one.
    "Daniel Okafor": () =>
      story("Daniel Okafor", async (daniel) => {
        const date = day(-350);
        const arrivalId = await arrivalLeave(
          daniel,
          types.paternity,
          days(day(-140), day(-134)),
          day(-170),
          birth(date),
          approved,
        );
        await born(daniel, arrivalId, {
          expectedDate: date,
          actualDate: date,
        });
        if (!arrivalId) return;
        await arrivalLeave(
          daniel,
          types.paternity,
          days(day(7), day(13)),
          day(-1),
          { arrivalId },
        );
      }),
    // A placement expected in 6 weeks: 20 weeks of Adoption leave, then 8
    // of Shared parental leave, both asked for.
    "Priyanka Nair": () =>
      story("Priyanka Nair", async (priyanka) => {
        const arrivalId = await arrivalLeave(
          priyanka,
          types.adoption,
          days(day(42), day(181)),
          day(-3),
          {
            newArrival: {
              kind: "placement",
              children: 1,
              expectedDate: day(42),
            },
          },
        );
        if (!arrivalId) return;
        await arrivalLeave(
          priyanka,
          types.shared,
          days(day(182), day(237)),
          day(-2),
          { arrivalId },
        );
      }),
    // Born 10 days late: 15 weeks 3 days of Maternity leave, from the
    // Window's first day, 6 weeks before the due date, then 52 weeks of
    // Parental leave, and Annual leave less a twelfth for each full month
    // of it this year.
    "Lena Hoffmann": () =>
      story("Lena Hoffmann", async (lena) => {
        const due = day(-56);
        const arrivalId = await arrivalLeave(
          lena,
          types.maternity,
          days(day(-98), day(9)),
          day(-140),
          birth(due),
          approved,
        );
        await born(lena, arrivalId, {
          expectedDate: due,
          actualDate: day(-46),
        });
        if (!arrivalId) return;
        await arrivalLeave(
          lena,
          types.parental,
          days(day(10), day(373)),
          day(-20),
          { arrivalId },
          approved,
        );
        const adjusted = await entitlements.addAdjustment(
          {
            workerId: lena.id,
            typeId: types.annual,
            days: -15,
            reason:
              "A twelfth of the year’s 30 days for each of the 6 full months of Parental leave",
            leaveYear: "this",
          },
          today,
        );
        if (!adjusted.ok) skipped("Lena's Adjustment", adjusted.failure);
      }),
    // Twins born 3 days late: 10 Working days of Paternity leave, of 20,
    // the first 3 outside the Window since the birth.
    "Erik Lindqvist": () =>
      story("Erik Lindqvist", async (erik, { span }) => {
        const due = day(-14);
        const arrivalId = await arrivalLeave(
          erik,
          types.paternity,
          span(due, 10),
          day(-42),
          birth(due, 2),
          approved,
        );
        await born(erik, arrivalId, {
          children: 2,
          expectedDate: due,
          actualDate: addDays(due, 3),
        });
      }),
    // Due in 2 weeks: Maternity leave over the whole Window, then 52
    // weeks of Parental leave, with no limit but the Window.
    "Maja Nyström": () =>
      story("Maja Nyström", async (maja) => {
        const arrivalId = await arrivalLeave(
          maja,
          types.maternity,
          days(day(-35), day(62)),
          day(-60),
          birth(day(14)),
          approved,
        );
        if (!arrivalId) return;
        await arrivalLeave(
          maja,
          types.parental,
          days(day(63), day(426)),
          day(-50),
          { arrivalId },
          approved,
        );
      }),
    // A first child, its Window ended with 45 of 60 days taken; a second
    // due, its only request Declined.
    "Marcus Johnson": () =>
      story("Marcus Johnson", async (marcus, { span }) => {
        const date = day(-399);
        const arrivalId = await arrivalLeave(
          marcus,
          types.parental,
          span(date, 45),
          addDays(date, -30),
          birth(date),
          approved,
        );
        await born(marcus, arrivalId, {
          expectedDate: date,
          actualDate: date,
        });
        const due = day(98);
        await arrivalLeave(
          marcus,
          types.parental,
          span(due, 10),
          day(-7),
          birth(due),
          {
            decision: "declined",
            reason: "The site’s handover runs to the end of September.",
          },
        );
      }),
    // Born 385 days ago, the Window extended by 8 weeks: leave in three
    // Blocks, the last after the Window's first close, booked for three
    // weeks from today. It's 10 Working days where the Window still holds
    // them: it closes 5 weeks from today, so a weekend and Holidays
    // between can put the tenth past it, and then it's as many as fit.
    "Ashley Nguyen": () =>
      story("Ashley Nguyen", async (ashley, { span }) => {
        const date = day(-385);
        const extension = 56;
        const closes = extendedWindow(
          windowOf(date, usParentalWindow),
          extension,
        ).last;
        let last = span(day(21), 10);
        for (let count = 9; last.lastDay > closes && count > 0; count--) {
          last = span(day(21), count);
        }
        const arrivalId = await arrivalLeave(
          ashley,
          types.parental,
          span(date, 20),
          addDays(date, -30),
          birth(date),
          approved,
        );
        await born(ashley, arrivalId, {
          expectedDate: date,
          actualDate: date,
        });
        if (!arrivalId) return;
        const extended = await entitlements.addArrivalAdjustment({
          workerId: ashley.id,
          arrivalId,
          typeId: types.parental,
          amount: null,
          extension,
          reason:
            "Back early for the Harbour contract, so the weeks given back",
        });
        if (!extended.ok) skipped("Ashley's extension", extended.failure);
        await arrivalLeave(
          ashley,
          types.parental,
          span(addDays(date, 189), 10),
          addDays(date, 160),
          { arrivalId },
          approved,
        );
        await arrivalLeave(
          ashley,
          types.parental,
          last,
          day(-10),
          { arrivalId },
          approved,
        );
      }),
  } satisfies Partial<Record<ParentalWorker, () => Promise<void>>>;

  return { closedYearOf, closedYear, now };
}
