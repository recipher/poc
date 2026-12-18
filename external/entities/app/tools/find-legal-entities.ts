import { defineTool, listSize, note, notFound, refuse } from "@poc/tools";
import { isCountry } from "@poc/ui/lib/countries";
import { z } from "zod";

import { offersBelongsTo } from "../data/legal-entity-access.server.ts";
import type { EntitiesToolContext } from "./context.server.ts";
import {
  legalEntityFields,
  legalEntityFieldsOf,
} from "./legal-entity-fields.ts";
import { recordId } from "./record-id.ts";

/** What a result with no Account filter says it covers, by whose it is. */
const coverage = {
  all: "This covers every Legal Entity.",
  visible:
    "This covers only the Legal Entities the User can see, which may not be every Legal Entity.",
};

/**
 * Searches and counts the Legal Entities the User may see, as Entities'
 * list does: by the same data function, the same FGA list (ADRs 0035 and
 * 0062) and the same rule for what Belongs to offers, so it finds no Legal
 * Entity the list wouldn't. A legal name is matched here and nowhere else:
 * every other Tool and filter takes the id this returns.
 */
export const findLegalEntities = defineTool({
  name: "find_legal_entities",
  description: [
    "Searches and counts Legal Entities, which pay Workers through their Pay groups, by legal name or registration number, the Account they belong to, Country and whether they're Archived, among those the User can see.",
    "`total` is the exact number that match, however many rows are returned: use it to answer how many.",
    `Returns at most ${listSize} Legal Entities a page, by legal name, each with its id and a link to its page.`,
    "`account` is null for an Internal Legal Entity, one of our own, which belongs to no Account.",
    "Use it to find a Legal Entity's id from its name, which other tools take. To filter by an Account, find the Account's id first.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    query: z
      .string()
      .trim()
      .max(200)
      .optional()
      .describe(
        "Text a Legal Entity's legal name or registration number contains, ignoring case. Leave out for every Legal Entity.",
      ),
    account: recordId
      .optional()
      .describe(
        "An Account's id, for the Legal Entities belonging to it only, or `internal` for the Internal ones only.",
      ),
    country: z
      .string()
      .refine(isCountry, "Not a Country's two-letter code.")
      .optional()
      .describe(
        "A Country's two-letter code, such as GB, for its Legal Entities only.",
      ),
    archived: z
      .boolean()
      .optional()
      .describe(
        "true for the Archived Legal Entities only. Left out, Archived Legal Entities are left out.",
      ),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("The page of matches, from 1."),
  }),
  output: z.object({
    note,
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    legalEntities: z.array(z.object(legalEntityFields)),
  }),
  async run(
    { query = "", account, ...filters },
    { entities, asker }: EntitiesToolContext,
  ) {
    const viewable = await entities.viewableAccounts(asker);
    if (
      account !== undefined &&
      !offersBelongsTo(account, viewable, await entities.listAccounts(viewable))
    ) {
      return account === "internal"
        ? refuse(
            "The User can't see every Internal Legal Entity, so they can't be searched or counted on their own. Search without `account` for the ones the User can see.",
          )
        : notFound("Account");
    }
    const found = await entities.searchLegalEntities(query, {
      ...filters,
      belongsTo: account,
      viewable,
      size: listSize,
    });
    return {
      // An Account's, and the Internal ones, are all there are of them to
      // whoever may filter by them.
      ...(account === undefined
        ? { note: coverage[viewable === "all" ? "all" : "visible"] }
        : {}),
      total: found.total,
      page: found.page,
      pages: found.pages,
      // Every Legal Entity found is one the User may view, so may open.
      legalEntities: found.legalEntities.map(legalEntityFieldsOf),
    };
  },
});
