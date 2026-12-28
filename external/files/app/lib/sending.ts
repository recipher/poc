// What the send form hands Files, and why Files may refuse it: shared by the
// form, its routes and Files' data.
import { z } from "zod";

import { fileKinds } from "./file-kinds.ts";
import {
  type CounterpartyType,
  counterpartyTypes,
  maxFileNameLength,
  maxFiles,
  maxMessageLength,
  maxTitleLength,
} from "./transfers.ts";

const counterpartySchema = z.object({
  type: z.enum(Object.keys(counterpartyTypes) as CounterpartyType[]),
  id: z.string().min(1),
});

/**
 * Whom a Transfer is to, and the Legal Entity it's about, or, for someone
 * with none, the Operations team that sends it. Never both.
 */
const recipientSchema = z.union([
  z.object({
    legalEntityId: z.string().min(1),
    operationsTeamId: z.undefined().optional(),
    counterparty: counterpartySchema,
  }),
  z.object({
    operationsTeamId: z.string().min(1),
    legalEntityId: z.undefined().optional(),
    counterparty: counterpartySchema,
  }),
]);

export type Recipient = z.infer<typeof recipientSchema>;

/** Asks for a link to upload one file, before Send makes a Transfer of it. */
export const uploadRequestSchema = recipientSchema.and(
  z.object({
    file: z.object({
      name: z.string(),
      size: z.int().nonnegative(),
      /** 32 bytes, in base64. */
      sha256: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
    }),
  }),
);

export type UploadRequest = z.infer<typeof uploadRequestSchema>;

/** Asks what to look at before sending files of these names, if any yet. */
export const reviewRequestSchema = recipientSchema.and(
  z.object({ fileNames: z.array(z.string()).max(maxFiles) }),
);

export type ReviewRequest = z.infer<typeof reviewRequestSchema>;

/** Sends the files already uploaded, each by its upload's receipt. */
export const sendRequestSchema = recipientSchema.and(
  z.object({
    title: z.string().trim().min(1).max(maxTitleLength),
    message: z.string().trim().max(maxMessageLength).default(""),
    files: z
      .array(
        z.object({
          name: z.string().max(maxFileNameLength),
          kind: z.enum(fileKinds),
          receipt: z.string(),
        }),
      )
      .min(1)
      .max(maxFiles),
  }),
);

export type SendRequest = z.infer<typeof sendRequestSchema>;

/** Why a file can't be uploaded, or a Transfer sent, and what to say. */
export const sendRefusals = {
  invalid: "Files couldn’t read that. Check the form and try again.",
  notPermitted: "Only members of the operations team can send these files.",
  teamArchived: "This operations team is archived. Choose another.",
  legalEntityArchived:
    "This legal entity is archived, so nothing new can be sent about it.",
  counterpartyArchived: "They’re archived, so nothing new can be sent to them.",
  notConnected:
    "They’re no longer connected to this legal entity. Choose who to send to again.",
  hasLegalEntity:
    "They have a legal entity. Choose it first, then who to send to.",
  nobodyToOpen:
    "Nobody there can open files yet. Ask an Administrator to add its people.",
  payrollToWorker:
    "A payroll input or payroll result can’t go to a worker, as it usually covers many people.",
  fileNotAllowed: "One of these files can’t be sent. Remove it and try again.",
  notArrived: "Some of the files didn’t arrive. Send them again.",
  alreadySent:
    "These files have already been sent. Look at your transfers before sending them again.",
} as const;

export type SendRefusal = keyof typeof sendRefusals;
