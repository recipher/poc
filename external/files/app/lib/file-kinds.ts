// File kinds (docs/glossary/files.md), and how long each has a Transfer
// kept (ADR 0113).

const kinds = {
  payroll_input: { label: "Payroll input", days: 90 },
  payroll_result: { label: "Payroll result", days: 90 },
  payslip: { label: "Payslip", days: 90 },
  contract: { label: "Contract", days: 90 },
  identity_document: { label: "Identity document", days: 30 },
  bank_details: { label: "Bank details", days: 30 },
  other: { label: "Other", days: 30 },
} as const;

export type FileKind = keyof typeof kinds;

export const fileKinds = Object.keys(kinds) as FileKind[];

export const fileKindLabel = (kind: FileKind): string => kinds[kind].label;

/** Files of these `kinds` in words, as "2 payslips, 1 contract". */
export function kindsText(kindsHeld: readonly FileKind[]): string {
  const counts = new Map<FileKind, number>();
  for (const kind of kindsHeld) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts]
    .map(([kind, count]) => {
      const label =
        kind === "other" ? "other file" : fileKindLabel(kind).toLowerCase();
      return `${count} ${label}${count === 1 || label.endsWith("s") ? "" : "s"}`;
    })
    .join(", ");
}

const ukDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The UK's date at `at`, as `YYYY-MM-DD`. */
export function ukDateOf(at: Date): string {
  const parts = Object.fromEntries(
    ukDay.formatToParts(at).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * The last day, in UK time, that a Transfer of files of these `kinds` can be
 * downloaded if it's sent at `sentAt`: it goes whole, at the shortest period
 * of any of them.
 */
export function expiryDateOf(
  kindsSent: readonly [FileKind, ...FileKind[]],
  sentAt: Date,
): string {
  return daysAfter(
    ukDateOf(sentAt),
    Math.min(...kindsSent.map((kind) => kinds[kind].days)),
  );
}

/** The date `days` after `date`, each `YYYY-MM-DD`. */
export function daysAfter(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
