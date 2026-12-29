// Worker's side of receiving Entities' Events (ADR 0044): applies them to
// Worker's read-only Copies of Legal Entities and Pay groups, which a
// Worker's Pay group is offered and checked against (ADR 0061), then nudges
// Worker's pages (ADR 0016). `receive` (`receive.server.ts`) hands it
// Entities' Events.
import {
  type EntitiesEvent,
  isLegalEntityEvent,
  isOperationsTeamEvent,
  isPayGroupEvent,
  operationsTeamMemberEmails,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies a Legal Entity Event to `legal_entity_copies`, or a Pay group
 * Event to `pay_group_copies`, with `applyToCopy`: a higher `version` wins,
 * so duplicate and out-of-order Events change nothing. The four kinds and
 * the announced one (ADR 0045) apply alike, Archived rows stay, Internal
 * Legal Entities are kept with no Account, and it never deletes. An Operations
 * team's Event clears its members' cached Worker lists, as an HR team covers
 * Workers (ADR 0123); any other from Entities is ignored. A write to a Copy is no Change: nothing
 * goes on a Worker's History.
 *
 * Only when a Copy changed does it send a `legal-entity` or `pay-group`
 * Nudge on Worker's topic, so a page refetches once its Copy has the
 * change. A failed Nudge is logged and swallowed: retrying the Event would
 * find the Copy up to date.
 */
export async function receiveEntities(
  db: Kysely<DB>,
  event: EntitiesEvent,
  nudger: Nudger,
): Promise<void> {
  if (isLegalEntityEvent(event)) {
    const { id, legalName, country, accountId, archived, version } =
      event.detail.legalEntity;
    const changed = await applyToCopy(db, "legalEntityCopies", {
      id,
      legalName,
      country,
      accountId,
      archived,
      version,
    });
    if (changed)
      await bestEffort(nudger).nudge("worker", { kind: "legal-entity", id });
    return;
  }
  if (isPayGroupEvent(event)) {
    const { id, name, legalEntityId, archived, version } =
      event.detail.payGroup;
    const changed = await applyToCopy(db, "payGroupCopies", {
      id,
      name,
      legalEntityId,
      archived,
      version,
    });
    if (changed)
      await bestEffort(nudger).nudge("worker", { kind: "pay-group", id });
    return;
  }
  if (isOperationsTeamEvent(event)) {
    await listCache(db).clear(operationsTeamMemberEmails(event));
  }
}
