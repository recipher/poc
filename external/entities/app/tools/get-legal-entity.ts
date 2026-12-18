import { defineTool, listSize, notFound } from "@poc/tools";
import { z } from "zod";

import {
  legalEntityViewAs,
  listPayGroupsSeenAs,
} from "../data/legal-entity-access.server.ts";
import { payGroupLink } from "../lib/pages.ts";
import { payDateStructureInWords, payFrequencies } from "../lib/pay-groups.ts";
import type { EntitiesToolContext } from "./context.server.ts";
import {
  legalEntityFields,
  legalEntityFieldsOf,
} from "./legal-entity-fields.ts";
import { recordId } from "./record-id.ts";

/**
 * One Legal Entity, as its page shows it to the User, with the Pay groups
 * they may see: by the rules its page and its tabs ask (ADRs 0062 and
 * 0064), so a User who couldn't open the page gets the one refusal. It
 * returns no Holidays, Closures or Worked Holidays, so it carries none of
 * Holidays' data.
 */
export const getLegalEntity = defineTool({
  name: "get_legal_entity",
  description: [
    "One Legal Entity by its id: its legal name, Country, Region, registration number, the Account it belongs to (null for an Internal one, which is ours) and whether it's Archived, with its Pay groups, each with how often and when it's paid.",
    `\`payGroups.total\` is the exact number of its Pay groups the User can see, of which at most ${listSize} are returned, open ones first.`,
    "Use it to answer how an Account's Workers are paid. Find the id with find_legal_entities first: it takes no name.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    id: recordId.describe("The Legal Entity's id, from find_legal_entities."),
  }),
  output: z.object({
    ...legalEntityFields,
    payGroups: z.object({
      total: z.number(),
      items: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          frequency: z.enum(payFrequencies),
          payDates: z.string(),
          archived: z.boolean(),
          link: z.string(),
        }),
      ),
    }),
  }),
  async run({ id }, { entities, asker }: EntitiesToolContext) {
    const legalEntity = await entities.findLegalEntity(id);
    if (!legalEntity) return notFound("Legal Entity");
    const view = await legalEntityViewAs(
      entities,
      asker,
      legalEntity.belongsTo?.id ?? null,
      { legalEntityId: legalEntity.id },
    );
    if (!view) return notFound("Legal Entity");
    const payGroups = await listPayGroupsSeenAs(entities, view, legalEntity.id);
    return {
      ...legalEntityFieldsOf(legalEntity),
      payGroups: {
        total: payGroups.length,
        items: payGroups.slice(0, listSize).map((payGroup) => ({
          id: payGroup.id,
          name: payGroup.name,
          frequency: payGroup.frequency,
          payDates: payDateStructureInWords(payGroup),
          archived: payGroup.archived,
          // Whoever sees a Pay group here may open its Schedules.
          link: payGroupLink(payGroup.id),
        })),
      },
    };
  },
});
