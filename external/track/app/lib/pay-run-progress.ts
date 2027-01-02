// What Progress shows of a Pay run: whether it's current, the group it
// falls in, and what it says of its Milestones. Worked out from its live
// Milestones and today's UTC date as it's read, never stored.
import type { Named } from "../data/track.server";
import type { Party } from "./parties.ts";
import {
  type CycleKind,
  isActive,
  isOpen,
  type MilestoneState,
  type PayRunStatus,
} from "./pay-runs.ts";

/** How near today, in days, a Pay run must be for Progress to show it. */
export const currentWithin = {
  /** Since its Pay date, once Completed. */
  completed: 14,
  /** Until its next Milestone, while Not started. */
  nextMilestone: 14,
  /** Until its Pay date, while Not started. */
  payDate: 31,
} as const;

/** The groups of current Pay runs, in the order Progress shows them. */
export const progressGroups = [
  { id: "attention", label: "Needs attention" },
  { id: "under-way", label: "Under way" },
  { id: "soon", label: "Starting soon" },
  {
    id: "completed",
    label: `Completed in the last ${currentWithin.completed} days`,
  },
] as const;

export type ProgressGroup = (typeof progressGroups)[number]["id"];

/** A Milestone as Progress shows it, to every User without its reason. */
export interface ProgressMilestone {
  id: string;
  name: string;
  plannedDate: string;
  state: MilestoneState;
  /** Open and planned before today's UTC date. */
  overdue: boolean;
  /** Its Parties, in order, or `null` while Track doesn't know them. */
  parties: Party[] | null;
}

/** A current Pay run as Progress shows it. */
export interface PayRunProgress {
  id: string;
  group: ProgressGroup;
  payGroup: Named;
  legalEntity: Named | null;
  account: Named | null;
  cycleKind: CycleKind;
  payDate: string;
  /** Its live Milestones, in order. */
  milestones: ProgressMilestone[];
  /** Its open Milestone planned first, or `null` once none is open. */
  nextMilestone: ProgressMilestone | null;
}

/**
 * A page of the current Pay runs that match, and what's said of every page:
 * its counts, later count and next Pay date. All but the rows, their pages
 * and `groupCounts` stay the same when it's narrowed to the Pay runs with
 * their Account as a Party to the next Milestone.
 */
export interface PayRunsProgress {
  /** Whether the User may see any Pay run at all, matching or not. */
  held: boolean;
  /** The UTC date it was worked out on. */
  today: string;
  /** The page's, by group, each by Pay date then Pay group. */
  payRuns: PayRunProgress[];
  page: number;
  pages: number;
  /** How many a full page holds. */
  size: number;
  /** How many its pages hold together, once narrowed. */
  total: number;
  /** How many each group holds of all that match, for the summary. */
  counts: Record<ProgressGroup, number>;
  /** How many each group shows, once narrowed. */
  groupCounts: Record<ProgressGroup, number>;
  /** How many have their Account as a Party to the next Milestone. */
  accountPartyCount: number;
  /** How many active Pay runs are too far ahead to be current. */
  later: number;
  /**
   * The first Pay date from today of any active Pay run, later ones
   * included, and how many Pay groups it pays, with an only one's name and
   * Legal Entity, and its Pay run unless it has several that day.
   */
  nextPay: {
    payDate: string;
    payGroups: number;
    only: {
      payGroup: string;
      legalEntity: string | null;
      payRunId: string | null;
    } | null;
  } | null;
  /** The Accounts of every Pay run the User may see, matching or not. */
  accounts: Named[];
  /** The Payroll teams of every Pay run the User may see, likewise. */
  operationsTeams: Named[];
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * The group a Pay run falls in on `today`, or why Progress doesn't show it:
 * `later`, active but too far ahead, or `historical`.
 */
export function progressGroupOf(
  payRun: {
    status: PayRunStatus;
    overdue: boolean;
    nextMilestone: { plannedDate: string } | null;
    payDate: string;
  },
  today: string,
): ProgressGroup | "later" | "historical" {
  const { status, overdue, nextMilestone, payDate } = payRun;
  if (!isActive(status)) {
    return status === "completed" &&
      daysBetween(payDate, today) <= currentWithin.completed
      ? "completed"
      : "historical";
  }
  if (status === "blocked" || overdue) return "attention";
  if (status === "in-progress") return "under-way";
  const soon =
    (nextMilestone !== null &&
      daysBetween(today, nextMilestone.plannedDate) <=
        currentWithin.nextMilestone) ||
    daysBetween(today, payDate) <= currentWithin.payDate;
  return soon ? "soon" : "later";
}

/** `day` as someone on `today` says it: `in 3 days`, `yesterday`. */
export function relativeDay(today: string, day: string) {
  const days = daysBetween(today, day);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/** Whether a Pay run's Account is a Party to its next Milestone. */
export const accountIsNextParty = ({ nextMilestone }: PayRunProgress) =>
  nextMilestone?.parties?.some(({ kind }) => kind === "account") ?? false;

/** How many of `payRuns` each group holds. */
export const groupCountsOf = (payRuns: readonly PayRunProgress[]) =>
  Object.fromEntries(
    progressGroups.map(({ id }) => [
      id,
      payRuns.filter(({ group }) => group === id).length,
    ]),
  ) as Record<ProgressGroup, number>;

/** How many of `milestones` are Completed or Skipped. */
export const doneOf = (milestones: readonly ProgressMilestone[]) =>
  milestones.filter(({ state }) => !isOpen(state)).length;

/** The Blocked Milestone a Pay run's row names, if it has one. */
const blockedOf = ({ milestones }: PayRunProgress) =>
  milestones.find(({ state }) => state === "blocked");

/**
 * The Parties a Pay run's row shows: its Blocked Milestone's, even when Track
 * doesn't know them, or else its next one's.
 */
export const rowPartiesOf = (payRun: PayRunProgress) =>
  (blockedOf(payRun) ?? payRun.nextMilestone)?.parties ?? null;

/**
 * What's wrong with a Pay run, or `null`: its Blocked Milestone, or else its
 * next one and how many days Overdue it is, and how many others are. It
 * never says why, nor that there's a reason.
 */
export function troubleOf(payRun: PayRunProgress, today: string) {
  const { milestones, nextMilestone } = payRun;
  const othersOverdue = (named: ProgressMilestone) =>
    milestones.filter(({ id, overdue }) => overdue && id !== named.id).length;
  const blocked = blockedOf(payRun);
  if (blocked) {
    const others = othersOverdue(blocked);
    return `${blocked.name} is Blocked${others > 0 ? `, and ${others} ${others === 1 ? "other" : "others"} Overdue` : ""}`;
  }
  if (!nextMilestone?.overdue) return null;
  const days = daysBetween(nextMilestone.plannedDate, today);
  const more = othersOverdue(nextMilestone);
  return `${nextMilestone.name} is ${days} ${days === 1 ? "day" : "days"} Overdue${more > 0 ? `, and ${more} more` : ""}`;
}
