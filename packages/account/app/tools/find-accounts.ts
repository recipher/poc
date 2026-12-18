import { shellPath } from "@poc/frame/shell";
import { defineTool, listSize, note } from "@poc/tools";
import { countries, isCountry } from "@poc/ui/lib/countries";
import { z } from "zod";

import { accountStatuses, plans } from "../../db/values.ts";
import type { AccountToolContext } from "./context.server.ts";

/** This App's slug in the Shell, for an Account's link. */
const slug = "account";

/**
 * Searches and counts the Accounts the User may see, as Account's list
 * does: by the same data functions and the same FGA list (ADR 0035), so it
 * finds no Account the list wouldn't. An Account's name is matched here and
 * nowhere else: every other Tool and filter takes the id this returns.
 */
export const findAccounts = defineTool({
  name: "find_accounts",
  description: [
    "Searches and counts Accounts by name or Owner's email, Country and status, among those the User can see.",
    "`total` is the exact number that match, however many rows are returned: use it to answer how many.",
    `Returns at most ${listSize} Accounts a page, by name, each with its id and a link to its page.`,
    "Use it to find an Account's id from its name, which other tools take.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    query: z
      .string()
      .trim()
      .max(200)
      .optional()
      .describe(
        "Text an Account's name or its Owner's email contains, ignoring case. Leave out for every Account.",
      ),
    country: z
      .string()
      .refine(isCountry, "Not a Country's two-letter code.")
      .optional()
      .describe(
        "A Country's two-letter code, such as GB, for its Accounts only.",
      ),
    status: z
      .enum(accountStatuses)
      .optional()
      .describe("For the Accounts with this status only."),
    archived: z
      .boolean()
      .optional()
      .describe(
        "true for the Archived Accounts only. Left out, Archived Accounts are left out.",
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
    accounts: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        country: z.enum(countries),
        plan: z.enum(plans),
        status: z.enum(accountStatuses),
        ownerEmail: z.string(),
        archived: z.boolean(),
        link: z.string().optional(),
      }),
    ),
  }),
  async run(
    { query = "", ...filters },
    { accounts, asker }: AccountToolContext,
  ) {
    const visible = await accounts.viewableAccounts(asker);
    const found = await accounts.searchAccounts(query, {
      ...filters,
      visible,
      size: listSize,
    });
    return {
      total: found.total,
      page: found.page,
      pages: found.pages,
      accounts: found.accounts.map((account) => ({
        ...account,
        // Every Account found is one the User may view, so may open.
        link: shellPath(slug, {
          path: `/accounts/${account.id}`,
          search: "",
          hash: "",
        }),
      })),
    };
  },
});
