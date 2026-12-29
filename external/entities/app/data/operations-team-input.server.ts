import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  mostOperationsTeamNameCharacters,
  offeredTeamKinds,
  operationsTeamMessages as messages,
  teamKinds,
  type TeamKind,
} from "../lib/operations-teams";
import { regionInput, regionOfCountry } from "./region-input.server";

/** The fields both Add and Edit submit. */
const shared = {
  operationsTeamName: z
    .string({ error: messages.name })
    .trim()
    .min(1, messages.name)
    .max(mostOperationsTeamNameCharacters, messages.shorterName),
  country: z.enum(countries, { error: messages.country }),
  region: regionInput,
};

/** The parsed fields, its name as the data module calls it. */
const named = <Fields extends { operationsTeamName: string }>({
  operationsTeamName,
  ...rest
}: Fields) => ({ name: operationsTeamName, ...rest });

/**
 * What an Administrator submits to add an Operations team, as the form
 * sends it, trimmed: its name, as `operationsTeamName`, its Team kind, one
 * the form offers, its Country and its optional Region within it. The action
 * is the authority: it parses with this and returns its field errors. Server
 * only, so the browser gets no zod.
 */
export const operationsTeamInput = z
  .object({
    ...shared,
    kind: z.enum(offeredTeamKinds, { error: messages.kind }),
  })
  .superRefine(...regionOfCountry)
  .transform(named);

/**
 * What they submit to edit one: the same, but for its Team kind, which the
 * form doesn't send. A kind that's sent is parsed all the same, for
 * `editOperationsTeam` to refuse one that isn't the team's.
 */
export const operationsTeamEdit = z
  .object({
    ...shared,
    kind: z.enum(teamKinds, { error: messages.fixedKind }).optional(),
  })
  .superRefine(...regionOfCountry)
  .transform(named);

/** An Operations team's fields to edit, parsed. */
export type OperationsTeamEdit = z.output<typeof operationsTeamEdit>;

/**
 * An Operations team's fields, parsed: what `addOperationsTeam` takes, of
 * any Team kind, those the form doesn't offer included.
 */
export type OperationsTeamInput = Omit<OperationsTeamEdit, "kind"> & {
  kind: TeamKind;
};
