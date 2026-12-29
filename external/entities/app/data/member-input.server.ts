import { toEmailKey } from "@poc/events";
import { z } from "zod";

import { memberEmailPattern, memberMessages as messages } from "../lib/members";
import {
  domainMessages,
  domainPattern,
  toDomain,
} from "../lib/payroll-provider-members";

export const memberInput = z.object({
  email: z
    .string({ error: messages.email })
    .trim()
    .min(1, messages.email)
    .regex(memberEmailPattern, messages.validEmail)
    .transform(toEmailKey),
});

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
