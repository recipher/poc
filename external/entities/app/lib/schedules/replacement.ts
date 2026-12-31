import { isoWeekdayShortNames } from "@poc/ui/lib/working-weeks";

import { partyKinds, partyNames } from "../milestone-sets";
import { payDateRuleInWords } from "../pay-groups";
import { dayLabel } from "./pay-periods";
import type { OffCycleScheduleInputs, ScheduleInputs } from "./schedule";

export interface ComparedSchedule {
  dates: readonly { milestone: string; landed: string }[];
  milestoneSetVersion: number;
  inputs: ScheduleInputs | OffCycleScheduleInputs;
}

export interface ChangedDate {
  milestone: string;
  live: string;
  draft: string;
}

export interface Replacement {
  dates: ChangedDate[];
  inputs: string[];
}

const arrow = (from: string, to: string) => `${from} → ${to}`;

/** A Working week's days, `Mon–Fri` style, as a short list. */
const daysInWords = (days: readonly number[]) =>
  days
    .map(
      (day) => isoWeekdayShortNames[day as keyof typeof isoWeekdayShortNames],
    )
    .join(" ");

/**
 * How `draft` differs from `live`, the Live Schedule of its period. The
 * inputs named: the Milestone set version, the Pay date rule, or an
 * Off-cycle's picked Pay date, a Party (a
 * different one, or one kept or no longer kept), a Party's Country or
 * Region, and a Country's Working week.
 */
export function replacementOf(
  live: ComparedSchedule,
  draft: ComparedSchedule,
): Replacement {
  const liveDates = new Map(
    live.dates.map(({ milestone, landed }) => [milestone, landed]),
  );
  const dates = draft.dates.flatMap(({ milestone, landed }) => {
    const was = liveDates.get(milestone);
    return was !== undefined && was !== landed
      ? [{ milestone, live: was, draft: landed }]
      : [];
  });

  const inputs: string[] = [];
  if (live.milestoneSetVersion !== draft.milestoneSetVersion) {
    inputs.push(
      `Milestone set version ${arrow(String(live.milestoneSetVersion), String(draft.milestoneSetVersion))}`,
    );
  }
  if (
    "rule" in live.inputs &&
    "rule" in draft.inputs &&
    JSON.stringify(live.inputs.rule) !== JSON.stringify(draft.inputs.rule)
  ) {
    inputs.push(
      `Pay date rule ${arrow(payDateRuleInWords(live.inputs.rule), payDateRuleInWords(draft.inputs.rule))}`,
    );
  }
  if (
    "payDate" in live.inputs &&
    "payDate" in draft.inputs &&
    live.inputs.payDate !== draft.inputs.payDate
  ) {
    inputs.push(
      `Picked Pay date ${arrow(dayLabel(live.inputs.payDate), dayLabel(draft.inputs.payDate))}`,
    );
  }
  for (const party of partyKinds) {
    const was = live.inputs.parties[party];
    const is = draft.inputs.parties[party];
    if (!was && !is) continue;
    const name = partyNames[party];
    if (!was || !is || was.id !== is.id) {
      inputs.push(name);
      continue;
    }
    if (was.country !== is.country) {
      inputs.push(`${name}’s Country ${arrow(was.country, is.country)}`);
    }
    if (was.region !== is.region) {
      inputs.push(
        `${name}’s Region ${arrow(was.region ?? "none", is.region ?? "none")}`,
      );
    }
  }
  const liveWeeks = new Map(
    live.inputs.workingWeeks.map(({ country, days }) => [country, days]),
  );
  for (const { country, days } of draft.inputs.workingWeeks) {
    const was = liveWeeks.get(country);
    if (was && daysInWords(was) !== daysInWords(days)) {
      inputs.push(
        `Working week in ${country} ${arrow(daysInWords(was), daysInWords(days))}`,
      );
    }
  }
  return { dates, inputs };
}

/**
 * A Draft as approving it is reviewed: its id; New, or Replaces version n
 * of `live`, its period's Live Schedule; what approving it would change,
 * each changed date as `Milestone: Live → Draft`, then each changed input
 * (none for a New one); and its changed inputs alone.
 */
export function draftReviewOf(
  draft: ComparedSchedule & { id: string },
  live: (ComparedSchedule & { number: number }) | undefined,
) {
  const replacement = live && replacementOf(live, draft);
  return {
    id: draft.id,
    review: live ? `Replaces version ${live.number}` : "New",
    changes: replacement && [
      ...replacement.dates.map(
        ({ milestone, live, draft }) =>
          `${milestone}: ${dayLabel(live)} → ${dayLabel(draft)}`,
      ),
      ...replacement.inputs,
    ],
    inputs: replacement?.inputs ?? [],
  };
}
