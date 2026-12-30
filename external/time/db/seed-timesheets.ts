import { SYSTEM, type Author } from "@poc/db";
import type { Kysely } from "kysely";

import { announcesNothing } from "../app/data/carry-overs.server.ts";
import { createPoliciesData } from "../app/data/policies.server.ts";
import { createTimeOffData } from "../app/data/time-off.server.ts";
import {
  createTimesheetData,
  type TimesheetData,
  type TimesheetDay,
} from "../app/data/timesheet.server.ts";
import { addDays, isoWeekdayOf } from "../app/lib/days.ts";
import { mondayOf, type Stretch } from "../app/lib/timesheet.ts";
import { nowOn } from "../app/lib/today.server.ts";
import { seededAccount } from "./seeded-accounts.ts";
import {
  seededUser,
  seededWorker,
  seedingInOne,
  skipped,
  valueOf,
} from "./seed-writing.ts";
import type { DB } from "./types.ts";
import { decideAsShown } from "./decide-as-shown.ts";

/**
 * Time's Timesheets off production, written through the Timesheet
 * data module, each day by its Worker and a Correction by their Approver,
 * dated relative to `today` (the e2e run's fixed today, Monday 15 June
 * 2026, on which each state holds), at the clock's time of day on it
 * (`nowOn`):
 *
 * - Spain's Policy Required from four Mondays before today, the
 *   Netherlands' Optional, and Acme Construction's there Required, raising
 *   its Country's. Everything else stays Off.
 * - Each Required Worker (Íñigo Fernández, Sanne Visser), from the Required
 *   date to yesterday: mostly recorded days, one Stretch or two with a
 *   Break, a night shift, a Saturday, one Not worked day, one Correction by
 *   their Account's Owner, a day of Annual leave left unrecorded and an
 *   afternoon of Sickness with a morning Stretch, two Missing days in the last 7 and one
 *   older.
 * - Callum Reid, last week recorded, through a Policy of Brightside Homes'
 *   in the United Kingdom made Optional for it and then removed, so his
 *   Timesheet is Off with days recorded: read-only, as it is once the e2e
 *   setup Archives him. Left out where Brightside Homes already has a
 *   Policy there, which it leaves as it is.
 *
 * It writes only while no Policy sets a Timesheet (the Default's shipped
 * Off aside) and Time holds no Timesheet day, whatever Types it holds, so a
 * stage seeded before timesheets gets them once, on the deploy that adds
 * them. Like `seedRecords`, it sends nothing, and leaves out what a
 * stage's Copies refuse.
 */
export async function seedTimesheets(
  db: Kysely<DB>,
  today: string,
): Promise<void> {
  await seedingInOne(db, nothingSetYet, (db) => writeTimesheets(db, today));
}

/** Whether no Policy sets a Timesheet and Time holds no Timesheet day. */
async function nothingSetYet(db: Kysely<DB>) {
  const setting = await db
    .selectFrom("policies")
    .select("id")
    .where("region", "is", null)
    .where((eb) =>
      eb.or([
        eb.and([
          eb("country", "is not", null),
          eb("timesheet", "is not", null),
        ]),
        eb("timesheet", "!=", "off"),
      ]),
    )
    .limit(1)
    .executeTakeFirst();
  if (setting) return false;
  const day = await db
    .selectFrom("timesheetDays")
    .select("id")
    .limit(1)
    .executeTakeFirst();
  return !day;
}

/** The Required Workers, and their Account's Owner, who corrects a day. */
const required = [
  {
    name: "Sanne Visser",
    approver: seededUser("Priya Shah", "priyashah@recipher.co.uk"),
  },
  {
    name: "Íñigo Fernández",
    approver: seededUser("Ravi Kumar", "ravikumar@recipher.co.uk"),
  },
];

/** The Worker given a recorded week and then an Off Timesheet. */
const switchedOff = "Callum Reid";

const stretch = (start: string, end: string): Stretch => ({ start, end });
const oneStretch = [stretch("08:30", "17:00")];
const withABreak = [stretch("08:00", "12:30"), stretch("13:15", "17:00")];
const nightShift = [stretch("22:00", "06:00")];
const saturday = [stretch("09:00", "13:00")];
const morning = [stretch("08:30", "12:30")];

