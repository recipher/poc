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

export const isOverdue = (
  { status, dueOn }: { status: FileRequestStatus; dueOn: string | null },
  now = new Date(),
): boolean => status === "open" && dueOn !== null && dueOn < ukDateOf(now);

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

export const isComplete = ({ title, kinds }: Wanted) =>
  title.trim() !== "" && kinds.length > 0;

export const askSchema = recipientSchema.and(wantedSchema);

export type AskRequest = z.infer<typeof askSchema>;

export const changeSchema = z.union([
  z.object({ closeAs: z.enum(["completed", "cancelled"]) }),
  wantedSchema,
]);

export const fileRequestRefusals = {
  notPermitted:
    "Only members of the operations team can make or change its file requests.",
  teamArchived: "This operations team is archived. Choose another.",
  notPayrollTeam: "Only a payroll team can ask for files. Choose one.",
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

export interface FileRequestAnswer {
  failure?: FileRequestRefusal;
}

/** Whether what's been sent in answer counts, or was all Refused. */
export type AnswerState = "answered" | "refused" | null;

export const wantedText = (kinds: readonly FileKind[]) =>
  kinds.map(fileKindLabel).join(", ");
