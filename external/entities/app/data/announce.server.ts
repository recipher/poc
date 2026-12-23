// What `npm run announce` does (ADR 0045): announces every Legal Entity,
// Pay group, Working week, Operations team, Payroll provider,
// Supplementary cycle, Off-cycle and Live Schedule again, so a Copy of them
// made after one last changed, such as Worker's, Time's or Track's, can be
// filled. The script, `db/announce-script.ts`, connects and finds the Bus.
import { parseArgs } from "node:util";

import { newId, SYSTEM } from "@poc/db";
import {
  entitiesSource,
  type ScheduleEvent,
  legalEntityAnnouncedDetailType,
  payGroupAnnouncedDetailType,
  type LegalEntityAnnouncedEvent,
  type PayGroupAnnouncedEvent,
  workingWeekAnnouncedDetailType,
  type WorkingWeekAnnouncedEvent,
} from "@poc/events";
import { PublishError, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  legalEntityDaysIn,
  recordOf,
  writtenColumns,
} from "./legal-entities.server.ts";
import {
  payGroupRecordOf,
  writtenPayGroupColumns,
} from "./pay-groups.server.ts";
import {
  workingWeekChangeColumns,
  workingWeekRecordOf,
} from "./working-weeks.server.ts";
import {
  supportingAnnouncedEventsIn,
  type SupportingAnnouncedEvent,
} from "./record-events.server.ts";
import {
  liveScheduleRecords,
  scheduleEventOf,
} from "./schedule-events.server.ts";

/**
 * The options `npm run announce` is given, as `args` (after `--`) says:
 * `--schedules-from <YYYY-MM-DD>`, or `--schedules-from=<YYYY-MM-DD>`,
 * for only the Live Schedules paid on or after that day. Throws, saying
 * why, for a day that isn't one or any other argument.
 */
export function announceOptionsOf(args: readonly string[]): AnnounceOptions {
  const { values } = parseArgs({
    args: [...args],
    options: { "schedules-from": { type: "string" } },
    strict: true,
    allowPositionals: false,
  });
  const from = values["schedules-from"];
  if (from === undefined) return {};
  if (!isDay(from)) {
    throw new Error(`--schedules-from takes a day, YYYY-MM-DD: not ${from}`);
  }
  return { schedulesFrom: from };
}

/** Whether `value` is a real day, as `YYYY-MM-DD`. */
function isDay(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

/** At most this many Events to a `publish`, as PutEvents takes. */
const batchSize = 10;

/** An Event `npm run announce` publishes. */
type AnnouncedEvent =
  | LegalEntityAnnouncedEvent
  | PayGroupAnnouncedEvent
  | WorkingWeekAnnouncedEvent
  | SupportingAnnouncedEvent
  | ScheduleEvent;

/** What to announce of the Live Schedules. */
export interface AnnounceOptions {
  /**
   * Only the Live Schedules whose Pay date, as it landed, is on or after
   * this day (`YYYY-MM-DD`): all of them if not given.
   */
  schedulesFrom?: string;
}

/**
 * Publishes to `publisher` one `Legal Entity announced` for each Legal
 * Entity, then one `Pay group announced` for each Pay group, Archived ones
 * included, then one `Working week announced` for each Working week,
 * removed ones included, then one `… announced` for each Operations team,
 * Payroll provider, Supplementary cycle and Off-cycle, Archived ones
 * included, each whole as its Events carry it and at its current
 * `version`, then one `Schedule announced` for each Live Schedule (never a
 * Draft or a Superseded one), only those paid on or after
 * `schedulesFrom` if it's given, each as `Schedule approved` carried it,
 * all by System, each with a new Event id. It reads them all at one moment, and
 * writes nothing: no `version`, Change or outbox row. The Apps that keep a
 * Copy apply them with `applyToCopy`, so it's safe to run again.
 *
 * It publishes 10 at a time, each kind in id order. A batch that's refused,
 * in part or whole, doesn't stop the rest: once every batch has been tried,
 * it throws a `PublishError` naming every refused Event, and running it
 * again announces them. Any other error stops it at once. It returns how
 * many it announced.
 */
export async function announceEntities(
  db: Kysely<DB>,
  publisher: Publisher<AnnouncedEvent>,
  { schedulesFrom }: AnnounceOptions = {},
): Promise<number> {
  const { legalEntities, daysOf, payGroups, workingWeeks, more } = await db
    .transaction()
    .setIsolationLevel("repeatable read")
    .execute(async (trx) => {
      const legalEntities = await trx
        .selectFrom("legalEntities")
        .select(writtenColumns)
        .orderBy("id")
        .execute();
      return {
        legalEntities,
        daysOf: await legalEntityDaysIn(
          trx,
          legalEntities.map(({ id }) => id),
        ),
        payGroups: await trx
          .selectFrom("payGroups")
          .select(writtenPayGroupColumns)
          .orderBy("id")
          .execute(),
        workingWeeks: await trx
          .selectFrom("workingWeeks")
          .select(workingWeekChangeColumns)
          .orderBy("id")
          .execute(),
        more: [
          ...(await supportingAnnouncedEventsIn(
            trx,
            "operationsTeams",
            SYSTEM,
          )),
          ...(await supportingAnnouncedEventsIn(
            trx,
            "payrollProviders",
            SYSTEM,
          )),
          ...(await supportingAnnouncedEventsIn(
            trx,
            "supplementaryCycles",
            SYSTEM,
          )),
          ...(await supportingAnnouncedEventsIn(trx, "offCycles", SYSTEM)),
          ...(
            await liveScheduleRecords(trx, { payDatesFrom: schedulesFrom })
          ).map((schedule) => scheduleEventOf("announced", SYSTEM, schedule)),
        ],
      };
    });
  const events: AnnouncedEvent[] = [
    ...legalEntities.map((row): LegalEntityAnnouncedEvent => ({
      source: entitiesSource,
      detailType: legalEntityAnnouncedDetailType,
      detail: {
        id: newId(),
        by: SYSTEM,
        legalEntity: recordOf(row, daysOf(row.id)),
      },
    })),
    ...payGroups.map((row): PayGroupAnnouncedEvent => ({
      source: entitiesSource,
      detailType: payGroupAnnouncedDetailType,
      detail: { id: newId(), by: SYSTEM, payGroup: payGroupRecordOf(row) },
    })),
    ...workingWeeks.map((row): WorkingWeekAnnouncedEvent => ({
      source: entitiesSource,
      detailType: workingWeekAnnouncedDetailType,
      detail: {
        id: newId(),
        by: SYSTEM,
        workingWeek: workingWeekRecordOf(row),
      },
    })),
    ...more,
  ];
  const refused: string[] = [];
  const reasons: string[] = [];
  for (let start = 0; start < events.length; start += batchSize) {
    try {
      await publisher.publish(events.slice(start, start + batchSize));
    } catch (error) {
      if (!(error instanceof PublishError)) throw error;
      refused.push(...error.refused);
      reasons.push(error.message);
    }
  }
  if (refused.length > 0) throw new PublishError(refused, reasons);
  return events.length;
}
