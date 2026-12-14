import { cn } from "@poc/ui/lib/utils";

/**
 * Tells who made what adds to an Entitlement, wherever the two sit
 * together: the System's Carry-over, or an Administrator's Adjustment.
 */
export function RecordBadge({ kind }: { kind: "carry-over" | "adjustment" }) {
  return (
    <span
      className={cn(
        "inline-block rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        kind === "carry-over"
          ? "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200"
          : "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
      )}
    >
      {kind === "carry-over" ? "Carry-over · System" : "Adjustment"}
    </span>
  );
}
