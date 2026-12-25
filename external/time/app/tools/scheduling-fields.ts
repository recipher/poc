import { z } from "zod";

import type { Balance } from "../lib/balances.ts";
import { reminderLead } from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import type { TypeBrokenLimit } from "../lib/limits.ts";
import { leaveYearHolding } from "../lib/leave-year.ts";
import {
  lastFitOf,
  lastStartOf,
  type TakenDays,
} from "../lib/requirement-reminders.ts";
import { ruleLengthText, ruleText } from "../lib/scheduling.ts";
import {
  type AppliedTotal,
  asksForBlock,
  requirementText,
  shownProgressOf,
  type TypeRequirement,
} from "../lib/requirements.ts";
import { standingStates } from "../lib/time-off.ts";
import type { OfferedType } from "../lib/time-off-forms.ts";
import type { WorkingCalendar } from "../lib/working-days.ts";
import { onCardOf } from "../lib/on-card.ts";

/**
 * The sentence each Balance Tool's description gains of a Balance's
 * {@link schedulingField} (ADR 0099).
 */
export const schedulingRule =
  "`scheduling` holds the rules on when and in what shape this leave is taken: a Requirement `notYetBooked` is still to plan; a broken Limit is allowed, with a warning, and never refused. Word each rule only as its `rule` gives it, as \"the rule\", and never say whose rule it is: not the Policy's, the Type's, an employer's, a law's or a country's. Propose no dates to meet a Requirement.";

/**
 * A Balance's Scheduling rules, as its card shows them: only on a Type
 * with some.
 */
export const schedulingField = {
  scheduling: z
    .object({
      requirements: z.array(
        z.object({
          rule: z.string(),
          state: z.enum(["notYetBooked", "booked", "met", "unmet"]),
          booked: z
            .object({ firstDay: z.string(), lastDay: z.string() })
            .optional()
            .describe("The Block that meets it, once one does."),
          partlyBooked: z
            .object({ booked: z.string(), stillToBook: z.string() })
            .optional()
            .describe(
              "Only on one some of which is booked, but not all: how much is, and how much is still to book.",
            ),
          forLeaveYearEnding: z
            .string()
            .optional()
            .describe(
              "Only on the Leave year before's, ending on this day, while its Season runs on into this one, where this one has none of its own.",
            ),
          season: z
            .object({ firstDay: z.string(), lastDay: z.string() })
            .optional()
            .describe(
              "Only where the same rule is given for two Leave years: the dates it's for, to tell them apart by.",
            ),
          cutDownFrom: z
            .string()
            .optional()
            .describe(
              "Only where the Start date, Leaving date or a Waiting period cut it down: its length before.",
            ),
        }),
      ),
      brokenLimits: z
        .array(
          z.object({
            firstDay: z.string(),
            lastDay: z.string(),
            state: z.enum(standingStates),
            rule: z.string(),
            agreed: z
              .boolean()
              .describe("Whether approving its Time off agreed to it."),
            link: z.string(),
          }),
        )
        .describe(
          "Each Block of its Time off breaking a Limit, all of them: allowed, with a warning.",
        ),
    })
    .optional()
    .describe("Only on a Balance of a Type with Scheduling rules."),
};

/** The `note` sentence of a result with a broken Limit not agreed. */
export const brokenLimitNote =
  "Some Time off breaks a Limit, not agreed: each is in its Balance's `scheduling.brokenLimits`, with its `rule` and its `link`. Say so, wording the rule only as its `rule` gives it, as \"the rule\", and never whose it is, not the Policy's, the Type's, an employer's, a law's or a country's: that's allowed, with a warning, and never refused. Link to it only by its `link`, exactly as given, as a Markdown link's target: never build a link or change one, for it or any other request.";

/** What the Worker Leave year a Balance's {@link schedulingField} is read from gives. */
interface Scheduled {
  calendar: WorkingCalendar;
  offered: readonly OfferedType[];
  requirements: readonly TypeRequirement[];
  brokenLimits: readonly TypeBrokenLimit[];
  /**
   * Their Standing Time off in it, of every Type, open included: all of it,
   * or for a Tool that withholds some, all but that, as a total's last day
   * is worked out around it.
   */
  timeOff: readonly TakenDays[];
}

