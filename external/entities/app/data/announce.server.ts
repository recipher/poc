// What `npm run announce` does (ADR 0045): announces every Legal Entity,
// Pay group and Working week again, so a Copy of them made after one last
// changed, such as Worker's or Time's, can be filled. The script, `db/announce-script.ts`, connects and
// finds the Bus.
import { newId, SYSTEM } from "@poc/db";
import {
  entitiesSource,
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

/** At most this many Events to a `publish`, as PutEvents takes. */
const batchSize = 10;

/** An Event `npm run announce` publishes. */
type AnnouncedEvent =
  | LegalEntityAnnouncedEvent
  | PayGroupAnnouncedEvent
  | WorkingWeekAnnouncedEvent;

/**
 * Publishes to `publisher` one `Legal Entity announced` for each Legal
 * Entity, then one `Pay group announced` for each Pay group, Archived ones
 * included, then one `Working week announced` for each Working week,
 * removed ones included, each whole as its Events carry it and at its current `version`,
 * by System, with a new Event id. It reads them all at one moment, and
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
): Promise<number> {
  const { legalEntities, daysOf, payGroups, workingWeeks } = await db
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
