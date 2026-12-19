import { pageLink, workerPage } from "@poc/chrome/record-pages";
import { defineTool, listSize, note, recordId, refuse } from "@poc/tools";
import { countries, isCountry } from "@poc/ui/lib/countries";
import { z } from "zod";

import { workerStatuses } from "../../db/values.ts";
import { workerCountBys } from "../data/workers.server.ts";
import type { WorkerToolContext } from "./context.server.ts";
import { accountOf, idAndName } from "./worker-fields.ts";

/** The `account` that asks for the Workers with no Account. */
const unallocated = "unallocated";

/** What a refused Account filter tells the model, for a search or a count. */
const accountWorkersHidden =
  "The User can't see all of that Account's Workers, so they can't be searched or counted by Account. Tell them so, and never give the Workers they can see as the Account's.";

/**
 * What a result covers, in the `note`'s words, when it wasn't filtered by
 * an Account: a count of the Workers a User can see must never pass for a
 * count of them all, nor for an Account's.
 */
const coverage = {
  all: "This covers every Worker.",
  visible:
    "This covers only the Workers the User can see, which may not be every Worker.",
  account: undefined,
  accounts:
    "This counts only the Accounts whose Workers the User can all see. The Workers of any other Account, and those with no Account, are left out and not counted.",
};

/**
 * The `note` for a search narrowed some other way by a User who sees every
 * Worker: it covers all that match, which isn't every Worker.
 */
const everyMatch = "This covers every Worker that matches.";

/**
 * Searches and counts the Workers the User may see, as Worker's list does:
 * by the same data functions and the same FGA list (ADR 0035), so it finds
 * no Worker the list wouldn't, and returns no more of one than its row
 * there shows. Whether it may filter by an Account is the data layer's rule
 * (`searchWorkersAs`).
 */
export const findWorkers = defineTool({
  name: "find_workers",
  description: [
    "Searches and counts Workers by name or role, Account, Country, status and Employer of record, among those the User can see.",
    "`total` is the exact number that match, however many rows are returned: use it to answer how many.",
    `Returns at most ${listSize} Workers a page, by name, each with its id and a link to its page.`,
    "To count an Account's Workers, find the Account's id with Account's find_accounts first: `account` takes an id, never a name.",
    `With \`count_by\`, returns \`counts\` in place of the Workers: how many of those that match are in each Country, have each status or work for each Account (null for those with none), exactly, largest first, at most ${listSize} a page, \`countsTotal\` being how many counts there are. Use it for a breakdown, not one call for each.`,
    "A `note` says whether the result covers every Worker or only those the User can see, and whether counts by Account leave any Account out: say so with a count.",
    "A Worker's `status` is set by hand: never use it to say who is off or on leave.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    query: z
      .string()
      .trim()
      .max(200)
      .optional()
      .describe(
        "Text a Worker's name or role contains, ignoring case. Leave out for every Worker.",
      ),
    account: z
      .union([z.literal(unallocated), recordId])
      .optional()
      .describe(
        `An Account's id, for its Workers only, or "${unallocated}" for the Workers with no Account.`,
      ),
    country: z
      .string()
      .refine(isCountry, "Not a Country's two-letter code.")
      .optional()
      .describe(
        "A Country's two-letter code, such as GB, for its Workers only.",
      ),
    status: z
      .enum(workerStatuses)
      .optional()
      .describe("For the Workers with this status only."),
    eor: z
      .boolean()
      .optional()
      .describe(
        "true for the EOR workers only: those an Employer of record employs in place of their Account.",
      ),
    archived: z
      .boolean()
      .optional()
      .describe(
        "true for the Archived Workers only. Left out, Archived Workers are left out.",
      ),
    count_by: z
      .enum(workerCountBys)
      .optional()
      .describe(
        "Counts the Workers that match by Country, status or Account, in place of listing them.",
      ),
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("The page of matches, or of counts, from 1."),
  }),
  output: z.object({
    note,
    total: z.number(),
    countsTotal: z.number().optional(),
    page: z.number(),
    pages: z.number(),
    counts: z
      .array(
        z.object({
          country: z.enum(countries).optional(),
          status: z.enum(workerStatuses).optional(),
          account: idAndName.nullable().optional(),
          count: z.number(),
        }),
      )
      .optional(),
    workers: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          role: z.string(),
          status: z.enum(workerStatuses),
          country: z.enum(countries),
          account: idAndName.nullable(),
          archived: z.boolean(),
          link: z.string().optional(),
        }),
      )
      .optional(),
  }),
  async run(
    { query = "", account, count_by: countBy, ...rest },
    { workers, asker }: WorkerToolContext,
  ) {
    const filters = {
      ...rest,
      ...(account !== undefined && {
        account: account === unallocated ? null : account,
      }),
    };
    const narrowed =
      query !== "" ||
      account !== undefined ||
      filters.country !== undefined ||
      filters.status !== undefined ||
      filters.eor !== undefined ||
      filters.archived === true;
    /** What the result covers, said of all that match when it's narrowed. */
    const noteOf = (covers: keyof typeof coverage) =>
      narrowed && covers === "all" ? everyMatch : coverage[covers];
    if (countBy) {
      const counted = await workers.countWorkersAs(asker, query, countBy, {
        ...filters,
        size: listSize,
      });
      if (!counted.ok) return refuse(accountWorkersHidden);
      const { covers, counts, ...page } = counted.value;
      return {
        note: noteOf(covers),
        ...page,
        counts: counts.map(({ value, account, count }) => ({
          ...(countBy === "account"
            ? { account: accountOf({ accountId: value, account }) }
            : { [countBy]: value }),
          count,
        })),
      };
    }
    const searched = await workers.searchWorkersAs(asker, query, {
      ...filters,
      size: listSize,
    });
    // The same for an Account that doesn't exist: it never says which.
    if (!searched.ok) return refuse(accountWorkersHidden);
    const found = searched.value;
    return {
      note: noteOf(found.covers),
      total: found.total,
      page: found.page,
      pages: found.pages,
      workers: found.workers.map((worker) => ({
        ...worker,
        account: accountOf(worker),
        // Every Worker found is one the User may view, so may open.
        link: pageLink(workerPage(worker.id)),
      })),
    };
  },
});
