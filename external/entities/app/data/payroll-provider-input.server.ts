import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  mostPayrollProviderNameCharacters,
  payrollProviderKinds,
  payrollProviderMessages as messages,
} from "../lib/payroll-providers";
import { regionInput, regionOfCountry } from "./region-input.server";

/**
 * What an Administrator submits to add a Payroll provider, as the form
 * sends it, trimmed: its name, as `payrollProviderName`, its kind, its
 * Country and its optional Region within it. The action is the authority: it parses with this and returns
 * its field errors. Server only, so the browser gets no zod.
 */
export const payrollProviderInput = z
  .object({
    payrollProviderName: z
      .string({ error: messages.name })
      .trim()
      .min(1, messages.name)
      .max(mostPayrollProviderNameCharacters, messages.shorterName),
    kind: z.enum(payrollProviderKinds, { error: messages.kind }),
    country: z.enum(countries, { error: messages.country }),
    region: regionInput,
  })
  .superRefine(...regionOfCountry)
  .transform(({ payrollProviderName, ...rest }) => ({
    name: payrollProviderName,
    ...rest,
  }));

/** A Payroll provider's fields, parsed: what `addPayrollProvider` takes. */
export type PayrollProviderInput = z.output<typeof payrollProviderInput>;
