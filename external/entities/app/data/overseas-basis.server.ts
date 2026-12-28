// A Payroll provider's Overseas basis (ADR 0118): the legal ground for
// sending files to one outside the UK, on its own row and in its History.
// Its Events carry the Country and review date alone
// (`record-events.server.ts`): the reference and note never leave Entities.
import { type Author, newId, SYSTEM } from "@poc/db";
import {
  type EntitiesEvent,
  entitiesSource,
  overseasBasisReviewDueDetailType,
} from "@poc/events";
import { addToOutbox, type Publisher } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  isReviewDateAllowed,
  needsOverseasBasis,
  type OverseasBasis,
} from "../lib/overseas-basis.ts";
import { addDays } from "../lib/schedules/days.ts";
import { todayInUk } from "../lib/uk-days.ts";
import { ulid } from "../lib/ulid.ts";
import {
  changingRecord,
  type MemberOptions,
  type MembersChange,
} from "./member-writes.server.ts";
import type { OverseasBasisInput } from "./overseas-basis-input.server.ts";

/** What a write leaves, or why it was refused. */
type Written<Failure extends string> =
  | { ok: true; value: OverseasBasis | null }
  | { ok: false; failure: "notFound" | "archived" | Failure };

/**
 * What Entities' loaders read and its actions write of its Payroll
 * providers' Overseas bases. Each write is an `edited` Change to the
 * provider, of its `overseasBasis`, announced as `Payroll provider changed`.
 */
export interface OverseasBasisData {
  /**
   * The Overseas basis of the Payroll provider with `id`, in force or past
   * its review date, or `null` for none, an unknown id included.
   */
  findOverseasBasis(id: string | undefined): Promise<OverseasBasis | null>;
  /**
   * Records `basis` on the Payroll provider with `id`, over any it has. The
   * last save wins. Refused for one in the UK, which needs none (`inUk`),
   * one whose Country isn't the `country` it was judged for any more
   * (`otherCountry`), and a review date that's past or over 12 months ahead
   * (`reviewDate`).
   */
  recordOverseasBasis(
    id: string,
    basis: OverseasBasisInput,
  ): Promise<Written<"inUk" | "otherCountry" | "reviewDate">>;
  /** Removes it, before its review date or after. None changes nothing. */
  removeOverseasBasis(id: string): Promise<Written<never>>;
}

/** Payroll providers' Overseas bases, read and changed as `author`. */
export function createOverseasBasisData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<EntitiesEvent> | undefined,
  { today = todayInUk }: Pick<MemberOptions, "today">,
): OverseasBasisData {
  const how = { author, publisher };
  return {
    async findOverseasBasis(id) {
      if (id === undefined || !ulid.test(id)) return null;
      return (await overseasBasisIn(db, id)).overseasBasis;
    },

    async recordOverseasBasis(id, input) {
      return changingBasis<"inUk" | "otherCountry" | "reviewDate">(
        db,
        id,
        how,
        async (trx, { country, overseasBasis }) => {
          if (!needsOverseasBasis(country)) return refused("inUk");
          if (input.country !== country) return refused("otherCountry");
          if (!isReviewDateAllowed(input.reviewDate, today())) {
            return refused("reviewDate");
          }
          await trx
            .updateTable("payrollProviders")
            .set({
              overseasBasisKind: input.kind,
              overseasBasisReference: input.reference,
              overseasBasisNote: input.note,
              overseasBasisCountry: input.country,
              overseasBasisReviewDate: input.reviewDate,
              // A new review date is due its own reminders.
              ...(overseasBasis?.reviewDate !== input.reviewDate && {
                overseasBasisRemindedDays: null,
              }),
            })
            .where("id", "=", id)
            .execute();
        },
      );
    },

    async removeOverseasBasis(id) {
      return changingBasis(db, id, how, async (trx) => {
        await trx
          .updateTable("payrollProviders")
          .set(noOverseasBasis)
          .where("id", "=", id)
          .execute();
      });
    },
  };
}

const refused = <Failure extends string>(failure: Failure) => ({
  ok: false as const,
  failure,
});

