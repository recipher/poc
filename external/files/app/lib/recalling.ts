// Taking a Transfer back (ADR 0115): what a page asks Files, and what Files
// answers.
import { z } from "zod";

import { transferSideSchema } from "./downloads.ts";
import type { TransferSide, TransferStatus } from "./transfers.ts";

export const recallReasons = {
  wrong_recipient: "Wrong recipient",
  wrong_file: "Wrong file",
  no_longer_needed: "No longer needed",
} as const;

export type RecallReason = keyof typeof recallReasons;

export const maxRecallNoteLength = 1000;

export const recallNoteReaders: Record<TransferSide, string> = {
  operations_team: "Only our side sees it.",
  counterparty: "Only your side and our Administrators see it.",
};

export const recallPath = (id: string) => `/transfers/${id}/recall`;

export const recallRequestSchema = z.object({
  /** The side the User acts as, since someone may be on both. */
  side: transferSideSchema,
  reason: z.enum(Object.keys(recallReasons) as RecallReason[]),
  note: z.string().trim().max(maxRecallNoteLength).default(""),
});

export type RecallRequest = z.infer<typeof recallRequestSchema>;

export const isRecallable = (status: TransferStatus): boolean =>
  status === "checking" || status === "available";

export const recallRefusals = {
  notPermitted: "You can’t recall this transfer.",
  finished: "This transfer has already ended, so it can’t be recalled.",
  // Recalling it as no longer needed would leave what they said unanswered.
  reported:
    "They’ve said this isn’t for them. Say whether it was a mistake instead.",
} as const;

export type RecallRefusal = keyof typeof recallRefusals;

export interface RecallAnswer {
  failure?: RecallRefusal;
}
