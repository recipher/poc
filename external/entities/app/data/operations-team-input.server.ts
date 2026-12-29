import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  mostOperationsTeamNameCharacters,
  operationsTeamMessages as messages,
} from "../lib/operations-teams";
import { regionInput, regionOfCountry } from "./region-input.server";

export const operationsTeamInput = z
  .object({
    operationsTeamName: z
      .string({ error: messages.name })
      .trim()
      .min(1, messages.name)
      .max(mostOperationsTeamNameCharacters, messages.shorterName),
    country: z.enum(countries, { error: messages.country }),
    region: regionInput,
  })
  .superRefine(...regionOfCountry)
  .transform(({ operationsTeamName, ...rest }) => ({
    name: operationsTeamName,
    ...rest,
  }));

export type OperationsTeamInput = z.output<typeof operationsTeamInput>;