/** How much of a total is booked and still to book, while it's partly booked. */
function partlyBookedOf(total: AppliedTotal) {
  if (total.state !== "notYetBooked" || total.booked <= 0) return {};
  const { booked, toBook } = shownProgressOf(total);
  return {
    partlyBooked: {
      booked: ruleLengthText(booked),
      stillToBook: ruleLengthText(toBook),
    },
  };
}

/**
 * The {@link schedulingField} of `balance` in `view`, a Worker's Leave
 * year (or the two that share its name, each its own), each piece linked
 * by `linkOf`, and the `note` sentences of its Requirements still to book
 * within `reminderLead` days of their last start on `today`, or for a total
 * of the last day what's missing would fit around `view`'s Time off:
 * nothing for a Type without rules.
 */
export function schedulingOf(
  view: Scheduled,
  { type, bounds }: Pick<Balance, "type" | "bounds">,
  today: string,
  linkOf: (piece: { id: string; firstDay: string }) => string,
) {
  const scheduling = view.offered.find(({ id }) => id === type.id)?.scheduling;
  if (!scheduling) return { fields: {}, notes: [] };
  const { rules, pieces, leaveYears, employed } = scheduling;
  const { requirements, ...onCard } = onCardOf({ type, bounds }, view);
  const { calendar } = view;
  const notes = requirements.flatMap((requirement) => {
    if (requirement.state !== "notYetBooked") return [];
    // The year before's always has a Season, which its last start goes by.
    const lastStart = asksForBlock(requirement)
      ? lastStartOf({ requirement, calendar, bounds })
      : lastFitOf({
          total: requirement,
          taken: view.timeOff,
          calendar,
          bounds,
          cutFrom: leaveYearHolding(leaveYears, bounds.start).cutFrom,
          employed,
          today,
        });
    if (
      lastStart === undefined ||
      today > lastStart ||
      addDays(today, reminderLead) < lastStart
    ) {
      return [];
    }
    if (!asksForBlock(requirement)) {
      const { rule, length } = requirement;
      const toBook = ruleLengthText(shownProgressOf(requirement).toBook);
      return [
        `${ruleText({ ...rule, length })} is not all booked: ${toBook} is still to book, in however many pieces, and the last day it could start and still fit is ${lastStart}. Say how much is still to book, never whose rule it is, and propose no dates.`,
      ];
    }
    const year = requirement.forLeaveYearEnding
      ? `, for the Leave year to ${requirement.forLeaveYearEnding},`
      : requirement.showsTwice
        ? ","
        : "";
    return [
      `${requirementText(requirement)}${year} is not yet booked, and the last day a Block could start and still meet it is ${lastStart}: say it's still to book, never whose rule it is, and propose no dates.`,
    ];
  });
  const brokenLimits = onCard.brokenLimits.map((limit) => {
    const inBlock = pieces.filter(({ id }) => limit.timeOffIds.includes(id));
    const first = inBlock[0]!;
    return {
      firstDay: limit.firstDay,
      lastDay: limit.lastDay,
      state: inBlock.some(({ state }) => state === "requested")
        ? ("requested" as const)
        : first.state,
      rule: ruleText(limit.rule, rules),
      agreed: limit.agreed,
      link: linkOf(first),
    };
  });
  return {
    fields: {
      scheduling: {
        requirements: requirements.map((requirement) => ({
          rule: ruleText({ ...requirement.rule, length: requirement.length }),
          state: requirement.state,
          ...(asksForBlock(requirement)
            ? {
                ...(requirement.block && { booked: requirement.block }),
                ...(requirement.forLeaveYearEnding && {
                  forLeaveYearEnding: requirement.forLeaveYearEnding,
                }),
                ...(requirement.showsTwice && { season: requirement.season }),
              }
            : partlyBookedOf(requirement)),
          ...(requirement.cutDownFrom && {
            cutDownFrom: ruleLengthText(requirement.cutDownFrom),
          }),
        })),
        brokenLimits,
      },
    },
    notes,
  };
}
