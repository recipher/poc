// Time's side of receiving Entities' Events: applies them to Time's
// read-only Copies of Legal Entities and Pay groups, which name a Worker's
// Pay group on their page, and of Working weeks, which counting reads
// (`working-weeks.server.ts`). `receive` (`receive.server.ts`) hands it
// Entities' Events. Worker's `receiveEntities` is the prior art.
import {
  type EntitiesEvent,
  isLegalEntityEvent,
  isPayGroupEvent,
  isWorkingWeekEvent,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receiveWorkingWeek } from "./working-weeks.server.ts";

/**
 * Applies a Legal Entity Event to `legal_entity_copies`, or a Pay group
 * Event to `pay_group_copies`, with `applyToCopy`: a higher `version` wins,
 * so duplicate and out-of-order Events change nothing. The four kinds and
 * the announced one apply alike, Archived rows stay, Internal Legal
 * Entities are kept with no Account, and it never deletes. A Working week
 * Event goes to `receiveWorkingWeek`, on `today`. Any other Event from
 * Entities is ignored.
 *
 * It clears no cached list: who may see a Worker doesn't hang on their
 * Pay group or Working week, and the page reads the Copies afresh on
 * navigation. So a Legal Entity or Pay group needs no transaction either:
 * each is one write.
 */
export async function receiveEntities(
  db: Kysely<DB>,
  event: EntitiesEvent,
  today: string,
): Promise<void> {
  if (isWorkingWeekEvent(event)) {
    await receiveWorkingWeek(db, event, today);
    return;
  }
  if (isLegalEntityEvent(event)) {
    const { id, legalName, country, accountId, archived, version } =
      event.detail.legalEntity;
    await applyToCopy(db, "legalEntityCopies", {
      id,
      legalName,
      country,
      accountId,
      archived,
      version,
    });
    return;
  }
  if (isPayGroupEvent(event)) {
    const { id, name, legalEntityId, archived, version } =
      event.detail.payGroup;
    await applyToCopy(db, "payGroupCopies", {
      id,
      name,
      legalEntityId,
      archived,
      version,
    });
  }
}
