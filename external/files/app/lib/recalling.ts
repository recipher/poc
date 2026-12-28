// Taking a Transfer back (ADR 0115): what a page asks Files, and what Files
// answers.
import { z } from "zod";

import { transferSideSchema } from "./downloads.ts";
import type { TransferSide, TransferStatus } from "./transfers.ts";

/** Why a sending side takes one back, as it chooses. */
export const recallReasons = {
  wrong_recipient: "Wrong recipient",
  wrong_file: "Wrong file",
  no_longer_needed: "No longer needed",
} as const;

export type RecallReason = keyof typeof recallReasons;

/** The most characters a note holds. */
export const maxRecallNoteLength = 1000;

/** Who reads the note, for those on `side`, which writes it. */
export const recallNoteReaders: Record<TransferSide, string> = {
  operations_team: "Only our side sees it.",
  counterparty: "Only your side and our Administrators see it.",
};

/** Files' own path for recalling the Transfer `id`: POST to it. */
export const recallPath = (id: string) => `/transfers/${id}/recall`;

export const recallRequestSchema = z.object({
  /** The side the User acts as, since someone may be on both. */
  side: transferSideSchema,
  reason: z.enum(Object.keys(recallReasons) as RecallReason[]),
  note: z.string().trim().max(maxRecallNoteLength).default(""),
});

export type RecallRequest = z.infer<typeof recallRequestSchema>;

/** Whether one that stands at `status` can still be recalled. */
export const isRecallable = (status: TransferStatus): boolean =>
  status === "checking" || status === "available";

/** Why a Transfer wasn't recalled, and what to say. */
export const recallRefusals = {
  notPermitted: "You can’t recall this transfer.",
  finished: "This transfer has already ended, so it can’t be recalled.",
  // Recalling it as no longer needed would leave what they said unanswered.
  reported:
    "They’ve said this isn’t for them. Say whether it was a mistake instead.",
} as const;

export type RecallRefusal = keyof typeof recallRefusals;

/** What asking for a recall answers: why not, if it wasn't recalled. */
export interface RecallAnswer {
  failure?: RecallRefusal;
}
