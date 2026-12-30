import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CarryOver } from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";

/** Days carried out of a Leave year, as the part they pass on in is known: by its first day and their use-by date. */
export interface CarriedDays {
  carriedFrom: string;
  useBy: string | null;
}

/** The calendar days a part of `carryOver` was extended by, in all. */
const extendedBy = (
  { extensions = [] }: Pick<CarryOver, "extensions">,
  of: { tier: number } | { partId: string },
) =>
  extensions
    .filter((extension) =>
      "tier" in of
        ? extension.tier === of.tier
        : extension.partId === of.partId,
    )
    .reduce((total, { extensionDays }) => total + extensionDays, 0);

/**
 * What became of the dates of days carried, as their Carry-overs are redrawn or
 * fixed again, oldest first: by it, each later part they passed on in takes
 * their new ones.
 */
export class PassedOn {
  readonly #moved = new Map<string, CarriedDays>();
  readonly #keyOf = (
    typeId: string,
    protectorTypeId: string | null,
    { carriedFrom, useBy }: CarriedDays,
  ) => [typeId, protectorTypeId, carriedFrom, useBy].join(" ");

  /**
   * That a part of `carryOver`, `protectorTypeId`'s or the ordinary rule's,
   * stored as `was`, is now `is`. It passes on with its extensions: resolves
   * to its use-by dates with them.
   */
  add(
    carryOver: Pick<CarryOver, "typeId" | "extensions">,
    of: { tier: number } | { partId: string },
    protectorTypeId: string | null,
    was: CarriedDays,
    is: CarriedDays,
  ) {
    const by = extendedBy(carryOver, of);
    const extended = (days: CarriedDays) => ({
      ...days,
      useBy: days.useBy === null ? null : addDays(days.useBy, by),
    });
    const [passedWas, passedIs] = [extended(was), extended(is)];
    this.#moved.set(
      this.#keyOf(carryOver.typeId, protectorTypeId, passedWas),
      passedIs,
    );
    return { was: passedWas.useBy, is: passedIs.useBy };
  }

  /** What days stored as `was`, passing on, are now: none where they didn't move. */
  of(typeId: string, protectorTypeId: string | null, was: CarriedDays) {
    return this.#moved.get(this.#keyOf(typeId, protectorTypeId, was));
  }
}

/**
 * `moves` in an order each can be written in without meeting another still
 * to move, as an anchor is one Carry-over's alone: those going later from
 * the last, then those going earlier from the first.
 */
export function inMovingOrder<T>(
  moves: readonly T[],
  datesOf: (move: T) => { was: string; is: string },
): T[] {
  const ascending = (a: T, b: T) => (datesOf(a).was < datesOf(b).was ? -1 : 1);
  const later = (move: T) => datesOf(move).is > datesOf(move).was;
  return [
    ...moves.filter(later).sort(ascending).reverse(),
    ...moves.filter((move) => !later(move)).sort(ascending),
  ];
}

/** Gives the parts with these ids, in `trx`, their corrected use-by dates, all else about them kept. */
export async function correctUseBy(
  trx: Transaction<DB>,
  moves: readonly { id: string; was: string; is: string }[],
) {
  for (const { id, is } of inMovingOrder(moves, (move) => move)) {
    await trx
      .updateTable("carryOverProtectedDays")
      .set({ useBy: is })
      .where("id", "=", id)
      .execute();
  }
}
