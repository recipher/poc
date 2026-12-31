import {
  defineTool,
  listSize,
  note,
  pageFields,
  pageNumber,
  refuse,
  ToolRefusal,
} from "@poc/tools";
import { z } from "zod";

import { listPayGroupsSeenAs } from "../data/legal-entity-access.server.ts";
import type { PayDateOf } from "../data/pay-dates.server.ts";
import type { PayFrequency } from "../lib/pay-groups.ts";
import { addDays } from "../lib/schedules/days.ts";
import { movedInWords } from "../lib/schedules/moves.ts";
import { payPeriodLabel, todayInUtc } from "../lib/schedules/pay-periods.ts";
import type { MoveReason } from "../lib/schedules/schedule.ts";
import type { EntitiesToolContext } from "./context.server.ts";
import {
  paidThroughFields,
  paidThroughFieldsOf,
} from "./legal-entity-fields.ts";
import { type PaidByView, paidByAs, paidByFields } from "./paid-by.ts";

const liveOnlyNote =
  "These are the Pay dates of Live Schedules only, from today on: a Pay period with no Live Schedule, such as one whose Schedule is still a Draft, has no Pay date here.";
const visibleOnlyNote =
  "This covers only the Pay groups the User can see, which may not be every one.";

/**
 * Why a Pay date moved, naming its Legal Entity as the model has always read
 * it: a new wording needs the live checks (`npm run assistant:checks`).
 */
const movedForTool = (gapAlone: string, reasons: readonly MoveReason[]) =>
  movedInWords(
    gapAlone,
    reasons.map((reason) =>
      reason.party === "legalEntity"
        ? { ...reason, partyName: "Legal entity" }
        : reason,
    ),
  );

/**
 * The refusal for a `from` that could be no User's today: every time
 * zone's date is today's in UTC, the day before or the day after.
 */
function notToday(from: string): ToolRefusal | undefined {
  const today = todayInUtc();
  return from < addDays(today, -1) || from > addDays(today, 1)
    ? refuse(
        `\`from\` is the User's today, the date on their latest message or, if it has none, their own date as best you know it, which is never more than a day from ${today}, today in UTC. Give that date, or leave \`from\` out.`,
      )
    : undefined;
}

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
 * Workers are in for its Employer of record's Accounts (ADR 0064), and
 * those it runs for a Payroll provider's members (ADR 0110).
 */
async function payGroupsOf(
  paidBy: PaidByView,
  { entities }: EntitiesToolContext,
) {
  if (paidBy.by === "account") return paidBy;
  if (paidBy.by === "payGroup") {
    return { by: "payGroups", payGroupIds: [paidBy.payGroupId] } as const;
  }
  const payGroups = await listPayGroupsSeenAs(
    entities,
    paidBy.view,
    paidBy.legalEntityId,
  );
  return {
    by: "payGroups",
    payGroupIds: payGroups.flatMap(({ id, archived }) =>
      archived ? [] : [id],
    ),
  } as const;
}

/**
 * The coming Pay dates of an Account, a Legal Entity or a Pay group, of
 * their Regular cycles, Supplementary cycles and Off-cycles, each but the
 * Regular cycle's named by its `cycle`, from Live Schedules alone, with why each moved, as a Pay group's Schedules
 * page shows them: by the rules that page and a Legal Entity's ask, so an
 * Employer of record's Accounts get only the Pay groups their Workers are
 * in, a Payroll provider's members only those it runs, and never a Draft. Coming is on or after `from`, the User's own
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
    "Always give `from`, the User's today: the date on their latest message or, if it has none, their own date as best you know it, as an ISO date. Without it, today is taken in UTC, which near midnight is not the User's own date.",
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
        "The User's today, the date on their latest message or, if it has none, their own date as best you know it, as an ISO date such as 2026-12-18: Pay dates on or after it are the coming ones. Left out, today in UTC.",
      ),
    page: pageNumber.describe("The page of Pay dates, from 1."),
  }),
  output: z.object({
    note,
    ...pageFields,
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
        ...paidThroughFields,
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
        paidBy.by === "legalEntity" && !paidBy.view.whole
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
            moved: movedForTool(gapAlone, moved),
          }),
          ...paidThroughFieldsOf(payGroup, legalEntity),
        }),
      ),
    };
  },
});
