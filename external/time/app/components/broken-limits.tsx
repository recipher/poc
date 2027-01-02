import { cn } from "@poc/ui/lib/utils";

import type { BrokenLimit } from "../lib/limits";

export function BrokenLimits({
  label,
  limits,
  approving = false,
}: {
  label: string;
  limits: readonly Pick<BrokenLimit, "line" | "agreed">[];
  approving?: boolean;
}) {
  if (limits.length === 0) return null;
  return (
    <ul
      aria-label={label}
      className="mt-1 flex flex-col gap-0.5 px-1 text-xs font-medium"
    >
      {limits.map(({ line, agreed }) => (
        <li
          key={line}
          className={cn(agreed ? "text-muted-foreground" : "text-warning-text")}
        >
          {line}
          {approving && !agreed && (
            <strong className="font-bold"> · approving it agrees to it</strong>
          )}
        </li>
      ))}
    </ul>
  );
}
