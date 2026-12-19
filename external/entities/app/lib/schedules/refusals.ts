// Why the Schedules tab approved or discarded nothing, in words.
import type {
  ApproveRefusal,
  OutOfDatePeriod,
} from "../../data/schedule-approval.server";
import type { PayFrequency } from "../pay-groups";

import { payPeriodLabel, type PayPeriod } from "./pay-periods";
import { supplementaryCycleIdOf } from "./schedule-keys";
import { offCycleTag } from "./timeline-entries";

/** Why nothing was approved or discarded, as the page says it. */
export const refusalWords: Record<
  Exclude<ApproveRefusal, "notFound">,
  string
> = {
  changed:
    "Some of these drafts have changed since the page loaded. Reload to see them as they are now.",
  periodPast: "A chosen pay period is past now. Reload to see today’s.",
  supplementaryCycleArchived:
    "A chosen draft’s supplementary cycle has been archived, so its schedules can’t be approved. Reload to see them as they are now.",
  offCycleArchived:
    "A chosen draft’s off-cycle has been archived, so its schedule can’t be approved. Reload to see them as they are now.",
  payDatePast:
    "A chosen off-cycle’s pay date is past now: pick a new one to generate it again.",
  payGroupArchived:
    "This pay group has been archived, so its schedules can’t be approved.",
  legalEntityArchived:
    "This pay group’s legal entity has been archived, so its schedules can’t be approved.",
};

/**
 * Why nothing was approved or discarded, and, should it be Out of date
 * Drafts, the range of periods to generate again of each affected Cycle
 * (`cycle` a Supplementary cycle's id, blank for the Regular cycle), and
 * each affected Off-cycle.
 */
export interface Refused {
  refusal: string;
  /** Each affected Cycle, by its Supplementary cycle's id, `null` for the Regular cycle. */
  generateAgain?: {
    cycle: string | null;
    name: string;
    from: string;
    to: string;
  }[];
  /** Each affected Off-cycle, generated again from here. */
  generateOffCyclesAgain?: { id: string; name: string }[];
}

/**
 * The refusal for the Out of date Drafts `outOfDate`, in its order: each
 * named, but the Regular cycle's, by its Cycle, from `supplementary`, an
 * Off-cycle's as "Off-cycle" and its name, from `offCycles`, its periods
 * labelled by its Cycle's Pay frequency (`regularFrequency` the Regular
 * cycle's); with the range of each affected Cycle, and each affected
 * Off-cycle, to generate again.
 */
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
  // Each affected Cycle, in the refusal's order, with its periods.
  const affected: {
    // Its Supplementary cycle's id, `null` for the Regular cycle.
    cycle: { id: string | null; name: string; frequency: PayFrequency };
    periods: PayPeriod[];
  }[] = [];
  // Then each affected Off-cycle.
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
        ? `${named} is out of date: generate it again to approve it.`
        : `${named} are out of date: generate them again to approve them.`,
    generateAgain: affected.map(({ cycle, periods }) => ({
      cycle: cycle.id,
      name: cycle.name,
      from: periods[0]!.first,
      to: periods.at(-1)!.first,
    })),
    generateOffCyclesAgain: offCyclesAffected,
  };
}
