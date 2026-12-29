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

export const counterpartySchema = z.object({
  type: z.enum(Object.keys(counterpartyTypes) as CounterpartyType[]),
  id: z.string().min(1),
});

/**
 * Whom a Transfer is to, and the Legal Entity it's about, or, for someone
 * with none, the Operations team that sends it. Never both.
 */
export const recipientSchema = z.union([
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

/**
 * What one of a Counterparty's people sends us: which Counterparty they send
 * it for, and the Legal Entity it's about, or `null` for one with none.
 */
const toUsSchema = z.object({
  from: counterpartySchema,
  legalEntityId: z.string().min(1).nullable(),
});

export type ToUs = z.infer<typeof toUsSchema>;

/**
 * What one of a Counterparty's people sends us in answer to a File request,
 * which says the rest: whom it's from, and what it's about.
 */
const answerSchema = z.object({ fileRequestId: z.string().min(1) });

export type AnswerTo = z.infer<typeof answerSchema>;

/** The two ends of a Transfer about to be sent, whichever side sends it. */
export type Ends = Recipient | ToUs | AnswerTo;

/** Asks for a link to upload one file, before Send makes a Transfer of it. */
export const uploadRequestSchema = z
  .union([recipientSchema, toUsSchema, answerSchema])
  .and(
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

/** What either side's form sends: its words, and each upload's receipt. */
const contentsSchema = z.object({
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
});

/** Sends the files already uploaded, as our staff. */
export const sendRequestSchema = recipientSchema.and(contentsSchema);

/** The same, as a Counterparty. */
export const sendToUsRequestSchema = z
  .union([toUsSchema, answerSchema])
  .and(contentsSchema);

export type SendRequest = z.infer<
  typeof sendRequestSchema | typeof sendToUsRequestSchema
>;

/** Why a file can't be uploaded, or a Transfer sent, and what to say. */
export const sendRefusals = {
  invalid: "Files couldn’t read that. Check the form and try again.",
  notPermitted: "Only members of the operations team can send these files.",
  teamArchived: "This operations team is archived. Choose another.",
  notPayrollTeam: "Only a payroll team can send files. Choose one.",
  legalEntityArchived:
    "This legal entity is archived, so nothing new can be sent about it.",
  counterpartyArchived: "They’re archived, so nothing new can be sent to them.",
  notConnected:
    "They’re no longer connected to this legal entity. Choose who to send to again.",
  hasLegalEntity:
    "They have a legal entity. Choose it first, then who to send to.",
  noOverseasBasis:
    "This payroll provider is outside the UK and has no overseas basis in force, so nothing can be sent to it. An Administrator can record one.",
  nobodyToOpen:
    "Nobody there can open files yet. Ask an Administrator to add its people.",
  // The next five are for a Counterparty's own people.
  notOnSide: "You no longer have access to send these files.",
  senderArchived:
    "Your record here is archived, so nothing new can be sent. You keep what you already have.",
  senderNotConnected:
    "You’re not connected to a legal entity these files could be about, so nothing new can be sent.",
  legalEntityNeeded: "Choose which legal entity these files are about.",
  requestClosed:
    "Our team has closed this request, so it can’t be answered now. You can still send these files without it.",
  payrollToWorker:
    "A payroll input or payroll result can’t go to a worker, as it usually covers many people.",
  fileNotAllowed: "One of these files can’t be sent. Remove it and try again.",
  notArrived: "Some of the files didn’t arrive. Send them again.",
  alreadySent:
    "These files have already been sent. Look at your transfers before sending them again.",
} as const;

export type SendRefusal = keyof typeof sendRefusals;
