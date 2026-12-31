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

const toUsSchema = z.object({
  from: counterpartySchema,
  legalEntityId: z.string().min(1).nullable(),
});

export type ToUs = z.infer<typeof toUsSchema>;

const answerSchema = z.object({ fileRequestId: z.string().min(1) });

export type AnswerTo = z.infer<typeof answerSchema>;

export type Ends = Recipient | ToUs | AnswerTo;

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

export const reviewRequestSchema = recipientSchema.and(
  z.object({ fileNames: z.array(z.string()).max(maxFiles) }),
);

export type ReviewRequest = z.infer<typeof reviewRequestSchema>;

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

export const sendRequestSchema = recipientSchema.and(contentsSchema);

export const sendToUsRequestSchema = z
  .union([toUsSchema, answerSchema])
  .and(contentsSchema);

export type SendRequest = z.infer<
  typeof sendRequestSchema | typeof sendToUsRequestSchema
>;

export const sendRefusals = {
  invalid: "Files couldn’t read that. Check the form and try again.",
  notPermitted: "Only members of the Operations team can send these files.",
  teamArchived: "This Operations team is Archived. Choose another.",
  notPayrollTeam: "Only a Payroll team can send files. Choose one.",
  legalEntityArchived:
    "This Legal Entity is Archived, so nothing new can be sent about it.",
  counterpartyArchived: "They’re Archived, so nothing new can be sent to them.",
  notConnected:
    "They’re no longer Connected to this Legal Entity. Choose who to send to again.",
  hasLegalEntity:
    "They have a Legal Entity. Choose it first, then who to send to.",
  noOverseasBasis:
    "This Payroll provider is outside the UK and has no Overseas basis in force, so nothing can be sent to it. An Administrator can record one.",
  nobodyToOpen:
    "Nobody there can open files yet. Ask an Administrator to add its people.",
  notOnSide: "You no longer have access to send these files.",
  senderArchived:
    "Your record here is Archived, so nothing new can be sent. You keep what you already have.",
  senderNotConnected:
    "You’re not Connected to a Legal Entity these files could be about, so nothing new can be sent.",
  legalEntityNeeded: "Choose which Legal Entity these files are about.",
  requestClosed:
    "Our team has closed this request, so it can’t be answered now. You can still send these files without it.",
  payrollToWorker:
    "A payroll input or payroll result can’t go to a Worker, as it usually covers many people.",
  fileNotAllowed: "One of these files can’t be sent. Remove it and try again.",
  notArrived: "Some of the files didn’t arrive. Send them again.",
  alreadySent:
    "These files have already been sent. Look at your Transfers before sending them again.",
} as const;

export type SendRefusal = keyof typeof sendRefusals;