/** `changingRecord`, for the Overseas basis of one that isn't Archived. */
async function changingBasis<Failure extends string = never>(
  db: Kysely<DB>,
  id: string,
  how: MembersChange,
  change: (
    trx: Transaction<DB>,
    current: { country: Country; overseasBasis: OverseasBasis | null },
  ) => Promise<{ ok: false; failure: Failure } | void>,
): Promise<Written<Failure>> {
  const written = await changingRecord<
    { country: Country; overseasBasis: OverseasBasis | null },
    { ok: false; failure: Failure | "archived" }
  >(db, "payrollProviders", id, overseasBasisIn, how, async (trx, current) =>
    current.archived ? refused("archived") : change(trx, current),
  );
  return written.ok
    ? { ok: true, value: written.value.overseasBasis }
    : written;
}

/** What a Payroll provider's row holds with no Overseas basis. */
export const noOverseasBasis = {
  overseasBasisKind: null,
  overseasBasisReference: null,
  overseasBasisNote: null,
  overseasBasisCountry: null,
  overseasBasisReviewDate: null,
  overseasBasisRemindedDays: null,
} as const;

/**
 * The Country of the Payroll provider with `id` and its Overseas basis, as
 * its Changes hold them. A basis judged for another Country is none.
 */
export async function overseasBasisIn(
  db: Kysely<DB>,
  id: string,
): Promise<{ country: Country; overseasBasis: OverseasBasis | null }> {
  const row = await db
    .selectFrom("payrollProviders")
    .select([
      "country",
      "overseasBasisKind as kind",
      "overseasBasisReference as reference",
      "overseasBasisNote as note",
      "overseasBasisCountry as judgedFor",
      "overseasBasisReviewDate as reviewDate",
    ])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return { country: "GB", overseasBasis: null };
  const { country, kind, reference, note, judgedFor, reviewDate } = row;
  return {
    country,
    overseasBasis:
      kind !== null && reviewDate !== null && judgedFor === country
        ? { kind, reference, note, country, reviewDate }
        : null,
  };
}

/** How many days before its review date each reminder is due, first to last. */
const [firstReminder, lastReminder] = [30, 7];

/**
 * Adds to the outbox an `Overseas basis review due` for each Payroll
 * provider, not Archived, whose basis is in force on `today` and within 30
 * days of its review date, or 7, and hasn't been reminded of that yet, and
 * marks it (ADR 0074). So each goes once, a run that was missed is made up
 * by the next, and one already within 7 days gets the last alone. Resolves
 * to how many it added.
 */
export async function announceOverseasBasisReviews(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const lastFrom = addDays(today, lastReminder);
  const due = (trx: Kysely<DB>) =>
    trx
      .selectFrom("payrollProviders")
      .where("archived", "=", false)
      .whereRef("overseasBasisCountry", "=", "country")
      .where("overseasBasisReviewDate", ">=", today)
      .where("overseasBasisReviewDate", "<=", addDays(today, firstReminder))
      .where((eb) =>
        eb.or([
          eb("overseasBasisRemindedDays", "is", null),
          eb.and([
            eb("overseasBasisRemindedDays", ">", lastReminder),
            eb("overseasBasisReviewDate", "<=", lastFrom),
          ]),
        ]),
      );
  const providers = await due(db).select("id").orderBy("id").execute();
  let announced = 0;
  for (const { id } of providers) {
    await db.transaction().execute(async (trx) => {
      // Read again, locked, as every change to it locks it.
      const provider = await due(trx)
        .select(["name", "country", "overseasBasisReviewDate as reviewDate"])
        .where("id", "=", id)
        .forUpdate()
        .executeTakeFirst();
      if (!provider?.reviewDate) return;
      const { name, country, reviewDate } = provider;
      await trx
        .updateTable("payrollProviders")
        .set({
          overseasBasisRemindedDays:
            reviewDate <= lastFrom ? lastReminder : firstReminder,
        })
        .where("id", "=", id)
        .execute();
      await addToOutbox(trx, {
        source: entitiesSource,
        detailType: overseasBasisReviewDueDetailType,
        detail: {
          id: newId(),
          by: SYSTEM,
          payrollProviderId: id,
          payrollProviderName: name,
          overseasBasis: { country, reviewDate },
        },
      } satisfies EntitiesEvent);
      announced += 1;
    });
  }
  return announced;
}
