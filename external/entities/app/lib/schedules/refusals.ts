import type {
  ApproveRefusal,
  OutOfDatePeriod,
} from "../../data/schedule-approval.server";
import type { GenerateRefusal } from "../../data/schedule-generation.server";
import type { PayFrequency } from "../pay-groups";
import type { BulkRefusal } from "./bulk-generations";

import { payPeriodLabel, type PayPeriod } from "./pay-periods";
import { supplementaryCycleIdOf } from "./schedule-keys";
import { offCycleTag } from "./timeline-entries";

export const refusalWords: Record<
  Exclude<ApproveRefusal, "notFound">,
  string
> = {
  changed:
    "Some of these Drafts have changed since the page loaded. Reload to see them as they are now.",
  periodPast: "A chosen Pay period is past now. Reload to see today’s.",
  supplementaryCycleArchived:
    "A chosen Draft’s Supplementary cycle has been Archived, so its Schedules can’t be approved. Reload to see them as they are now.",
  offCycleArchived:
    "A chosen Draft’s Off-cycle has been Archived, so its Schedule can’t be approved. Reload to see them as they are now.",
  payDatePast:
    "A chosen Off-cycle’s Pay date is past now: choose a new one to generate it again.",
  payGroupArchived:
    "This Pay group has been Archived, so its Schedules can’t be approved.",
  legalEntityArchived:
    "This Pay group’s Legal Entity has been Archived, so its Schedules can’t be approved.",
};

/**
 * Why a Cycle's Schedules can't be generated, in words. Those the
 * generate form says its own way aren't here: an unknown Cycle, and an
 * Archived Pay group or Legal Entity.
 */
export const generateRefusalWords: Record<
  Exclude<
    GenerateRefusal,
    "notFound" | "payGroupArchived" | "legalEntityArchived"
  >,
  string
> = {
  outOfRange:
    "Choose From and To from the periods offered, From no later than To. Reload to see today’s.",
  noMilestoneSet:
    "This Cycle has no Milestone set: choose one for it, or make one its default.",
  supplementaryCycleArchived:
    "This Cycle has been Archived, so its Schedules can’t be generated.",
};

/**
 * Why a Bulk generation was refused one of its Cycles, in words for its
 * page, where nothing's left to choose.
 */
export const bulkRefusalWords: Record<BulkRefusal, string> = {
  ...generateRefusalWords,
  outOfRange:
    "This Cycle’s Pay periods have changed since this started, so its Schedules weren’t generated.",
  notFound: "This Cycle isn’t there any more.",
  payGroupArchived:
    "This Pay group has been Archived, so its Schedules can’t be generated.",
  legalEntityArchived:
    "This Pay group’s Legal Entity has been Archived, so its Schedules can’t be generated.",
  unexpected: "Something went wrong, so its Schedules weren’t generated.",
};

export interface Refused {
  refusal: string;
  generateAgain?: {
    cycle: string | null;
    name: string;
    from: string;
    to: string;
  }[];
  generateOffCyclesAgain?: { id: string; name: string }[];
}

export function outOfDateRefusalOf(
  outOfDate: readonly OutOfDatePeriod[],
  {
    regularFrequency,
    supplementary,
    offCycles,
  }: {
    regularFrequency: PayFrequency;
    supplementary: readonly {
      id: string;
      name: string;
      frequency: PayFrequency;
    }[];
    offCycles: readonly { id: string; name: string }[];
  },
): Required<Refused> {
  const affected: {
    cycle: { id: string | null; name: string; frequency: PayFrequency };
    periods: PayPeriod[];
  }[] = [];
  const offCyclesAffected: { id: string; name: string }[] = [];
  for (const each of outOfDate) {
    if (each.kind === "off-cycle") {
      const { offCycleId } = each.offCycle;
      const offCycle = offCycles.find(({ id }) => id === offCycleId)!;
      offCyclesAffected.push({ id: offCycleId, name: offCycle.name });
      continue;
    }
    const period = { first: each.first, last: each.last };
    const id = supplementaryCycleIdOf(each.cycle);
    const shown =
      id === null
        ? { id, name: "Regular", frequency: regularFrequency }
        : supplementary.find((cycle) => cycle.id === id)!;
    const last = affected.at(-1);
    if (last?.cycle.id === shown.id) last.periods.push(period);
    else affected.push({ cycle: shown, periods: [period] });
  }
  const labels = [
    ...affected.flatMap(({ cycle, periods }) =>
      periods.map((period) => {
        const label = payPeriodLabel(period, cycle.frequency);
        return cycle.id === null ? label : `${cycle.name} ${label}`;
      }),
    ),
    ...offCyclesAffected.map(({ name }) => `${offCycleTag} ${name}`),
  ];
  const named = new Intl.ListFormat("en-GB").format(labels);
  return {
    refusal:
      labels.length === 1
        ? `${named} is Out of date: generate it again to approve it.`
        : `${named} are Out of date: generate them again to approve them.`,
    generateAgain: affected.map(({ cycle, periods }) => ({
      cycle: cycle.id,
      name: cycle.name,
      from: periods[0]!.first,
      to: periods.at(-1)!.first,
    })),
    generateOffCyclesAgain: offCyclesAffected,
  };
}

/** Why a Bulk generation can't start when its scope and months hold no Cycle. */
export const nothingCoveredWords =
  "No Cycle has a Pay period to generate in these months any more. Choose again.";
