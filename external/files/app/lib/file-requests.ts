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

export const newFileRequestPath = "/requests/new";
export const fileRequestPath = (id: string) => `/requests/${id}`;
export const editFileRequestPath = (id: string) =>
  `${fileRequestPath(id)}/edit`;

export const isOverdue = (
  { status, dueOn }: { status: FileRequestStatus; dueOn: string | null },
  now = new Date(),
): boolean => status === "open" && dueOn !== null && dueOn < ukDateOf(now);

export const wantedSchema = z.object({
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

export const askSchema = recipientSchema.and(wantedSchema);

export type AskRequest = z.infer<typeof askSchema>;

export const closeSchema = z.object({
  closeAs: z.enum(["completed", "cancelled"]),
});

export type CloseRequest = z.infer<typeof closeSchema>;

export const fileRequestRefusals = {
  notPermitted:
    "Only members of the Operations team can make or change its File requests.",
  teamArchived: "This Operations team is Archived. Choose another.",
  notPayrollTeam: "Only a Payroll team can ask for files. Choose one.",
  legalEntityArchived:
    "This Legal Entity is Archived, so nothing new can be asked for about it.",
  counterpartyArchived:
    "They’re Archived, so nothing new can be asked of them.",
  notConnected:
    "They’re no longer Connected to this Legal Entity. Choose who to ask again.",
  hasLegalEntity: "They have a Legal Entity. Choose it first, then who to ask.",
  nobodyToOpen:
    "Nobody there can use Files yet. Ask an Administrator to add its people.",
  duePast: "Choose a due date that hasn’t passed.",
  closed: "This File request has already been Completed or Cancelled.",
} as const;

export type FileRequestRefusal = keyof typeof fileRequestRefusals;

export interface FileRequestAnswer {
  failure?: FileRequestRefusal;
}

/** Whether what's been sent in answer counts, or was all Refused. */
export type AnswerState = "answered" | "refused" | null;

export const wantedText = (kinds: readonly FileKind[]) =>
  kinds.map(fileKindLabel).join(", ");
