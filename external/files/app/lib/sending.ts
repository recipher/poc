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

/** Whom a Transfer is to, and which Legal Entity it's about. */
const recipientSchema = z.object({
  legalEntityId: z.string().min(1),
  counterparty: z.object({
    type: z.enum(Object.keys(counterpartyTypes) as CounterpartyType[]),
    id: z.string().min(1),
  }),
});

export type Recipient = z.infer<typeof recipientSchema>;

/** Asks for a link to upload one file, before Send makes a Transfer of it. */
export const uploadRequestSchema = recipientSchema.extend({
  file: z.object({
    name: z.string(),
    size: z.int().nonnegative(),
    /** 32 bytes, in base64. */
    sha256: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  }),
});

export type UploadRequest = z.infer<typeof uploadRequestSchema>;

/** Sends the files already uploaded, each by its upload's receipt. */
export const sendRequestSchema = recipientSchema.extend({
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

export type SendRequest = z.infer<typeof sendRequestSchema>;

/** Why a file can't be uploaded, or a Transfer sent, and what to say. */
export const sendRefusals = {
  invalid: "Files couldn’t read that. Check the form and try again.",
  notPermitted:
    "Only members of the operations team for this legal entity can send files about it.",
  notConnected:
    "They’re no longer connected to this legal entity. Choose who to send to again.",
  fileNotAllowed: "One of these files can’t be sent. Remove it and try again.",
  notArrived: "Some of the files didn’t arrive. Send them again.",
  alreadySent:
    "These files have already been sent. Look at your transfers before sending them again.",
} as const;

export type SendRefusal = keyof typeof sendRefusals;
