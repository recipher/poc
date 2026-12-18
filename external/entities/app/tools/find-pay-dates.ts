import { defineTool, listSize, note, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import { listPayGroupsSeenAs } from "../data/legal-entity-access.server.ts";
import { legalEntityLink, payGroupLink } from "../lib/pages.ts";
import { movedInWords } from "../lib/schedules/moves.ts";
import { payPeriodLabel } from "../lib/schedules/pay-periods.ts";
import type { EntitiesToolContext } from "./context.server.ts";
import { type PaidByView, paidByAs, paidByFields } from "./paid-by.ts";

/** What every result says it is, then what an Employer of record's covers. */
const live =
  "These are the Pay dates of Live Schedules only, from today on: a Pay period whose Schedule isn't approved has no Pay date here.";
const visible =
  "This covers only the Pay groups the User can see, which may not be every one.";

/**
 * The Pay groups `paidBy` is paid through, as `searchPayDates` takes them:
 * an Account's, by its id; a Pay group, itself, Archived or not; a Legal
 * Entity's open Pay groups the User may see, so only those their Accounts'
 * Workers are in for its Employer of record's Accounts (ADR 0064).
 */
async function paidThrough(
  paidBy: PaidByView,
  { entities }: EntitiesToolContext,
) {
  if (paidBy.by === "account") return { accountId: paidBy.accountId };
  if (paidBy.by === "payGroup") return { payGroupIds: [paidBy.payGroupId] };
  const payGroups = await listPayGroupsSeenAs(
    entities,
    paidBy.view,
    paidBy.legalEntityId,
  );
  return {
    payGroupIds: payGroups.flatMap(({ id, archived }) =>
      archived ? [] : [id],
    ),
  };
}

/**
 * The coming Pay dates of an Account, a Legal Entity or a Pay group, from
 * Live Schedules alone, with why each moved, as a Pay group's Schedules
 * page shows them: by the rules that page and a Legal Entity's ask, so an
 * Employer of record's Accounts get only the Pay groups their Workers are
 * in, and never a Draft. The reasons name Holidays from Entities' Copy, so
 * it declares that it carries Holidays' data.
 */
export const findPayDates = defineTool({
  name: "find_pay_dates",
  description: [
    "Lists the coming Pay dates, the days Workers are paid, from today on, by exactly one of an Account, a Legal Entity or a Pay group.",
    "They come from Live Schedules only, the ones approved: a Pay period with no Live Schedule has no Pay date here, so say there's none set, never guess one from how often a Pay group is paid.",
    `Returns at most ${listSize} Pay dates a page, soonest first, each with its Pay period, Pay group and Legal Entity; \`total\` is the exact number there are. The first row is the next Pay date.`,
    "`moved` is there when a Pay date isn't where its rule alone puts it, and says where from and why, such as a Holiday.",
    "By an Account or a Legal Entity, an Archived Pay group's are left out. It takes ids, never names: find an Account's id with find_accounts, a Legal Entity's with find_legal_entities and a Pay group's with get_legal_entity.",
  ].join(" "),
  kind: "reads",
  carriesHolidays: true,
  input: z.object({
    ...paidByFields,
    page: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("The page of Pay dates, from 1."),
  }),
  output: z.object({
    note,
    total: z.number(),
    page: z.number(),
    pages: z.number(),
    payDates: z.array(
      z.object({
        payDate: z.string(),
        period: z.string(),
        moved: z.string().optional(),
        payGroup: z.object({
          id: z.string(),
          name: z.string(),
          link: z.string(),
        }),
        legalEntity: z.object({
          id: z.string(),
          legalName: z.string(),
          link: z.string(),
        }),
      }),
    ),
  }),
  async run({ page, ...input }, context: EntitiesToolContext) {
    const paidBy = await paidByAs(input, context);
    if (paidBy instanceof ToolRefusal) return paidBy;
    const found = await context.entities.searchPayDates(
      await paidThrough(paidBy, context),
      { page, size: listSize },
    );
    return {
      note:
        paidBy.by === "legalEntity" && paidBy.view.employerOfRecord
          ? `${live} ${visible}`
          : live,
      total: found.total,
      page: found.page,
      pages: found.pages,
      payDates: found.payDates.map(
        ({ payDate, gapAlone, moved, period, payGroup, legalEntity }) => ({
          payDate,
          period: payPeriodLabel(period, payGroup.frequency),
          ...(gapAlone !== payDate && {
            moved: movedInWords(gapAlone, moved),
          }),
          // Whoever sees a Pay date here may open its Pay group's Schedules
          // and its Legal Entity's page, their Employer of record's too.
          payGroup: {
            id: payGroup.id,
            name: payGroup.name,
            link: payGroupLink(payGroup.id),
          },
          legalEntity: {
            ...legalEntity,
            link: legalEntityLink(legalEntity.id),
          },
        }),
      ),
    };
  },
});
