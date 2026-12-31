// Downloading one file of a Transfer (ADR 0112): what the page asks Files,
// what Files answers, and what each answer says to whoever asked.
import { z } from "zod";

import type { TransferDirection, TransferSide } from "./transfers.ts";

export const receivingSide = (direction: TransferDirection): TransferSide =>
  direction === "out" ? "counterparty" : "operations_team";

export const downloadPath = (fileId: string) =>
  `/transfers/files/${fileId}/download`;

export const fileIdSchema = z.ulid();

export const transferSideSchema = z.enum(["operations_team", "counterparty"]);

/** Which side the User is acting as: someone may be on both. */
export const downloadRequestSchema = z.object({ side: transferSideSchema });

export type DownloadRefusal =
  // Not on that side now, or it never had the file.
  | "notPermitted"
  // Recalled, Expired or otherwise over.
  | "unavailable"
  // Reported by the side that asks: it may open again.
  | "reported"
  // To a Payroll provider with no Overseas basis in force: it may open again.
  | "noOverseasBasis";

export type DownloadOutcome =
  "started" | "failed" | "signedOut" | DownloadRefusal;

/**
 * What the page says of each. It can't tell that a file arrived, only that
 * storage didn't answer with an error, so `started` never says that it did.
 */
export const downloadMessages: Record<DownloadOutcome, string> = {
  started: "Your Download should have started. If it hasn’t, try again.",
  failed: "The file couldn’t be downloaded. Try again.",
  unavailable: "This Transfer is no longer Available.",
  reported:
    "Someone on your side said this isn’t for you, so it can’t be downloaded until the sender answers.",
  noOverseasBasis:
    "You can’t download this for now, as we have no current legal basis on record for sending files to your Country. Ask the Operations team that sent it.",
  notPermitted: "You no longer have access to this file.",
  signedOut: "Your Session has ended. Sign in again to download this.",
};
