// Account's side of receiving Events (`@poc/events`): applies Worker's Events
// to Account's read-only Copy of Workers, then nudges Account's pages (ADR
// 0016), applies Entities' to its Copy of each Account's Legal Entities (ADR
// 0044), Holidays' Country-year snapshots to its Copy of Holidays (ADR
// 0063), and moves Accounts and their memberships to an Owner's or Account
// member's new email on Settings' `Email changed` (ADR 0031).
// `AccountSubscriber`'s handler (`db/subscriber.ts`) calls it, as
// `account_app`.
import {
  holidaysSource,
  isLegalEntityEvent,
  isOperationsTeamEvent,
  isWorkingWeekEvent,
  type LegalEntityAnnouncedEvent,
  type LegalEntityEvent,
  operationsTeamMemberEmails,
  settingsSource,
  workerSource,
} from "@poc/events";
import {
  applyToCopy,
  type Publisher,
  type ReceivedEvent,
} from "@poc/events/server";
import { listCache, type TupleWriter } from "@poc/fga/server";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { moveEmail } from "./accounts.server.ts";
import { applyCountryYear } from "./holiday-country-years.server.ts";

/**
 * Ignores Account's own Events, Entities' Pay group Events, and Holidays'
 * Working week Events (ADR 0122). Nudges best-effort only when a Copy
 * changed (retrying would find the Copy already up to date); `Email changed`
 * doesn't nudge because `NudgeForwarder` does from the emitted Events.
 */
export async function receive(
  db: Kysely<DB>,
  event: ReceivedEvent,
  nudger: Nudger,
  publisher: Publisher,
  writer: TupleWriter,
): Promise<void> {
  if (event.source === settingsSource) {
    return moveEmail(db, publisher, writer, event.detail);
  }
  if (isWorkingWeekEvent(event)) return;
  if (event.source === holidaysSource) {
    const { country, year, version, holidays } = event.detail;
    return applyCountryYear(db, { country, year, version, holidays });
  }
  if (isLegalEntityEvent(event)) return receiveLegalEntity(db, event, nudger);
  // An Account team covers Accounts (ADR 0123).
  if (isOperationsTeamEvent(event)) {
    return listCache(db).clear(operationsTeamMemberEmails(event));
  }
  if (event.source !== workerSource) return;
  const { id, name, role, status, country, accountId, archived, version } =
    event.detail.worker;
  const changed = await applyToCopy(db, "workerCopies", {
    id,
    name,
    role,
    status,
    country,
    accountId,
    archived,
    version,
  });
  if (changed)
    await bestEffort(nudger).nudge("account", { kind: "worker", id });
}

/** Ignores Internal Legal Entities (no `accountId`); handles `Legal Entity announced` (ADR 0045). */
async function receiveLegalEntity(
  db: Kysely<DB>,
  event: LegalEntityEvent | LegalEntityAnnouncedEvent,
  nudger: Nudger,
): Promise<void> {
  const {
    id,
    accountId,
    legalName,
    country,
    region,
    registrationNumber,
    archived,
    version,
  } = event.detail.legalEntity;
  if (accountId === null) return;
  const changed = await applyToCopy(db, "legalEntityCopies", {
    id,
    accountId,
    legalName,
    country,
    // None from a publisher before Legal Entities had a Region.
    region: region ?? null,
    registrationNumber,
    archived,
    version,
  });
  if (changed)
    await bestEffort(nudger).nudge("account", { kind: "legal-entity", id });
}
