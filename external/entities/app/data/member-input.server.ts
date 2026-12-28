import { toEmailKey } from "@poc/events";
import { z } from "zod";

import { memberEmailPattern, memberMessages as messages } from "../lib/members";
import {
  domainMessages,
  domainPattern,
  toDomain,
} from "../lib/payroll-provider-members";

/**
 * What an Administrator submits to add a member: their email, trimmed and
 * lowercased. Whether it's at a domain they may join from, and not a member
 * already, is the data's to say. Server only, so the browser gets no zod.
 */
export const memberInput = z.object({
  email: z
    .string({ error: messages.email })
    .trim()
    .min(1, messages.email)
    .regex(memberEmailPattern, messages.validEmail)
    .transform(toEmailKey),
});

/**
 * What an Administrator submits to list an email domain on a Payroll
 * provider, trimmed and lowercased. Whether it may be is the data's to say.
 */
export const domainInput = z.object({
  domain: z
    .string({ error: domainMessages.domain })
    .transform(toDomain)
    .pipe(
      z
        .string()
        .min(1, domainMessages.domain)
        .regex(domainPattern, domainMessages.validDomain),
    ),
});
