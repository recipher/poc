import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  mostOperationsTeamNameCharacters,
  operationsTeamMessages as messages,
} from "../lib/operations-teams";
import { regionInput, regionOfCountry } from "./region-input.server";

/**
 * What an Administrator submits to add or edit an Operations team, as the
 * form sends it, trimmed: its name, as `operationsTeamName`, its Country
 * and its optional Region within it. The action is the authority: it
 * parses with this and returns its field errors. Server only, so the
 * browser gets no zod.
 */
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

/** An Operations team's fields, parsed: what `addOperationsTeam` takes. */
export type OperationsTeamInput = z.output<typeof operationsTeamInput>;
