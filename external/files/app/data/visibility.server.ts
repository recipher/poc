// What each side of a Transfer may know of it. A sending side always sees
// what it sent. The receiving side learns of one only once it has been
// Available, and loses what was in it after a recall or an Erase (ADR 0115).
// An Administrator sees every one, but as themselves, never as a side.
import { type ExpressionBuilder, type Selectable } from "kysely";

import type { DB, Transfers } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import type { TransferSide, TransferStatus } from "../lib/transfers.ts";

/**
 * Whether `side`'s people may know that `transfer` exists. Our staff also
 * see that one sent to them was Refused, to help its sender, and that it was
 * Erased after that, but a Counterparty never does.
 */
export const isSeenBy = (
  {
    direction,
    status,
    availableAt,
    erasedFrom,
  }: Pick<
    Selectable<Transfers>,
    "direction" | "status" | "availableAt" | "erasedFrom"
  >,
  side: TransferSide,
): boolean =>
  receivingSide(direction) !== side ||
  availableAt !== null ||
  (side === "operations_team" &&
    (status === "refused" || erasedFrom === "refused"));

/** `isSeenBy`, for a query of `transfers`: change the two together. */
export const seenBy =
  (side: TransferSide) => (eb: ExpressionBuilder<DB, "transfers">) =>
    eb.or([
      eb("transfers.direction", "=", side === "operations_team" ? "out" : "in"),
      eb("transfers.availableAt", "is not", null),
      ...(side === "operations_team"
        ? [
            eb("transfers.status", "=", "refused"),
            eb("transfers.erasedFrom", "=", "refused"),
          ]
        : []),
    ]);

/** The statuses that take what a Transfer held from its receiving side. */
const hiddenOnce = ["recalled", "erased"] as const satisfies TransferStatus[];

/**
 * Whether what `transfer` held is hidden from `side`: its title, message and
 * file names. What's left is its status, when, its File kinds and that
 * side's own Downloads.
 */
export const isHiddenFrom = (
  { direction, status }: Pick<Selectable<Transfers>, "direction" | "status">,
  side: TransferSide,
): boolean =>
  receivingSide(direction) === side &&
  (hiddenOnce as readonly TransferStatus[]).includes(status);

/**
 * `isHiddenFrom`, for a query of `transfers`, so that a search never matches
 * what it hides: change the two together.
 */
export const hiddenFrom =
  (side: TransferSide) => (eb: ExpressionBuilder<DB, "transfers">) =>
    eb.and([
      eb("transfers.direction", "=", side === "operations_team" ? "in" : "out"),
      eb("transfers.status", "in", hiddenOnce),
    ]);
