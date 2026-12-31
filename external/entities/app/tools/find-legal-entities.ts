import {
  defineTool,
  listSize,
  note,
  notFound,
  pageFields,
  pageNumber,
  recordId,
  refuse,
  searchText,
} from "@poc/tools";
import { isCountry } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  listFilterAs,
  offersBelongsTo,
} from "../data/legal-entity-access.server.ts";
import type { EntitiesToolContext } from "./context.server.ts";
import { coverage } from "./coverage.ts";
import {
  legalEntityFields,
  legalEntityFieldsOf,
} from "./legal-entity-fields.ts";

const covers = coverage({
  all: "This covers every Legal Entity.",
  visible:
    "This covers only the Legal Entities the User can see, which may not be every Legal Entity.",
});

/**
 * What a result by an Account says when it has an Internal Legal Entity, so
 * that `total` never passes for a count of the Account's own.
 */
const employersOfRecord =
  "`total` counts every Legal Entity here. One whose `account` is null doesn't belong to the Account: it's an Internal one, ours, that pays some of its Workers as their Employer of record. Say so of each, and never count it as the Account's own.";

/**
 * Searches and counts the Legal Entities the User may see, as Entities'
 * list does: by the same data function, the same FGA list (ADRs 0035 and
 * 0062) and the same rule for what Belongs to offers, so it finds no Legal
 * Entity the list wouldn't, and for a Payroll provider's member those the
 * provider runs, or runs a Pay group of (ADR 0110). A legal name is matched here and nowhere else:
 * every other Tool and filter takes the id this returns.
 */
export const findLegalEntities = defineTool({
  name: "find_legal_entities",
  description: [
    "Searches and counts Legal Entities, which pay Workers through their Pay groups, by legal name or registration number, the Account they belong to, Country and whether they're Archived, among those the User can see.",
    "`total` is the exact number that match, however many rows are returned: use it to answer how many.",
    `Returns at most ${listSize} Legal Entities a page, by legal name, each with its id and a link to its page.`,
    "`account` is null for an Internal Legal Entity, one of our own, which belongs to no Account.",
    "Filtered by an Account, it finds the Legal Entities belonging to it and any Internal one that pays its Workers as their Employer of record.",
    "Use it to find a Legal Entity's id from its name, which other tools take. To filter by an Account, find the Account's id first.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    query: searchText.describe(
      "Text a Legal Entity's legal name or registration number contains, ignoring case. Leave out for every Legal Entity.",
    ),
    account: recordId
      .optional()
      .describe(
        "An Account's id, for the Legal Entities belonging to it and its Workers' Employers of record only, or `internal` for the Internal ones only.",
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
    page: pageNumber.describe("The page of matches, from 1."),
  }),
  output: z.object({
    note,
    ...pageFields,
    legalEntities: z.array(z.object(legalEntityFields)),
  }),
  async run(
    { query = "", account, ...filters },
    { entities, asker }: EntitiesToolContext,
  ) {
    const filter = await listFilterAs(entities, asker);
    const { viewable } = filter;
    if (
      account !== undefined &&
      !offersBelongsTo(account, await entities.listBelongsTo(filter))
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
      ...filter,
      size: listSize,
    });
    return {
      // An Account's, and the Internal ones, are all there are of them to
      // whoever may filter by them, but for a Payroll team's member, who
      // sees those their team operates (ADR 0127).
      ...(account === undefined ||
      !(viewable === "all" || viewable.includes(account))
        ? { note: covers(viewable) }
        : account !== "internal" &&
            found.legalEntities.some(({ belongsTo }) => belongsTo === null)
          ? { note: employersOfRecord }
          : {}),
      total: found.total,
      page: found.page,
      pages: found.pages,
      legalEntities: found.legalEntities.map((legalEntity) =>
        legalEntityFieldsOf(legalEntity, {
          accountLinked:
            viewable === "all" ||
            viewable.includes(legalEntity.belongsTo?.id ?? ""),
        }),
      ),
    };
  },
});
