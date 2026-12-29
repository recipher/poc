import {
  type EntitiesEvent,
  isLegalEntityEvent,
  isOperationsTeamEvent,
  isPayGroupEvent,
  type LegalEntityRecord,
  operationsTeamMemberEmails,
  type PayGroupRecord,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import { listCache } from "@poc/fga/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type RecountCause,
  recountAround,
  systemCauses,
} from "./recount.server.ts";
import { workerIdsIn } from "./workers-in.server.ts";

interface Dated {
  country: string;
  archived: boolean;
  closures: readonly { date: string }[];
  workedHolidays: readonly string[];
}

function sameDates(a: readonly string[], b: readonly string[]): boolean {
  const sorted = [...b].sort();
  return (
    a.length === b.length &&
    [...a].sort().every((date, i) => date === sorted[i])
  );
}

function causeOf(
  before: Dated | undefined,
  after: Dated,
): RecountCause | undefined {
  // Not held, it gave nobody dates, as if Archived, but its first Event
  // is no restoring.
  if (!before && after.archived) return undefined;
  const was = before ?? { ...after, closures: [], workedHolidays: [] };
  if (was.archived && after.archived) return undefined;
  if (was.archived !== after.archived) {
    return after.archived
      ? systemCauses.legalEntityArchived
      : systemCauses.legalEntityRestored;
  }
  if (
    !sameDates(
      was.closures.map(({ date }) => date),
      after.closures.map(({ date }) => date),
    )
  ) {
    return systemCauses.closureChanged;
  }
  if (!sameDates(was.workedHolidays, after.workedHolidays)) {
    return systemCauses.workedHolidayChanged;
  }
  if (was.country !== after.country && after.workedHolidays.length > 0) {
    return systemCauses.legalEntityCountryChanged;
  }
  return undefined;
}

async function receiveLegalEntity(
  db: Kysely<DB>,
  legalEntity: LegalEntityRecord,
  today: string,
): Promise<void> {
  const { id, legalName, country, accountId, archived, version } = legalEntity;
  const closures = (legalEntity.closures ?? []).map(({ date, name }) => ({
    date,
    name: name ?? null,
  }));
  const workedHolidays = (legalEntity.workedHolidays ?? []).map(
    ({ date }) => date,
  );
  await db.transaction().execute(async (trx) => {
    const held = await trx
      .selectFrom("legalEntityCopies")
      .select(["country", "archived", "closures", "workedHolidays", "version"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();
    const cause =
      held && held.version >= version
        ? undefined
        : causeOf(held, { country, archived, closures, workedHolidays });
    const workerIds = cause
      ? await workerIdsIn(trx, { legalEntityId: id })
      : [];
    await recountAround(trx, { workerIds, today, cause }, () =>
      applyToCopy<DB, "legalEntityCopies">(trx, "legalEntityCopies", {
        id,
        legalName,
        country,
        accountId,
        closures: JSON.stringify(closures),
        workedHolidays: JSON.stringify(workedHolidays),
        archived,
        version,
      }),
    );
  });
}

async function receivePayGroup(
  db: Kysely<DB>,
  payGroup: PayGroupRecord,
  today: string,
): Promise<void> {
  const { id, name, legalEntityId, archived, version } = payGroup;
  await db.transaction().execute(async (trx) => {
    const held = await trx
      .selectFrom("payGroupCopies")
      .select(["archived", "version"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();
    const cause =
      held && held.version < version && held.archived !== archived
        ? archived
          ? systemCauses.payGroupArchived
          : systemCauses.payGroupRestored
        : undefined;
    const workerIds = cause ? await workerIdsIn(trx, { payGroupId: id }) : [];
    await recountAround(trx, { workerIds, today, cause }, () =>
      applyToCopy<DB, "payGroupCopies">(trx, "payGroupCopies", {
        id,
        name,
        legalEntityId,
        archived,
        version,
      }),
    );
  });
}

/**
 * Applies a Legal Entity Event to `legal_entity_copies`
 * (`receiveLegalEntity`, on `today`), or a Pay group Event to
 * `pay_group_copies` (`receivePayGroup`, on `today`), with `applyToCopy`:
 * a higher `version` wins, so duplicate and out-of-order Events change
 * nothing. The four kinds and the
 * announced one apply alike, Archived rows stay, Internal Legal Entities
 * are kept with no Account, and it never deletes. Any other Event from
 * Entities is ignored, a Working week's included (ADR 0122).
 *
 * Neither clears a cached list: who may see a Worker doesn't hang on their
 * Pay group, and the page reads the Copies afresh on navigation. An
 * Operations team Event clears its members', as an HR team covers Workers
 * (ADR 0123).
 */
export async function receiveEntities(
  db: Kysely<DB>,
  event: EntitiesEvent,
  today: string,
): Promise<void> {
  if (isLegalEntityEvent(event)) {
    await receiveLegalEntity(db, event.detail.legalEntity, today);
    return;
  }
  if (isPayGroupEvent(event)) {
    await receivePayGroup(db, event.detail.payGroup, today);
    return;
  }
  if (isOperationsTeamEvent(event)) {
    await listCache(db).clear(operationsTeamMemberEmails(event));
  }
}
