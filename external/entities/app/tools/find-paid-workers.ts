import {
  defineTool,
  listSize,
  note,
  pageFields,
  pageNumber,
  ToolRefusal,
} from "@poc/tools";
import { z } from "zod";

import { workersViewableOf } from "../data/legal-entity-access.server.ts";
import { workerLink } from "../lib/pages.ts";
import type { EntitiesToolContext } from "./context.server.ts";
import { coverage } from "./coverage.ts";
import {
  paidThroughFields,
  paidThroughFieldsOf,
} from "./legal-entity-fields.ts";
import { paidByAs, paidByFields, workersSeenIn } from "./paid-by.ts";

/** What every result says it is, then what it covers, by whose it is. */
const workersPaidNote =
  "These are Workers paid: the Workers in a Pay group. A Worker with no Pay group is missing, so call them Workers paid, never an Account's Workers.";
const covers = coverage({
  all: "This covers every Worker paid.",
  visible:
    "This covers only the Workers paid the User can see, which may not be every one.",
});

/**
 * The Workers paid by an Account, a Legal Entity or a Pay group, from
 * Entities' Copy of Workers, as a Legal Entity's Workers tab lists them
 * (ADR 0064): by the rules its page and a Pay group's Schedules ask, and
 * only the Workers of the Accounts the tab would show the User: a Payroll
 * provider's member is refused (ADR 0110). A Worker
 * with no Pay group is in no answer, which its `note` always says.
 */
export const findPaidWorkers = defineTool({
  name: "find_paid_workers",
  description: [
    "Lists and counts the Workers paid: the Workers in a Pay group, by exactly one of the Account they work for, the Legal Entity that pays them or their Pay group.",
    "A Worker with no Pay group is missing from every answer, so this is never an Account's Workers or how many it has: for those, use Worker's find_workers. Always call these Workers paid.",
    "By an Account, they are the Workers who work for it, whichever Legal Entity pays them, another Account's included, as it is for a Misassigned Worker. find_pay_dates by that Account leaves such a Pay group's Pay dates out, so for when a Worker is paid, ask find_pay_dates by their own `payGroup`.",
    "`total` is the exact number that match, however many rows are returned: use it to answer how many are paid.",
    `Returns at most ${listSize} Workers a page, by name, each with their Pay group, the Legal Entity that pays them and the Account they work for (null for an Unallocated Worker), and a link to their page where the User may open it.`,
    "It takes ids, never names: find an Account's id with find_accounts, a Legal Entity's with find_legal_entities and a Pay group's with get_legal_entity.",
  ].join(" "),
  kind: "reads",
  input: z.object({
    ...paidByFields,
    page: pageNumber.describe("The page of Workers, from 1."),
  }),
  output: z.object({
    note,
    ...pageFields,
    workers: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        link: z.string().optional(),
        ...paidThroughFields,
        account: z.object({ id: z.string(), name: z.string() }).nullable(),
      }),
    ),
  }),
  async run({ page, ...input }, context: EntitiesToolContext) {
    const paidBy = await paidByAs(input, context);
    if (paidBy instanceof ToolRefusal) return paidBy;
    const accounts = workersSeenIn(paidBy);
    if (accounts instanceof ToolRefusal) return accounts;
    const found = await context.entities.searchPaidWorkers(paidBy, {
      accounts,
      page,
      size: listSize,
    });
    const openable = await workersViewableOf(
      context.asker,
      found.workers.map(({ account }) => account?.id ?? null),
    );
    return {
      note: `${workersPaidNote} ${covers(paidBy.viewable)}`,
      total: found.total,
      page: found.page,
      pages: found.pages,
      workers: found.workers.map(
        ({ id, name, payGroup, legalEntity, account }) => ({
          id,
          name,
          // Only for a User Worker lets open them there.
          ...(openable(account?.id ?? null) && { link: workerLink(id) }),
          ...paidThroughFieldsOf(payGroup, legalEntity),
          account,
        }),
      ),
    };
  },
});
