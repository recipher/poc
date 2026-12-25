// What the Needs attention strip shows, and in what order.
import { counted } from "./counted.ts";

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
