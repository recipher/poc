// Progress, derived from the Pay runs and live Milestones a list reads.
import {
  type PayRunProgress,
  type PayRunsProgress,
  type ProgressGroup,
  progressGroupOf,
  progressGroups,
  type ProgressMilestone,
} from "../lib/pay-run-progress.ts";
import { isActive, isOverdue } from "../lib/pay-runs.ts";
import { byId, byName } from "./ordering.server.ts";
import {
  listingOf,
  type MilestoneRow,
  nextOf,
  type PayRunListing,
  type PayRunRow,
} from "./pay-run-listings.server.ts";

const byPayDateThenName = (a: PayRunProgress, b: PayRunProgress) =>
  a.payDate.localeCompare(b.payDate) ||
  byName(a.payGroup, b.payGroup) ||
  byId(a, b);

function nextPayOf(active: PayRunListing[], today: string) {
  const payDates = active
    .map(({ payDate }) => payDate)
    .filter((payDate) => payDate >= today)
    .sort();
  const payDate = payDates[0];
  if (payDate === undefined) return null;
  const names = new Map(
    active
      .filter((payRun) => payRun.payDate === payDate)
      .map(({ payGroup }) => [payGroup.id, payGroup.name]),
  );
  return {
    payDate,
    payGroups: names.size,
    payGroupName: names.size === 1 ? [...names.values()][0]! : null,
  };
}

/**
 * Progress of the Pay runs `read`, each with its live Milestones, `today`:
 * every current one, not yet in pages.
 */
export function progressOfAll(
  read: { row: PayRunRow; milestones: MilestoneRow[] }[],
  today: string,
): Pick<PayRunsProgress, "today" | "payRuns" | "counts" | "later" | "nextPay"> {
  const active: PayRunListing[] = [];
  const held: Record<ProgressGroup, PayRunProgress[]> = {
    attention: [],
    "under-way": [],
    soon: [],
    completed: [],
  };
  let later = 0;
  for (const { row, milestones: rows } of read) {
    const listing = listingOf(row, rows, today);
    if (isActive(listing.status)) active.push(listing);
    const group = progressGroupOf(listing, today);
    if (group === "later") later += 1;
    if (group === "later" || group === "historical") continue;
    // Named one by one, so no reason or Author goes with them.
    const milestones = rows.map((milestone): ProgressMilestone => ({
      id: milestone.id,
      name: milestone.name,
      plannedDate: milestone.plannedDate,
      state: milestone.state,
      overdue: isOverdue(milestone, today),
    }));
    held[group].push({
      id: listing.id,
      group,
      payGroup: listing.payGroup,
      legalEntity: listing.legalEntity,
      account: listing.account,
      cycleKind: listing.cycleKind,
      payDate: listing.payDate,
      milestones,
      nextMilestone: nextOf(milestones) ?? null,
    });
  }
  return {
    today,
    payRuns: progressGroups.flatMap(({ id }) =>
      held[id].sort(byPayDateThenName),
    ),
    counts: {
      attention: held.attention.length,
      "under-way": held["under-way"].length,
      soon: held.soon.length,
      completed: held.completed.length,
    },
    later,
    nextPay: nextPayOf(active, today),
  };
}
