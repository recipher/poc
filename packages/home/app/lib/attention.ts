import { filesToDoPage, yourFilesPage } from "@poc/chrome/record-pages";
import type { FilesSummary } from "@poc/tools/files-home";
import type {
  CoveredSummary,
  ManagerSummary,
  WorkerSummary,
} from "@poc/tools/time-home";

import { ofAccount, unallocated, yourAccounts } from "./account-filter.ts";
import { counted, formatCount } from "./counted.ts";

/**
 * Every kind of item the strip shows, in its fixed order. A new kind takes
 * its place here, and the strip puts it there whenever it arrives, so what
 * loads later joins what's already shown without moving the rest about.
 */
export const attentionKinds = [
  "maintenance",
  "overduePayRuns",
  "blockedPayRuns",
  "copiesToDelete",
  "possibleMistakes",
  "draftSchedules",
  "misassignedWorkers",
  "filesToDownload",
  "fileRequests",
  "filesToDo",
  "requestedLeave",
  "unallocatedLeave",
  "teamMissingDays",
  "unallocatedMissingDays",
  "teamOpenAbsences",
  "unallocatedOpenAbsences",
  "teamRequirements",
  "unallocatedRequirements",
  "ownMissingDays",
  "ownOpenAbsence",
  "ownCarryOvers",
  "ownRequirements",
] as const;

export type AttentionKind = (typeof attentionKinds)[number];

export interface AttentionItem {
  kind: AttentionKind;
  severity: "critical" | "warning" | "info";
  label: string;
  link?: { app: string; to: string };
}

export const inOrder = (items: readonly AttentionItem[]) =>
  attentionKinds.flatMap((kind) => items.filter((item) => item.kind === kind));

export function payRunAttention(
  { overdue, blocked }: { overdue: number; blocked: number },
  account: string | null = null,
): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (overdue > 0) {
    items.push({
      kind: "overduePayRuns",
      severity: "critical",
      label: counted(overdue, "Overdue Pay run", "Overdue Pay runs"),
      link: { app: "track", to: ofAccount("/pay-runs?overdue=yes", account) },
    });
  }
  if (blocked > 0) {
    items.push({
      kind: "blockedPayRuns",
      severity: "critical",
      label: counted(blocked, "Blocked Pay run", "Blocked Pay runs"),
      link: {
        app: "track",
        to: ofAccount("/pay-runs?status=blocked", account),
      },
    });
  }
  return items;
}

export interface DraftSchedules {
  drafts: number;
  outOfDate: number;
}

export function draftSchedulesAttention({
  drafts,
  outOfDate,
}: DraftSchedules): AttentionItem[] {
  if (drafts === 0) return [];
  const waiting = counted(drafts, "Draft Schedule", "Draft Schedules");
  const alsoOutOfDate =
    outOfDate > 0 ? ` (${formatCount(outOfDate)} Out of date)` : "";
  return [
    {
      kind: "draftSchedules",
      severity: "warning",
      label: `${waiting} awaiting approval${alsoOutOfDate}`,
      link: { app: "entities", to: "/schedules" },
    },
  ];
}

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

export function teamAttention(
  {
    requestedLeave,
    missingTimesheetDays,
    openAbsences,
    unbookedRequirements,
  }: ManagerSummary["attention"],
  account: string | null = null,
): AttentionItem[] {
  const team = ofAccount("/team", account);
  const absentWorker = `/team/${openAbsences.workerId}/time-off`;
  const openAbsence =
    account === yourAccounts ? ofAccount(absentWorker, account) : absentWorker;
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
      link: { app: "time", to: ofAccount("/team?decide=1", account) },
    },
    {
      kind: "teamMissingDays",
      count: missingTimesheetDays,
      severity: "warning",
      label: `${counted(missingTimesheetDays, "Missing day", "Missing days")} on your Workers’ Timesheets`,
      link: { app: "time", to: ofAccount("/team?missing=1", account) },
    },
    {
      kind: "teamOpenAbsences",
      count: openAbsences.count,
      severity: "info",
      label: `${counted(openAbsences.count, "Open Absence", "Open Absences")} among your Workers`,
      link: {
        app: "time",
        to: openAbsences.workerId === null ? team : openAbsence,
      },
    },
    {
      kind: "teamRequirements",
      count: unbookedRequirements,
      severity: "warning",
      label: `${counted(unbookedRequirements, "Requirement", "Requirements")} not yet booked among your Workers`,
      link: { app: "time", to: team },
    },
  ];
  return some(items);
}

