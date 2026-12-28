// Erasing a Transfer, or a closed File request's title, for good (ADR 0113):
// what a page asks Files, and what Files answers.
import { z } from "zod";

/** The most characters a reason holds. */
export const maxEraseReasonLength = 1000;

/** Files' own paths for erasing: POST to them. */
export const eraseTransferPath = (id: string) => `/transfers/${id}/erase`;
export const eraseFileRequestTitlePath = (id: string) =>
  `/requests/${id}/erase`;

export const eraseRequestSchema = z.object({
  reason: z.string().trim().min(1).max(maxEraseReasonLength),
});

/** Why something wasn't erased, and what to say. */
export const eraseRefusals = {
  notPermitted: "Only an Administrator can erase this.",
  alreadyErased: "This has already been erased.",
  stillOpen:
    "This file request is still open. Complete or cancel it, then erase its title.",
} as const;

export type EraseRefusal = keyof typeof eraseRefusals;

/** What asking to erase answers: why not, if it wasn't. */
export interface EraseAnswer {
  failure?: EraseRefusal;
}
