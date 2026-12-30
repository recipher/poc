import { cn } from "@poc/ui/lib/utils";

const badges = {
  "carry-over": {
    text: "Carry-over · System",
    tone: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  },
  adjustment: {
    text: "Adjustment",
    tone: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
  },
  "yearly-addition": {
    text: "Yearly addition",
    tone: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  },
};

export function RecordBadge({ kind }: { kind: keyof typeof badges }) {
  return (
    <span
      className={cn(
        "inline-block rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        badges[kind].tone,
      )}
    >
      {badges[kind].text}
    </span>
  );
}
