// Putting a mistake right (ADR 0115): the receiving side says a Transfer
// isn't for them, the sending side answers, or says so later by itself, and
// whoever downloaded a Misdelivery says what became of their copies. What a
// page asks Files, and what Files answers.
import { z } from "zod";

import { transferSideSchema } from "./downloads.ts";
import {
  maxRecallNoteLength,
  type RecallReason,
  recallReasons,
} from "./recalling.ts";
import type { TransferStatus } from "./transfers.ts";

export const mistakeReasons = {
  wrong_recipient: recallReasons.wrong_recipient,
  wrong_file: recallReasons.wrong_file,
} as const satisfies Partial<Record<RecallReason, string>>;

export type MistakeReason = keyof typeof mistakeReasons;

export const isMistake = (reason: RecallReason): reason is MistakeReason =>
  Object.hasOwn(mistakeReasons, reason);

export type ReportAnswer = "right" | "mistake";

export const mistakePath = (id: string) => `/transfers/${id}/mistake`;

/** The side the User acts as, since someone may be on both. */
const side = transferSideSchema;
const note = z.string().trim().max(maxRecallNoteLength).default("");

export const mistakeRequestSchema = z.discriminatedUnion("act", [
  z.object({ act: z.literal("report"), side, note }),
  z.object({ act: z.literal("right"), side, note }),
  // It was a mistake: whether or not it was Reported, and has ended.
  z.object({
    act: z.literal("mistake"),
    side,
    reason: z.enum(Object.keys(mistakeReasons) as MistakeReason[]),
    note,
  }),
  z.object({ act: z.literal("deleted"), side }),
  z.object({
    act: z.literal("cannotConfirm"),
    side,
    note: note.pipe(z.string().min(1)),
  }),
  // An Administrator, who is on neither side, has dealt with one person's
  // copies another way, and says how.
  z.object({
    act: z.literal("settle"),
    /** Whose, by their Auth0 id. */
    userId: z.string().min(1),
    note: note.pipe(z.string().min(1)),
  }),
]);

export type MistakeRequest = z.infer<typeof mistakeRequestSchema>;

/** The statuses one can be Reported at: any its receiving side still sees. */
export const reportableStatuses = [
  "available",
  "expired",
] as const satisfies TransferStatus[];

export const isReportable = (status: TransferStatus): boolean =>
  (reportableStatuses as readonly TransferStatus[]).includes(status);

export const mistakeRefusals = {
  notPermitted: "You can’t do this.",
  finished: "This transfer has already ended.",
  alreadyReported: "Someone on your side has already said this.",
  notReported: "This has already been answered.",
  alreadyMistake: "This has already been marked as a misdelivery.",
  alreadyConfirmed: "You’ve already told us you deleted your copies.",
  alreadySettled: "These copies have already been confirmed or settled.",
} as const;

export type MistakeRefusal = keyof typeof mistakeRefusals;

export interface MistakeAnswer {
  failure?: MistakeRefusal;
}
