import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  mostOperationsTeamNameCharacters,
  operationsTeamMessages as messages,
  teamKinds,
} from "../lib/operations-teams";
import { regionInput, regionOfCountry } from "./region-input.server";

const shared = {
  operationsTeamName: z
    .string({ error: messages.name })
    .trim()
    .min(1, messages.name)
    .max(mostOperationsTeamNameCharacters, messages.shorterName),
  country: z.enum(countries, { error: messages.country }),
  region: regionInput,
};

const named = <Fields extends { operationsTeamName: string }>({
  operationsTeamName,
  ...rest
}: Fields) => ({ name: operationsTeamName, ...rest });

export const operationsTeamInput = z
  .object({
    ...shared,
    kind: z.enum(teamKinds, { error: messages.kind }),
  })
  .superRefine(...regionOfCountry)
  .transform(named);

/**
 * The form sends no Team kind: one that's sent is parsed for
 * `editOperationsTeam` to refuse, unless it's the team's.
 */
export const operationsTeamEdit = z
  .object({
    ...shared,
    kind: z.enum(teamKinds, { error: messages.fixedKind }).optional(),
  })
  .superRefine(...regionOfCountry)
  .transform(named);

export type OperationsTeamEdit = z.output<typeof operationsTeamEdit>;

export type OperationsTeamInput = z.output<typeof operationsTeamInput>;
