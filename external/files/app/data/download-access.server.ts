// Whether someone may download a Transfer's files now: every rule on it is
// `downloadRefusal`'s, which the page asks to offer a download, and
// `downloadFile` again, of the locked Transfer, before it hands a file over.
import type { Asker, AskOptions } from "@poc/fga";
import type { Selectable } from "kysely";

import type { Transfers } from "../../db/types.ts";
import { type DownloadRefusal, receivingSide } from "../lib/downloads.ts";
import { ukDateOf } from "../lib/file-kinds.ts";
import {
  lacksOverseasBasis,
  type ProviderBasis,
} from "../lib/overseas-basis.ts";
import type { CounterpartyRef, TransferSide } from "../lib/transfers.ts";
import { isReported, isSeenBy } from "./visibility.server.ts";

/**
 * Whether `asker`'s User is on `side` of a Transfer between the Operations
 * team `teamId` and `counterparty` now, as FGA says (ADR 0111). A Transfer
 * with no team has nobody on ours, Administrators included.
 */
export async function isOnSide(
  asker: Asker,
  {
    teamId,
    counterparty,
  }: { teamId: string | null; counterparty: CounterpartyRef },
  side: TransferSide,
  options?: AskOptions,
): Promise<boolean> {
  if (side === "counterparty") {
    const { type, id } = counterparty;
    return asker.check(`${type}:${id}`, "can_exchange_files", options);
  }
  return (
    teamId !== null &&
    asker.check(`operations_team:${teamId}`, "can_exchange_files", options)
  );
}

/**
 * Why someone acting as `side` can't download `transfer`'s files now, or
 * `undefined` if they can. `onSide` is `isOnSide`'s answer about them, and a
 * Payroll provider's Overseas basis comes from its Copy.
 */
export function downloadRefusal(
  transfer: Pick<
    Selectable<Transfers>,
    | "direction"
    | "status"
    | "expiresOn"
    | "availableAt"
    | "reportedAt"
    | "erasedFrom"
    | "counterpartyType"
  > &
    ProviderBasis,
  side: TransferSide,
  onSide: boolean,
  now = new Date(),
): DownloadRefusal | undefined {
  if (!onSide) return "notPermitted";
  // Someone who may not know of it is told what someone with no access is.
  if (!isSeenBy(transfer, side)) return "notPermitted";
  const { direction, status, expiresOn, counterpartyType } = transfer;
  // Its last day ends downloads, whether or not it's been made Expired since.
  if (status !== "available" || ukDateOf(now) > expiresOn) return "unavailable";
  // Before a basis, which nobody should be told to wait for.
  if (receivingSide(direction) === side && isReported(transfer)) {
    return "reported";
  }
  // Only what we sent goes abroad: a provider keeps what it sent us itself.
  return counterpartyType === "payroll_provider" &&
    side === "counterparty" &&
    receivingSide(direction) === side &&
    lacksOverseasBasis(transfer, now)
    ? "noOverseasBasis"
    : undefined;
}
