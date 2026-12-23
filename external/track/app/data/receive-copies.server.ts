// Track's read-only Copies (ADR 0043): of Account's Accounts, and of
// Entities' Legal Entities, Pay groups, Supplementary cycles and
// Off-cycles, which name a Pay run, say whom it belongs to and whether
// its parents are Archived, and Operations teams and Payroll providers,
// which name its effective team and provider. `receive` (`receive.server.ts`) hands them their
// Events.
import {
  type AccountAnnouncedEvent,
  type AccountEvent,
  isLegalEntityEvent,
  isOffCycleEvent,
  isOperationsTeamEvent,
  isPayGroupEvent,
  isPayrollProviderEvent,
  isSupplementaryCycleEvent,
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
 * Applies a Legal Entity Event to `legal_entity_copies`, a Pay group
 * Event to `pay_group_copies`, an Operations team Event to
 * `operations_team_copies`, or a Payroll provider Event to
 * `payroll_provider_copies`, with `applyToCopy`, as `receiveAccount`
 * applies Account's: Internal Legal Entities are kept with no Account, and
 * an Operations team, Payroll provider or frequency the Event doesn't
 * carry, from a publisher a deploy behind, is kept as none. A
 * Supplementary cycle's or Off-cycle's Event applies to
 * `supplementary_cycle_copies` or `off_cycle_copies` alike: Archiving an
 * Off-cycle Cancels its Pay run and Restoring it resumes it, both derived,
 * so neither writes a Change. Any other Event from Entities is ignored.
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
    return;
  }
  if (isSupplementaryCycleEvent(event)) {
    const { supplementaryCycle } = event.detail;
    await applyToCopy<DB, "supplementaryCycleCopies">(
      db,
      "supplementaryCycleCopies",
      {
        id: supplementaryCycle.id,
        payGroupId: supplementaryCycle.payGroupId,
        name: supplementaryCycle.name,
        frequency: supplementaryCycle.frequency,
        archived: supplementaryCycle.archived,
        version: supplementaryCycle.version,
      },
    );
    return;
  }
  if (isOffCycleEvent(event)) {
    const { offCycle } = event.detail;
    await applyToCopy<DB, "offCycleCopies">(db, "offCycleCopies", {
      id: offCycle.id,
      payGroupId: offCycle.payGroupId,
      name: offCycle.name,
      archived: offCycle.archived,
      version: offCycle.version,
    });
    return;
  }
  // A Pay run's effective Operations team and Payroll provider, by name.
  if (isOperationsTeamEvent(event)) {
    const { operationsTeam } = event.detail;
    await applyToCopy<DB, "operationsTeamCopies">(db, "operationsTeamCopies", {
      id: operationsTeam.id,
      name: operationsTeam.name,
      country: operationsTeam.country,
      region: operationsTeam.region ?? null,
      archived: operationsTeam.archived,
      version: operationsTeam.version,
    });
    return;
  }
  if (isPayrollProviderEvent(event)) {
    const { payrollProvider } = event.detail;
    await applyToCopy<DB, "payrollProviderCopies">(
      db,
      "payrollProviderCopies",
      {
        id: payrollProvider.id,
        name: payrollProvider.name,
        kind: payrollProvider.kind,
        country: payrollProvider.country,
        region: payrollProvider.region ?? null,
        archived: payrollProvider.archived,
        version: payrollProvider.version,
      },
    );
  }
}
