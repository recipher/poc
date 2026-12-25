// What the Needs attention strip shows, and in what order.
import { counted } from "./counted.ts";
import type { ManagerSummary, WorkerSummary } from "./time-summary.server.ts";

/**
 * Every kind of item the strip shows, in its fixed order. A new kind takes
 * its place here, and the strip puts it there whenever it arrives, so what
 * loads later joins what's already shown without moving the rest about.
 */
export const attentionKinds = [
  "maintenance",
  "overduePayRuns",
  "blockedPayRuns",
  "draftSchedules",
  "misassignedWorkers",
  "requestedLeave",
  "teamMissingDays",
  "teamOpenAbsences",
  "teamRequirements",
  "ownMissingDays",
  "ownOpenAbsence",
  "ownCarryOvers",
  "ownRequirements",
] as const;

export type AttentionKind = (typeof attentionKinds)[number];

/** One line of the strip: at most one of each kind, which says how many. */
export interface AttentionItem {
  kind: AttentionKind;
  severity: "critical" | "warning" | "info";
  label: string;
  /** Where the App that owns it shows it: none for a notice. */
  link?: { app: string; to: string };
}

/** `items` in the strip's order, whatever order they came in. */
export const inOrder = (items: readonly AttentionItem[]) =>
  attentionKinds.flatMap((kind) => items.filter((item) => item.kind === kind));

/**
 * The items for `overdue` and `blocked` Pay runs, those of the Account
 * `account` alone if it's given: none for none.
 */
export function payRunAttention(
  { overdue, blocked }: { overdue: number; blocked: number },
  account: string | null = null,
): AttentionItem[] {
  const ofAccount = account === null ? "" : `&account=${account}`;
  const items: AttentionItem[] = [];
  if (overdue > 0) {
    items.push({
      kind: "overduePayRuns",
      severity: "critical",
      label: counted(overdue, "Overdue Pay run", "Overdue Pay runs"),
      link: { app: "track", to: `/pay-runs?overdue=yes${ofAccount}` },
    });
  }
  if (blocked > 0) {
    items.push({
      kind: "blockedPayRuns",
      severity: "critical",
      label: counted(blocked, "Blocked Pay run", "Blocked Pay runs"),
      link: { app: "track", to: `/pay-runs?status=blocked${ofAccount}` },
    });
  }
  return items;
}

/** How many Drafts await approval, and how many of them are Out of date. */
export interface DraftSchedules {
  drafts: number;
  outOfDate: number;
}

/** The item for the Draft Schedules awaiting approval: none for none. */
export function draftSchedulesAttention({
  drafts,
  outOfDate,
}: DraftSchedules): AttentionItem[] {
  if (drafts === 0) return [];
  const waiting = counted(drafts, "Draft Schedule", "Draft Schedules");
  const stale =
    outOfDate > 0 ? ` (${outOfDate.toLocaleString("en-GB")} Out of date)` : "";
  return [
    {
      kind: "draftSchedules",
      severity: "warning",
      label: `${waiting} awaiting approval${stale}`,
      link: { app: "entities", to: "/schedules" },
    },
  ];
}

/** The item for `count` Misassigned Workers: none for none. */
export const misassignedAttention = (count: number): AttentionItem[] =>
  count === 0
    ? []
    : [
        {
          kind: "misassignedWorkers",
          severity: "warning",
          label: counted(count, "Misassigned Worker", "Misassigned Workers"),
          link: { app: "worker", to: "/?misassigned" },
        },
      ];

/** The notice of the Apps under Maintenance, by `labels`: none for none. */
export const maintenanceAttention = (
  labels: readonly string[],
): AttentionItem[] =>
  labels.length === 0
    ? []
    : [
        {
          kind: "maintenance",
          severity: "info",
          label: `Maintenance active: ${labels.join(", ")}`,
        },
      ];

/**
 * The items for the Workers the User manages, as Time counts them, those of
 * the Account `account` alone if it's given: none for none.
 */
export function teamAttention(
  {
    requestedLeave,
    missingTimesheetDays,
    openAbsences,
    unbookedRequirements,
  }: ManagerSummary["attention"],
  account: string | null = null,
): AttentionItem[] {
  const ofAccount = account === null ? "" : `account=${account}`;
  const team = ofAccount && `?${ofAccount}`;
  const filtered = (filter: string) =>
    `/team?${filter}${ofAccount && `&${ofAccount}`}`;
  const items: (AttentionItem & { count: number })[] = [
    {
      kind: "requestedLeave",
      count: requestedLeave,
      severity: "warning",
      label: counted(
        requestedLeave,
        "Leave request to decide",
        "Leave requests to decide",
      ),
      link: { app: "time", to: filtered("decide=1") },
    },
    {
      kind: "teamMissingDays",
      count: missingTimesheetDays,
      severity: "warning",
      label: `${counted(missingTimesheetDays, "Missing day", "Missing days")} on your Workers’ Timesheets`,
      link: { app: "time", to: filtered("missing=1") },
    },
    {
      kind: "teamOpenAbsences",
      count: openAbsences.count,
      severity: "info",
      label: `${counted(openAbsences.count, "Open Absence", "Open Absences")} among your Workers`,
      link: {
        app: "time",
        to:
          openAbsences.workerId === null
            ? `/team${team}`
            : `/team/${openAbsences.workerId}/time-off`,
      },
    },
    {
      kind: "teamRequirements",
      count: unbookedRequirements,
      severity: "warning",
      label: `${counted(unbookedRequirements, "Requirement", "Requirements")} not yet booked among your Workers`,
      link: { app: "time", to: `/team${team}` },
    },
  ];
  return some(items);
}

/** The items for the User's own Worker, as Time counts them: none for none. */
export function ownAttention({
  missingTimesheetDays,
  openAbsences,
  expiringCarryOvers,
  unbookedRequirements,
}: WorkerSummary["attention"]): AttentionItem[] {
  const myTimeOff = { app: "time", to: "/my-time-off" };
  return some([
    {
      kind: "ownMissingDays",
      count: missingTimesheetDays,
      severity: "warning",
      label: `${counted(missingTimesheetDays, "Missing day", "Missing days")} on your Timesheet`,
      link: { app: "time", to: "/my-timesheet" },
    },
    {
      kind: "ownOpenAbsence",
      count: openAbsences,
      severity: "info",
      label: "Your Absence has no end date yet",
      link: myTimeOff,
    },
    {
      kind: "ownCarryOvers",
      count: expiringCarryOvers,
      severity: "warning",
      label: counted(
        expiringCarryOvers,
        "Carry-over of yours expires soon",
        "Carry-overs of yours expire soon",
      ),
      link: myTimeOff,
    },
    {
      kind: "ownRequirements",
      count: unbookedRequirements,
      severity: "warning",
      label: `${counted(unbookedRequirements, "Requirement", "Requirements")} you haven’t booked yet`,
      link: myTimeOff,
    },
  ]);
}

/** The items there are any of. */
const some = (items: (AttentionItem & { count: number })[]): AttentionItem[] =>
  items.flatMap(({ count, ...item }) => (count > 0 ? [item] : []));
