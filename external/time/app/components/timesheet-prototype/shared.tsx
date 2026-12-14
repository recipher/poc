/**
 * PROTOTYPE (#737), throwaway: the small pieces every variant shows the same
 * way: what a day is beside work, and the state underneath.
 */
import { cn } from "@poc/ui/lib/utils";

import { type DayKind, type Timesheet, monthOf, today } from "./data";

/** A day's tag: a Holiday, Time off, or a non-Working day. */
export function DayTag({ kind }: { kind: DayKind }) {
  if (kind.kind === "working") return null;
  const text =
    kind.kind === "holiday"
      ? kind.name
      : kind.kind === "nonWorking"
        ? "Not a Working day"
        : `${kind.type}${kind.half ? `, ${kind.half} off` : ""}${kind.status === "Requested" ? " (requested)" : ""}`;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs whitespace-nowrap",
        kind.kind === "holiday" && "bg-amber-100 text-amber-900",
        kind.kind === "nonWorking" && "bg-muted text-muted-foreground",
        kind.kind === "timeOff" &&
          (kind.status === "Requested"
            ? "border border-dashed border-emerald-600 bg-emerald-500/15 text-emerald-900"
            : "bg-emerald-500 text-white"),
      )}
    >
      {text}
    </span>
  );
}

/** The prototype's state, shown on every variant (rule: surface the state). */
export function StatePanel({
  sheet,
  days,
}: {
  sheet: Timesheet;
  days: readonly string[];
}) {
  const shown = Object.fromEntries(
    days.filter((day) => sheet.records[day]).map((d) => [d, sheet.records[d]]),
  );
  return (
    <details className="mb-20 rounded-lg border border-dashed p-3 text-xs">
      <summary className="cursor-pointer font-mono text-muted-foreground">
        PROTOTYPE state · today {today} · month {monthOf(today)}
      </summary>
      <div className="mt-2 grid gap-3 md:grid-cols-3">
        <pre className="overflow-auto">{JSON.stringify(shown, null, 1)}</pre>
        <pre>
          submitted: {JSON.stringify(sheet.submitted, null, 1)}
          {"\n"}history: {JSON.stringify(sheet.history, null, 1)}
        </pre>
        <pre>{sheet.log.join("\n") || "(no changes yet)"}</pre>
      </div>
    </details>
  );
}
