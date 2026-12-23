// Track's read-only Copies (ADR 0043): of Account's Accounts, and of
// Entities' Legal Entities and Pay groups, which name a Pay run and say
// whom it belongs to. `receive` (`receive.server.ts`) hands them their
// Events.
import {
  type AccountAnnouncedEvent,
  type AccountEvent,
  isLegalEntityEvent,
  isPayGroupEvent,
} from "@poc/events";
import { applyToCopy, type ReceivedEvent } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies an Account Event to `account_copies` with `applyToCopy`: a
 * higher `version` wins, so a repeat or an older version arriving late
 * changes nothing. Every kind, `announced` included (ADR 0045), applies
 * alike; Archived Accounts stay as rows, and it never deletes.
 */
export async function receiveAccount(
  db: Kysely<DB>,
  event: AccountEvent | AccountAnnouncedEvent,
): Promise<void> {
  const { id, name, archived, version } = event.detail.account;
  await applyToCopy<DB, "accountCopies">(db, "accountCopies", {
    id,
    name,
    archived,
    version,
  });
}

/**
 * Applies a Legal Entity Event to `legal_entity_copies`, or a Pay group
 * Event to `pay_group_copies`, with `applyToCopy`, as `receiveAccount`
 * applies Account's: Internal Legal Entities are kept with no Account, and
 * an Operations team, Payroll provider or frequency the Event doesn't
 * carry, from a publisher a deploy behind, is kept as none. Any other
 * Event from Entities is ignored.
 */
export async function receiveEntities(
  db: Kysely<DB>,
  event: ReceivedEvent,
): Promise<void> {
  if (isLegalEntityEvent(event)) {
    const { legalEntity } = event.detail;
    await applyToCopy<DB, "legalEntityCopies">(db, "legalEntityCopies", {
      id: legalEntity.id,
      legalName: legalEntity.legalName,
      country: legalEntity.country,
      accountId: legalEntity.accountId,
      operationsTeamId: legalEntity.operationsTeamId ?? null,
      payrollProviderId: legalEntity.payrollProviderId ?? null,
      archived: legalEntity.archived,
      version: legalEntity.version,
    });
    return;
  }
  if (isPayGroupEvent(event)) {
    const { payGroup } = event.detail;
    await applyToCopy<DB, "payGroupCopies">(db, "payGroupCopies", {
      id: payGroup.id,
      legalEntityId: payGroup.legalEntityId,
      name: payGroup.name,
      payrollProviderId: payGroup.payrollProviderId ?? null,
      frequency: payGroup.frequency ?? null,
      archived: payGroup.archived,
      version: payGroup.version,
    });
  }
}
