// Erasing a Transfer, or a closed File request's title, for good (ADR 0113):
// what a page asks Files, and what Files answers.
import { z } from "zod";

export const maxEraseReasonLength = 1000;

export const eraseTransferPath = (id: string) => `/transfers/${id}/erase`;
export const eraseFileRequestTitlePath = (id: string) =>
  `/requests/${id}/erase`;

export const eraseRequestSchema = z.object({
  reason: z.string().trim().min(1).max(maxEraseReasonLength),
});

export const eraseRefusals = {
  notPermitted: "Only an Administrator can erase this.",
  alreadyErased: "This has already been Erased.",
  stillOpen:
    "This File request is still Open. Complete or cancel it, then erase its title.",
} as const;

export type EraseRefusal = keyof typeof eraseRefusals;

export interface EraseAnswer {
  failure?: EraseRefusal;
}
