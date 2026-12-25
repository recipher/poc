// What the Needs attention strip shows, and in what order.

/**
 * Every kind of item the strip shows, in its fixed order. A new kind takes
 * its place here, and the strip puts it there whenever it arrives, so what
 * loads later joins what's already shown without moving the rest about.
 */
export const attentionKinds = [
  "maintenance",
  "overduePayRuns",
  "blockedPayRuns",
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

/** `count` of a thing, by its singular and plural. */
const counted = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;

/** The items for `overdue` and `blocked` Pay runs: none for none. */
export function payRunAttention({
  overdue,
  blocked,
}: {
  overdue: number;
  blocked: number;
}): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (overdue > 0) {
    items.push({
      kind: "overduePayRuns",
      severity: "critical",
      label: counted(overdue, "Overdue Pay run", "Overdue Pay runs"),
      link: { app: "track", to: "/pay-runs?overdue=yes" },
    });
  }
  if (blocked > 0) {
    items.push({
      kind: "blockedPayRuns",
      severity: "critical",
      label: counted(blocked, "Blocked Pay run", "Blocked Pay runs"),
      link: { app: "track", to: "/pay-runs?status=blocked" },
    });
  }
  return items;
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
