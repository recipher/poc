import { defineTool, listSize, note, refuse, ToolRefusal } from "@poc/tools";
import { z } from "zod";

import { listPayGroupsSeenAs } from "../data/legal-entity-access.server.ts";
import type { PayDateOf } from "../data/pay-dates.server.ts";
import { legalEntityLink, payGroupLink } from "../lib/pages.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import { addDays } from "../lib/schedules/days.ts";
import { movedInWords } from "../lib/schedules/moves.ts";
import { payPeriodLabel, todayInUtc } from "../lib/schedules/pay-periods.ts";
import type { EntitiesToolContext } from "./context.server.ts";
import { type PaidByView, paidByAs, paidByFields } from "./paid-by.ts";

/** What every result says it is, then what an Employer of record's covers. */
const liveOnlyNote =
  "These are the Pay dates of Live Schedules only, from today on: a Pay period with no Live Schedule, such as one whose Schedule is still a Draft, has no Pay date here.";
const visibleOnlyNote =
  "This covers only the Pay groups the User can see, which may not be every one.";

/**
 * The refusal for a `from` that could be no User's today: every time
 * zone's date is today's in UTC, the day before or the day after.
 */
function notToday(from: string): ToolRefusal | undefined {
  const today = todayInUtc();
  return from < addDays(today, -1) || from > addDays(today, 1)
    ? refuse(
        `\`from\` is the User's today, the date on their latest message, which is never more than a day from ${today}, today in UTC. Give that date, or leave \`from\` out.`,
      )
    : undefined;
}

/**
 * A Pay date's Pay period, labelled at its own Cycle's Pay frequency
 * (`frequency`, its Pay group's, for the Regular cycle), and, unless it's
 * the Regular cycle's, the Supplementary cycle or Off-cycle it's of: an
 * Off-cycle has no Pay period.
 */
function periodAndCycleOf(of: PayDateOf, frequency: PayFrequency) {
  switch (of.kind) {
    case "regular":
      return { period: payPeriodLabel(of.period, frequency) };
    case "supplementary":
      return {
        period: payPeriodLabel(of.period, of.frequency),
        cycle: { kind: of.kind, name: of.name },
      };
    case "off-cycle":
      return { cycle: { kind: of.kind, name: of.name } };
  }
}

/**
 * The Pay groups `paidBy` is paid through, as `searchPayDates` takes them:
 * an Account's, by its id; a Pay group, itself, Archived or not; a Legal
 * Entity's open Pay groups the User may see, so only those their Accounts'
 * Workers are in for its Employer of record's Accounts (ADR 0064).
 */
async function payGroupsOf(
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
 * The coming Pay dates of an Account, a Legal Entity or a Pay group, of
 * their Regular cycles, Supplementary cycles and Off-cycles, each but the
 * Regular cycle's named by its `cycle`, from Live Schedules alone, with why each moved, as a Pay group's Schedules
 * page shows them: by the rules that page and a Legal Entity's ask, so an
 * Employer of record's Accounts get only the Pay groups their Workers are
 * in, and never a Draft. Coming is on or after `from`, the User's own
 * today, which the model passes from the date line of their message, as
 * the Tool is told nothing of their time zone: left out, today in UTC. An
 * Account's are the Schedules list's, so not those of every Worker
 * `find_paid_workers` gives for it: a Misassigned Worker of the Account
 * paid by another's Legal Entity is among its Workers paid, and that Pay
 * group's Pay dates are only by its own id, which both descriptions say. The
 * reasons name Holidays from Entities' Copy, so it declares that it
 * carries Holidays' data.
 */
export const findPayDates = defineTool({
  name: "find_pay_dates",
  description: [
    "Lists the coming Pay dates, the days Workers are paid, from today on, by exactly one of an Account, a Legal Entity or a Pay group.",
    "Always give `from`, the User's today: the date on their latest message, as an ISO date. Without it, today is taken in UTC, which near midnight is not the User's own date.",
    "They come from Live Schedules only: a Pay period with no Live Schedule, such as one whose Schedule is still a Draft, has no Pay date here, so say there's none set, never guess one from how often a Pay group is paid.",
    `Returns at most ${listSize} Pay dates a page, soonest first, each with its Pay period, Pay group and Legal Entity; \`total\` is the exact number there are. The first row is the next Pay date.`,
    "A Pay date with no `cycle` is of its Pay group's Regular cycle. `cycle` names the Supplementary cycle, paid on its own Pay frequency, or the Off-cycle, a one-off payment with no Pay period, that it's of instead: say which when you give one. An Archived Supplementary cycle's or Off-cycle's are left out.",
    "`moved` is there when a Pay date isn't where its rule alone puts it, and says where from and why, such as a Holiday.",
    "By an Account, they are those of its own Legal Entities' Pay groups and of the Pay groups its Employer of record pays its Workers in: never of another Account's Legal Entity, even one that pays a Worker of this Account, so they aren't the Pay dates of every Worker find_paid_workers gives for it. For when one Worker is paid, ask by their Pay group, which find_paid_workers gives.",
    "By an Account or a Legal Entity, an Archived Pay group's are left out. It takes ids, never names: find an Account's id with find_accounts, a Legal Entity's with find_legal_entities and a Pay group's with get_legal_entity.",
  ].join(" "),
  kind: "reads",
  carriesHolidays: true,
  input: z.object({
    ...paidByFields,
    from: z.iso
      .date()
      .optional()
      .describe(
        "The User's today, the date on their latest message, as an ISO date such as 2026-12-18: Pay dates on or after it are the coming ones. Left out, today in UTC.",
      ),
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
        period: z.string().optional(),
        cycle: z
          .object({
            kind: z.enum(["supplementary", "off-cycle"]),
            name: z.string(),
          })
          .optional(),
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
  async run({ from, page, ...input }, context: EntitiesToolContext) {
    const refused = from === undefined ? undefined : notToday(from);
    if (refused) return refused;
    const paidBy = await paidByAs(input, context);
    if (paidBy instanceof ToolRefusal) return paidBy;
    const found = await context.entities.searchPayDates(
      await payGroupsOf(paidBy, context),
      { from, page, size: listSize },
    );
    return {
      note:
        paidBy.by === "legalEntity" && paidBy.view.employerOfRecord
          ? `${liveOnlyNote} ${visibleOnlyNote}`
          : liveOnlyNote,
      total: found.total,
      page: found.page,
      pages: found.pages,
      payDates: found.payDates.map(
        ({ payDate, gapAlone, moved, of, payGroup, legalEntity }) => ({
          payDate,
          ...periodAndCycleOf(of, payGroup.frequency),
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
