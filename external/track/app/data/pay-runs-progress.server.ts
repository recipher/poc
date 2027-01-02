// Progress, derived from the Pay runs and live Milestones a list reads.
import {
  accountIsNextParty,
  groupCountsOf,
  type PayRunProgress,
  type PayRunsProgress,
  progressGroupOf,
  progressGroups,
  type ProgressMilestone,
} from "../lib/pay-run-progress.ts";
import { partiesOf } from "../lib/parties.ts";
import { isActive, isOverdue } from "../lib/pay-runs.ts";
import { byId, byName } from "./ordering.server.ts";
import {
  listingOf,
  type MilestoneRow,
  nextOf,
  partyNamesOf,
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
  const paid = active.filter((payRun) => payRun.payDate === payDate);
  const payGroups = new Set(paid.map(({ payGroup }) => payGroup.id)).size;
  const [first] = paid;
  return {
    payDate,
    payGroups,
    only:
      first && payGroups === 1
        ? {
            payGroup: first.payGroup.name,
            legalEntity: first.legalEntity?.name ?? null,
            payRunId: paid.length === 1 ? first.id : null,
          }
        : null,
  };
}

/**
 * Progress of the Pay runs `read`, each with its live Milestones, `today`:
 * every current one, not yet in pages, narrowed to those with their Account
 * as a Party to the next Milestone when `accountIsParty`.
 */
export function progressOfAll(
  read: { row: PayRunRow; milestones: MilestoneRow[] }[],
  today: string,
  accountIsParty = false,
): Pick<
  PayRunsProgress,
  | "today"
  | "payRuns"
  | "counts"
  | "groupCounts"
  | "accountPartyCount"
  | "later"
  | "nextPay"
> {
  const active: PayRunListing[] = [];
  const current: PayRunProgress[] = [];
  let later = 0;
  for (const { row, milestones: rows } of read) {
    const listing = listingOf(row, rows, today);
    if (isActive(listing.status)) active.push(listing);
    const group = progressGroupOf(listing, today);
    if (group === "later") later += 1;
    if (group === "later" || group === "historical") continue;
    const partyNames = partyNamesOf(row);
    // Named one by one, so no reason or Author goes with them.
    const milestones = rows.map((milestone): ProgressMilestone => ({
      id: milestone.id,
      name: milestone.name,
      plannedDate: milestone.plannedDate,
      state: milestone.state,
      overdue: isOverdue(milestone, today),
      parties: partiesOf(milestone.parties, partyNames),
    }));
    current.push({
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
  const all = progressGroups.flatMap(({ id }) =>
    current.filter(({ group }) => group === id).sort(byPayDateThenName),
  );
  const involved = all.filter(accountIsNextParty);
  const payRuns = accountIsParty ? involved : all;
  return {
    today,
    payRuns,
    counts: groupCountsOf(all),
    groupCounts: groupCountsOf(payRuns),
    accountPartyCount: involved.length,
    later,
    nextPay: nextPayOf(active, today),
  };
}
