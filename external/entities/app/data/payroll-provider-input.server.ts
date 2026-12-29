import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  mostPayrollProviderNameCharacters,
  payrollProviderKinds,
  payrollProviderMessages as messages,
} from "../lib/payroll-providers";
import { regionInput, regionOfCountry } from "./region-input.server";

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

export type PayrollProviderInput = z.output<typeof payrollProviderInput>;