async function writeTimesheets(db: Kysely<DB>, today: string) {
  const now = nowOn(today);
  const policies = createPoliciesData(db, SYSTEM, announcesNothing);
  const from = addDays(mondayOf(addDays(today, -1)), -21);
  const set = async (
    country: "ES" | "NL" | "GB",
    accountId: string | null,
    timesheet: Parameters<typeof policies.setTimesheet>[1],
  ) => {
    const { id } = valueOf(
      await policies.addPolicy({ country, region: null, accountId }),
      `add ${country}'s Policy`,
    );
    valueOf(
      await policies.setTimesheet(id, timesheet),
      `set ${country}'s Timesheet`,
    );
    return id;
  };
  await set("ES", null, { state: "required", from });
  await set("NL", null, { state: "optional" });
  await set("NL", seededAccount("Acme Construction"), {
    state: "required",
    from,
  });

  const as = (author: Author) =>
    createTimesheetData(db, author, announcesNothing);
  const types = await policies.listTypes();
  const typeNamed = (wanted: string) =>
    types.find(({ name, archived }) => name === wanted && !archived)?.id;
  const annual = typeNamed("Annual leave");
  const sickness = typeNamed("Sickness");

  for (const { name, approver } of required) {
    const worker = seededWorker(name);
    const sheet = as(worker.author);
    if (!(await sheet.access(worker.id))?.writable) {
      skipped(`${name}'s Timesheet`, "readOnly");
      continue;
    }
    await writeRequired(db, {
      worker,
      approver,
      sheet,
      correcting: as(approver),
      annual,
      sickness,
      from,
      today,
      now,
    });
  }

  await writeSwitchedOff(policies, as(seededWorker(switchedOff).author), {
    set,
    today,
    now,
  });
}

/**
 * Callum Reid's last week, recorded through a Policy of Brightside Homes'
 * in the United Kingdom made Optional for it and then removed, so his
 * Timesheet is Off with days recorded. A stage that already has such a
 * Policy keeps it as it is, and goes without his week.
 */
async function writeSwitchedOff(
  policies: ReturnType<typeof createPoliciesData>,
  sheet: TimesheetData,
  {
    set,
    today,
    now,
  }: {
    set: (
      country: "GB",
      accountId: string,
      timesheet: { state: "optional" },
    ) => Promise<string>;
    today: string;
    now: Date;
  },
) {
  const account = seededAccount("Brightside Homes");
  if (
    await policies.policyAt({ country: "GB", region: null, accountId: account })
  ) {
    return skipped(
      `${switchedOff}'s Timesheet`,
      "Brightside Homes already has a Policy in the United Kingdom",
    );
  }
  const callum = seededWorker(switchedOff);
  const brightside = await set("GB", account, { state: "optional" });
  const monday = addDays(mondayOf(today), -7);
  for (const { date } of (
    await sheet.days(callum.id, monday, addDays(monday, 6))
  ).filter(isFree)) {
    await save(sheet, callum.id, date, oneStretch, now);
  }
  valueOf(
    await policies.setTimesheet(brightside, null),
    "blank Brightside Homes' Timesheet",
  );
  valueOf(
    await policies.removePolicy(brightside),
    "remove Brightside Homes' Policy",
  );
}

/** A Working day within employment, never recorded and with no Time off. */
const isFree = (day: TimesheetDay) =>
  day.employed &&
  day.day.kind === "working" &&
  day.id === null &&
  day.timeOff.length === 0;

/** Saves a day never recorded as `stretches`, or Not worked with none. */
async function save(
  sheet: TimesheetData,
  workerId: string,
  date: string,
  stretches: Stretch[],
  now: Date,
  version = 0,
  reason?: string,
) {
  const saved = await sheet.saveDay(
    {
      workerId,
      date,
      stretches,
      notWorked: stretches.length === 0,
      version,
      ...(reason ? { reason } : {}),
    },
    now,
  );
  if (!saved.ok) skipped(`a Timesheet day on ${date}`, saved.failure);
  return saved;
}

/**
 * A Required Worker's days from `from` to yesterday, each state of the
 * seed's: see `seedTimesheets`.
 */
