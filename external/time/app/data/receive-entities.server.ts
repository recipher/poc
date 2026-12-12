// Time's side of receiving Entities' Events: applies them to Time's
// read-only Copies of Legal Entities and Pay groups, which name a Worker's
// Pay group on their page. `receive` (`receive.server.ts`) hands it
// Entities' Events. Worker's `receiveEntities` is the prior art.
import {
  type EntitiesEvent,
  isLegalEntityEvent,
  isPayGroupEvent,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies a Legal Entity Event to `legal_entity_copies`, or a Pay group
 * Event to `pay_group_copies`, with `applyToCopy`: a higher `version` wins,
 * so duplicate and out-of-order Events change nothing. The four kinds and
 * the announced one apply alike, Archived rows stay, Internal Legal
 * Entities are kept with no Account, and it never deletes. Any other Event
 * from Entities is ignored.
 *
 * It clears no cached list: who may see a Worker doesn't hang on their
 * Pay group, and the page reads the Copies afresh on navigation. So it
 * needs no transaction either: each is one write.
 */
export async function receiveEntities(
  db: Kysely<DB>,
  event: EntitiesEvent,
): Promise<void> {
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
