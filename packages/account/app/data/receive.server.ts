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
  isWorkingWeekEvent,
  type LegalEntityAnnouncedEvent,
  type LegalEntityEvent,
  settingsSource,
  workerSource,
} from "@poc/events";
import {
  applyToCopy,
  type Publisher,
  type ReceivedEvent,
} from "@poc/events/server";
import type { TupleWriter } from "@poc/fga/server";
import { bestEffort, type Nudger } from "@poc/nudge/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { moveEmail } from "./accounts.server.ts";
import { applyCountryYear } from "./holiday-country-years.server.ts";

/**
 * Applies a Worker Event to `worker_copies` with `applyToCopy`: a higher
 * `version` wins, so duplicate and out-of-order Events change nothing. All
 * four kinds apply alike, Archived Workers stay as rows, a Worker who moves
 * takes their new `accountId` with them, and it never deletes. Entities'
 * Legal Entity Events go to the Copy of Legal Entities
 * (`receiveLegalEntity`); its Pay group Events are ignored, and so are
 * Working week Events, Holidays' or Entities' (ADR 0122). Account's
 * own Events are ignored.
 *
 * Only when the Copy changed does it send a `worker` Nudge on Account's
 * topic, so a page refetches once its Copy has the change. A failed Nudge is
 * logged and swallowed: retrying the Event would find the Copy up to date.
 *
 * On `Email changed` it moves the Accounts the old email owns, and its
 * memberships, to the new one, by System (`moveEmail`), publishing each `Account changed` to
 * `publisher` and writing their tuples to `writer`. It nudges nobody for
 * those: `NudgeForwarder` does, from the Events.
 *
 * A Holidays snapshot, `Holidays changed` or `Holidays announced` alike,
 * replaces its Country-year in `holiday_country_years` when its `version`
 * is higher (`applyCountryYear`), and one with no Holidays is held as any
 * other, as in Entities' Copy (ADRs 0055, 0063). Writing the Copy is no
 * Change, and nudges nobody.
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

/**
 * Applies a Legal Entity Event to `legal_entity_copies` with `applyToCopy`,
 * as a Worker's to `worker_copies`: a higher `version` wins, all four kinds
 * and `Legal Entity announced` (ADR 0045) apply alike, and Archived Legal Entities stay as rows. An Internal Legal
 * Entity, with no `accountId`, is ignored. A write to the Copy is no
 * Change: nothing goes on the Account's History.
 *
 * Only when the Copy changed does it send a `legal-entity` Nudge on
 * Account's topic, best effort, as for a Worker.
 */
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