async function writeRequired(
  db: Kysely<DB>,
  {
    worker,
    approver,
    sheet,
    correcting,
    annual,
    sickness,
    from,
    today,
    now,
  }: {
    worker: { id: string; author: Author };
    approver: Author;
    sheet: TimesheetData;
    correcting: TimesheetData;
    annual: string | undefined;
    sickness: string | undefined;
    from: string;
    today: string;
    now: Date;
  },
) {
  const yesterday = addDays(today, -1);
  const days = await sheet.days(worker.id, from, yesterday);
  const free = days.filter(isFree).map(({ date }) => date);
  // Missing within the reminder window: days that turned Missing in the
  // last 7, past 12:00 UTC the day after, whatever the time of day.
  const recentMissing = free
    .filter((date) => date >= addDays(today, -6) && date <= addDays(today, -2))
    .slice(0, 2);
  // The older ones, long past the window, give the rest of the states.
  const [oldMissing, notWorked, corrected, night, leaveDay, halfDay] =
    free.filter((date) => date <= addDays(today, -9));

  const hasLeave = days.some(({ timeOff }) =>
    timeOff.some(({ half }) => half === null),
  );
  const hasHalf = days.some(({ timeOff }) =>
    timeOff.some(({ half }) => half === "afternoon"),
  );
  /**
   * Time off of the Type with `typeId` on `date`, its afternoon alone or
   * all day, by the Worker on `askedOn`, and approved by their Approver the
   * day after when it needs approval.
   */
  const timeOff = async (
    date: string | undefined,
    typeId: string | undefined,
    askedOn: string,
    afternoon: boolean,
  ) => {
    if (!date || !typeId) return;
    const asked = await createTimeOffData(
      db,
      worker.author,
      announcesNothing,
    ).addTimeOff(
      {
        workerId: worker.id,
        typeId,
        firstDay: date,
        lastDay: date,
        startsAfternoon: afternoon,
        endsMorning: false,
      },
      askedOn,
    );
    if (!asked.ok) return skipped(`Time off on ${date}`, asked.failure);
    if (asked.value.state !== "requested") return;
    const decided = await decideAsShown(
      createTimeOffData(db, approver, announcesNothing),
      { id: asked.value.id, workerId: worker.id, decision: "approved" },
      addDays(askedOn, 1),
    );
    if (!decided.ok) skipped(`a decision on ${date}`, decided.failure);
  };
  // Annual leave asked for two weeks before; an afternoon of Sickness,
  // reported that day, which counts against no Balance.
  if (!hasLeave)
    await timeOff(leaveDay, annual, addDays(leaveDay ?? today, -14), false);
  if (!hasHalf) await timeOff(halfDay, sickness, halfDay ?? today, true);

  const special = new Set([
    ...recentMissing,
    oldMissing,
    notWorked,
    corrected,
    night,
    ...(hasLeave ? [] : [leaveDay]),
    ...(hasHalf ? [] : [halfDay]),
  ]);
  let recorded = 0;
  for (const day of days) {
    const { date } = day;
    if (!day.employed || day.id !== null) continue;
    if (date === notWorked) {
      await save(sheet, worker.id, date, [], now);
    } else if (date === night) {
      await save(sheet, worker.id, date, nightShift, now);
    } else if (date === corrected) {
      const first = await save(sheet, worker.id, date, oneStretch, now);
      if (first.ok) {
        await save(
          correcting,
          worker.id,
          date,
          [stretch("08:30", "14:00")],
          now,
          first.value.version,
          "Left at 14:00 for a medical appointment, as the site log shows",
        );
      }
    } else if (date === halfDay && !hasHalf) {
      await save(sheet, worker.id, date, morning, now);
    } else if (special.has(date)) {
      continue;
    } else if (day.timeOff.some(({ half }) => half === "afternoon")) {
      await save(sheet, worker.id, date, morning, now);
    } else if (day.timeOff.length > 0) {
      continue;
    } else if (day.day.kind === "working") {
      await save(
        sheet,
        worker.id,
        date,
        recorded++ % 3 === 2 ? withABreak : oneStretch,
        now,
      );
    } else if (isoWeekdayOf(date) === 6 && !special.has("saturday")) {
      special.add("saturday");
      await save(sheet, worker.id, date, saturday, now);
    }
  }
}