/** Of the Unallocated Workers alone that the User's HR teams cover. */
export function unallocatedAttention({
  requestedLeave,
  missingTimesheetDays,
  openAbsences,
  unbookedRequirements,
}: CoveredSummary["attention"]): AttentionItem[] {
  const inTeam = (path: string) => ({
    app: "time",
    to: ofAccount(path, unallocated),
  });
  return some([
    {
      kind: "unallocatedLeave",
      count: requestedLeave,
      severity: "warning",
      label: `${counted(requestedLeave, "Leave request to decide", "Leave requests to decide")} for Unallocated Workers`,
      link: inTeam("/team?decide=1"),
    },
    {
      kind: "unallocatedMissingDays",
      count: missingTimesheetDays,
      severity: "warning",
      label: `${counted(missingTimesheetDays, "Missing day", "Missing days")} on Unallocated Workers’ Timesheets`,
      link: inTeam("/team?missing=1"),
    },
    {
      kind: "unallocatedOpenAbsences",
      count: openAbsences.count,
      severity: "info",
      label: `${counted(openAbsences.count, "Open Absence", "Open Absences")} among Unallocated Workers`,
      link: inTeam(
        openAbsences.workerId === null
          ? "/team"
          : `/team/${openAbsences.workerId}/time-off`,
      ),
    },
    {
      kind: "unallocatedRequirements",
      count: unbookedRequirements,
      severity: "warning",
      label: `${counted(unbookedRequirements, "Requirement", "Requirements")} not yet booked among Unallocated Workers`,
      link: inTeam("/team"),
    },
  ]);
}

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

export function filesAttention({
  counterparty,
  staff,
}: FilesSummary): AttentionItem[] {
  const theirCopies = counterparty?.copiesToDelete ?? 0;
  const copies = theirCopies + (staff?.copiesToDelete ?? 0);
  const { filesToDownload = 0, fileRequests = { count: 0, overdue: 0 } } =
    counterparty ?? {};
  const { possibleMistakes = 0, toDo = 0 } = staff ?? {};
  const overdue =
    fileRequests.overdue > 0
      ? ` (${formatCount(fileRequests.overdue)} overdue)`
      : "";
  return some([
    {
      kind: "copiesToDelete",
      count: copies,
      severity: "critical",
      label: `Confirm you deleted your copies (${formatCount(copies)})`,
      link: theirCopies > 0 ? yourFilesPage : filesToDoPage,
    },
    {
      kind: "possibleMistakes",
      count: possibleMistakes,
      severity: "critical",
      label: `${counted(possibleMistakes, "possible mistake", "possible mistakes")} in Files`,
      link: filesToDoPage,
    },
    {
      kind: "filesToDownload",
      count: filesToDownload,
      severity: "warning",
      label: counted(filesToDownload, "file to download", "files to download"),
      link: yourFilesPage,
    },
    {
      kind: "fileRequests",
      count: fileRequests.count,
      severity: "warning",
      label: `${counted(fileRequests.count, "File request to answer", "File requests to answer")}${overdue}`,
      link: yourFilesPage,
    },
    {
      kind: "filesToDo",
      count: toDo,
      severity: "warning",
      label: `${counted(toDo, "thing to do", "things to do")} in Files`,
      link: filesToDoPage,
    },
  ]);
}

const some = (items: (AttentionItem & { count: number })[]): AttentionItem[] =>
  items.flatMap(({ count, ...item }) => (count > 0 ? [item] : []));
