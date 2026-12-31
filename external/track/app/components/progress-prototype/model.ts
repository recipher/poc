/**
 * PROTOTYPE, never merge to main. The question: "What should an
 * Account-level User see first in Track, to know where this period's Pay runs
 * stand?" Three variants on `/pay-runs`, switched by `?variant=A|B|C`.
 *
 * Verdict, 31 Dec 2026: A, the Tracker, as `/pay-runs`' default for everyone,
 * with the List a switch away. Parties show in A, the List and a Pay run's
 * Milestones, worded "Parties": they do have to act, but often off-platform,
 * through payroll operations, who update Track. A row's title links to its
 * Pay run; the rest of the row expands it.
 *
 * "Current" is this prototype's assumption: an active Pay run that has
 * started, is Overdue, or has its next Milestone within 14 days or its Pay
 * date within 31, and one Completed whose Pay date was in the last 14 days.
 * The rest are only counted, as "later".
 */
import {
  type CycleKind,
  isActive,
  isOpen,
  isOverdue,
  type MilestoneState,
  type Party,
  type PayRunStatus,
  payRunStatusOf,
} from "../../lib/pay-runs";

export interface Named {
  id: string;
  name: string;
}

export interface ProtoMilestone {
  id: string;
  name: string;
  side: string;
  role: string | null;
  plannedDate: string;
  parties?: readonly Party[];
  state: MilestoneState;
}

export interface ProtoRunInput {
  id: string;
  payGroup: Named;
  legalEntity: Named | null;
  account: Named | null;
  operationsTeam: Named | null;
  payrollProvider: Named | null;
  cycleKind: CycleKind;
  payDate: string;
  milestones: ProtoMilestone[];
}

export const phases = [
  { id: "inputs", label: "Inputs and payroll", hint: "Before approval" },
  { id: "approval", label: "Approval", hint: "Payroll to approve" },
  { id: "funding", label: "Funding", hint: "Money to send" },
  { id: "pay-day", label: "Pay day", hint: "Ready to pay" },
  { id: "after", label: "After pay day", hint: "Payslips and filings" },
  { id: "done", label: "Completed", hint: "Last 14 days" },
] as const;
export type PhaseId = (typeof phases)[number]["id"];

export type Bucket = "attention" | "under-way" | "soon" | "done" | "later";

export interface ProtoRun extends ProtoRunInput {
  status: PayRunStatus;
  overdue: boolean;
  /** Its open Milestone planned first, as the list's "Next" is. */
  next: ProtoMilestone | null;
  blocked: ProtoMilestone | null;
  overdueCount: number;
  closed: number;
  phase: PhaseId;
  bucket: Bucket;
}

const day = 86_400_000;
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / day);
export const addDays = (iso: string, days: number) =>
  new Date(Date.parse(iso) + days * day).toISOString().slice(0, 10);

function phaseOf(next: ProtoMilestone | null): PhaseId {
  if (!next) return "done";
  if (next.side === "pay-date") return "pay-day";
  if (next.side === "after") return "after";
  if (next.role === "payroll-approval") return "approval";
  if (next.role === "funding-due") return "funding";
  return "inputs";
}

export function derive(run: ProtoRunInput, today: string): ProtoRun {
  const { milestones } = run;
  const status = payRunStatusOf(milestones.map(({ state }) => state));
  const next = milestones
    .filter(({ state }) => isOpen(state))
    .reduce<ProtoMilestone | null>(
      (first, each) =>
        first && first.plannedDate <= each.plannedDate ? first : each,
      null,
    );
  const overdueCount = milestones.filter((each) =>
    isOverdue(each, today),
  ).length;
  const untilNext = next ? daysBetween(today, next.plannedDate) : 0;
  const untilPay = daysBetween(today, run.payDate);
  const bucket: Bucket = !isActive(status)
    ? untilPay >= -14
      ? "done"
      : "later"
    : status === "blocked" || overdueCount > 0
      ? "attention"
      : status === "in-progress"
        ? "under-way"
        : untilNext <= 14 || untilPay <= 31
          ? "soon"
          : "later";
  return {
    ...run,
    status,
    overdue: overdueCount > 0,
    overdueCount,
    next,
    blocked: milestones.find(({ state }) => state === "blocked") ?? null,
    closed: milestones.filter(({ state }) => !isOpen(state)).length,
    phase: phaseOf(next),
    bucket,
  };
}

export interface ProgressData {
  today: string;
  /** The current ones, by Pay date. */
  runs: ProtoRun[];
  /** Active ones too far off to be current. */
  later: number;
  accounts: Named[];
}

export function progressOf(
  inputs: ProtoRunInput[],
  today: string,
  accountId: string | null,
): ProgressData {
  const accounts = [
    ...new Map(
      inputs.flatMap(({ account }) =>
        account ? [[account.id, account] as const] : [],
      ),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const all = inputs
    .filter(({ account }) => !accountId || account?.id === accountId)
    .map((run) => derive(run, today))
    .sort(
      (a, b) =>
        a.payDate.localeCompare(b.payDate) ||
        a.payGroup.name.localeCompare(b.payGroup.name),
    );
  return {
    today,
    accounts,
    runs: all.filter(({ bucket }) => bucket !== "later"),
    later: all.filter(
      ({ bucket, status }) => bucket === "later" && isActive(status),
    ).length,
  };
}

const short = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
export const shortDate = (iso: string) => short.format(new Date(iso));

export function relativeDay(today: string, iso: string) {
  const days = daysBetween(today, iso);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/** Why a Pay run needs attention: no Blocked reason, which they don't see. */
export function troubleOf(run: ProtoRun, today: string) {
  if (run.blocked) return `${run.blocked.name} is blocked`;
  if (run.overdue && run.next) {
    const days = daysBetween(run.next.plannedDate, today);
    const more = run.overdueCount - 1;
    return `${run.next.name} is ${days} ${days === 1 ? "day" : "days"} overdue${more > 0 ? `, and ${more} more` : ""}`;
  }
  return null;
}
