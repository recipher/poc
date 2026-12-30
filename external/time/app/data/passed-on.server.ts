import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { type CarryOver, useByAfter } from "../lib/carry-overs.ts";
import { addDays, endless } from "../lib/days.ts";
import type { LeaveYearEnding } from "../lib/leave-year.ts";
import {
  partKeyOf,
  type StoredCarryOverPart,
} from "./protected-days.server.ts";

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

/**
 * Those of `moves` that `parts`, all of one Carry-over's, have room for: never
 * one to days and a date another part holds. That one takes its days as the
 * Carry-over is filled again, and it's left holding none.
 */
export function withRoom<
  T extends { id: string; was: CarriedDays; is: CarriedDays },
>(parts: readonly StoredCarryOverPart[], moves: readonly T[]): T[] {
  const clashing = moves.find((move) => {
    const { protectorTypeId, passing } = parts.find(
      ({ id }) => id === move.id,
    )!;
    return parts.some(
      (other) =>
        other.id !== move.id &&
        partKeyOf({
          ...other,
          ...moves.find(({ id }) => id === other.id)?.is,
        }) === partKeyOf({ protectorTypeId, passing, ...move.is }),
    );
  });
  return clashing
    ? withRoom(
        parts,
        moves.filter((move) => move !== clashing),
      )
    : [...moves];
}

export interface CorrectedPart {
  id: string;
  was: CarriedDays;
  is: CarriedDays;
}

/**
 * Which of a Carry-over's stored `parts` have another use-by date now than
 * they were stored with: its own by `leaveYear`, which it's out of (ADR 0104),
 * and those passing through by what they were given where they came from.
 */
export function correctedParts(
  typeId: string,
  parts: readonly StoredCarryOverPart[],
  leaveYear: LeaveYearEnding,
  passedOn: PassedOn,
): CorrectedPart[] {
  const moves = parts.flatMap((part) => {
    const { id, protectorTypeId } = part;
    const was = { carriedFrom: part.carriedFrom!, useBy: part.useBy };
    const is = part.passing
      ? passedOn.of(typeId, protectorTypeId, was)
      : { ...was, useBy: useByAfter(leaveYear, part.expiryMonths) };
    return is && is.useBy !== was.useBy ? [{ id, was, is }] : [];
  });
  return withRoom(parts, moves);
}

/** Stores the new use-by dates of `corrected` parts, in `trx`, all else about them kept. */
export async function correctUseBy(
  trx: Transaction<DB>,
  corrected: readonly CorrectedPart[],
) {
  const moves = inMovingOrder(corrected, ({ was, is }) => ({
    was: was.useBy ?? endless,
    is: is.useBy ?? endless,
  }));
  for (const { id, is } of moves) {
    await trx
      .updateTable("carryOverProtectedDays")
      .set({ useBy: is.useBy })
      .where("id", "=", id)
      .execute();
  }
}
