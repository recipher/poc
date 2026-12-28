// What a File request is made of (docs/glossary/files.md), what its forms hand
// Files, and why Files may refuse them: for its pages and its data alike.
import { isDate } from "@poc/ui/lib/date";
import { z } from "zod";

import {
  type FileKind,
  fileKindLabel,
  fileKinds,
  ukDateOf,
} from "./file-kinds.ts";
import { recipientSchema } from "./sending.ts";
import { maxTitleLength } from "./transfers.ts";

export const fileRequestStatuses = {
  open: "Open",
  completed: "Completed",
  cancelled: "Cancelled",
} as const;

export type FileRequestStatus = keyof typeof fileRequestStatuses;

/** Our staff's list of them, where they ask, and the page of one. */
export const fileRequestsPath = "/requests";
export const newFileRequestPath = "/requests/new";
export const fileRequestPath = (id: string) => `${fileRequestsPath}/${id}`;

/** Whether one is overdue: still Open after its due date, in UK time. */
export const isOverdue = (
  { status, dueOn }: { status: FileRequestStatus; dueOn: string | null },
  now = new Date(),
): boolean => status === "open" && dueOn !== null && dueOn < ukDateOf(now);

/** What our staff say they need, on asking and on an edit alike. */
const wantedSchema = z.object({
  title: z.string().trim().min(1).max(maxTitleLength),
  kinds: z
    .array(z.enum(fileKinds))
    .min(1)
    // Each once, in the order they're always listed in.
    .transform((asked) => fileKinds.filter((kind) => asked.includes(kind))),
  /** `YYYY-MM-DD`, or `null` for none. */
  dueOn: z.string().refine(isDate).nullable(),
});

export type Wanted = z.infer<typeof wantedSchema>;

/** Whether a form's `wanted` says enough to ask for. */
export const isComplete = ({ title, kinds }: Wanted) =>
  title.trim() !== "" && kinds.length > 0;

/** Asks a Counterparty for files, about a Legal Entity or as a team. */
export const askSchema = recipientSchema.and(wantedSchema);

export type AskRequest = z.infer<typeof askSchema>;

/** What a File request's page does to it. */
export const changeSchema = z.union([
  z.object({ closeAs: z.enum(["completed", "cancelled"]) }),
  wantedSchema,
]);

/** Why a File request can't be made or changed, and what to say. */
export const fileRequestRefusals = {
  invalid: "Files couldn’t read that. Check the form and try again.",
  notPermitted:
    "Only members of the operations team can make or change its file requests.",
  teamArchived: "This operations team is archived. Choose another.",
  legalEntityArchived:
    "This legal entity is archived, so nothing new can be asked for about it.",
  counterpartyArchived:
    "They’re archived, so nothing new can be asked of them.",
  notConnected:
    "They’re no longer connected to this legal entity. Choose who to ask again.",
  hasLegalEntity: "They have a legal entity. Choose it first, then who to ask.",
  nobodyToOpen:
    "Nobody there can use Files yet. Ask an Administrator to add its people.",
  duePast: "Choose a due date that hasn’t passed.",
  closed: "This file request has already been completed or cancelled.",
} as const;

export type FileRequestRefusal = keyof typeof fileRequestRefusals;

/** What its forms' actions answer: why not, if they refused. */
export interface FileRequestAnswer {
  failure?: FileRequestRefusal;
}

/** Whether what's been sent in answer counts, or was all Refused. */
export type AnswerState = "answered" | "refused" | null;

/** The File kinds wanted, in words, as "Payslip, Contract". */
export const wantedText = (kinds: readonly FileKind[]) =>
  kinds.map(fileKindLabel).join(", ");
