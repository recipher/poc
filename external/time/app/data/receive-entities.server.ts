// Time's side of receiving Entities' Events: applies them to Time's
// read-only Copies of Legal Entities and Pay groups, which name a Worker's
// Pay group on their page and give a Worker's Working days their Legal
// Entity's Closures and Worked Holidays (ADR 0082), and of Working weeks,
// which counting reads (`working-weeks.server.ts`). `receive`
// (`receive.server.ts`) hands it Entities' Events. Worker's
// `receiveEntities` is the prior art.
import {
  type EntitiesEvent,
  isLegalEntityEvent,
  isPayGroupEvent,
  isWorkingWeekEvent,
  type LegalEntityRecord,
} from "@poc/events";
import { applyToCopy } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  beforeCalendarChange,
  type RecountCause,
  recount,
  systemCauses,
} from "./recount.server.ts";
import { receiveWorkingWeek } from "./working-weeks.server.ts";

/** What counting reads of a Legal Entity's dates. */
interface Dated {
  archived: boolean;
  closures: readonly { date: string }[];
  workedHolidays: readonly string[];
}

/** `dates`, in order, as one string to compare. */
const datesOf = (dates: readonly string[]) => [...dates].sort().join();

/**
 * Why a change from `before` (none when the Copy didn't hold the Legal
 * Entity) to `after` Recounts its Workers' Time off: `Closure changed`
 * when its Closures' dates change, else `Worked Holiday changed` when its
 * Worked Holidays do, or `undefined` when counting reads neither
 * differently, as while it stays Archived. A Closure renamed counts no
 * differently. Archiving and restoring are #786's.
 */
function causeOf(
  before: Dated | undefined,
  after: Dated,
): RecountCause | undefined {
  const was = before ?? { archived: false, closures: [], workedHolidays: [] };
  if (was.archived && after.archived) return undefined;
  if (
    datesOf(was.closures.map(({ date }) => date)) !==
    datesOf(after.closures.map(({ date }) => date))
  ) {
    return systemCauses.closureChanged;
  }
  if (datesOf(was.workedHolidays) !== datesOf(after.workedHolidays)) {
    return systemCauses.workedHolidayChanged;
  }
  return undefined;
}

/** The ids of the Workers in the Legal Entity `id`'s Pay groups, any. */
async function workersOf(trx: Transaction<DB>, id: string) {
  return (
    await trx
      .selectFrom("workerCopies")
      .innerJoin(
        "payGroupCopies",
        "payGroupCopies.id",
        "workerCopies.payGroupId",
      )
      .select("workerCopies.id")
      .where("payGroupCopies.legalEntityId", "=", id)
      .execute()
  ).map(({ id }) => id);
}

/**
 * Applies a Legal Entity Event to `legal_entity_copies` with
 * `applyToCopy`, keeping its Closures and Worked Holidays as the Event
 * carries them, a missing list meaning none (ADR 0082). When a newer
 * version changes what counting reads of its dates (`causeOf`), announced
 * or not, it first writes the Open Absence of the Workers in its Pay groups
 * up to `today` by the dates as they were, then applies the Event and
 * Recounts their Time off to come (`recount`), all in one transaction
 * (ADR 0066). It tells nobody: no Notification follows a Legal Entity's
 * dates.
 */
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
      .select(["archived", "closures", "workedHolidays", "version"])
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirst();
    const cause =
      held && held.version >= version
        ? undefined
        : causeOf(held, { archived, closures, workedHolidays });
    const workerIds = cause ? await workersOf(trx, id) : [];
    await beforeCalendarChange(trx, workerIds, today);
    const applied = await applyToCopy<DB, "legalEntityCopies">(
      trx,
      "legalEntityCopies",
      {
        id,
        legalName,
        country,
        accountId,
        closures: JSON.stringify(closures),
        workedHolidays: JSON.stringify(workedHolidays),
        archived,
        version,
      },
    );
    if (applied && cause) await recount(trx, workerIds, today, cause);
  });
}

/**
 * Applies a Legal Entity Event to `legal_entity_copies`
 * (`receiveLegalEntity`, on `today`), or a Pay group Event to
 * `pay_group_copies`, with `applyToCopy`: a higher `version` wins, so
 * duplicate and out-of-order Events change nothing. The four kinds and the
 * announced one apply alike, Archived rows stay, Internal Legal Entities
 * are kept with no Account, and it never deletes. A Working week Event
 * goes to `receiveWorkingWeek`, on `today`. Any other Event from Entities
 * is ignored.
 *
 * It clears no cached list: who may see a Worker doesn't hang on their
 * Pay group or Working week, and the page reads the Copies afresh on
 * navigation. So a Pay group needs no transaction: it's one write.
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
    await receiveLegalEntity(db, event.detail.legalEntity, today);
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
