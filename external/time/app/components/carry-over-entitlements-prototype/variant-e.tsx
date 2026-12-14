/**
 * PROTOTYPE (#707) variant E, A and C together: one search of Workers
 * over two views. Entitlements is A's table (the carried days in the
 * cell's sum, a status line, and the rest above the Adjustment dialog's
 * form); Carry-overs is C's table, one row per Worker and Type, with its
 * filters, grouped by Worker (C itself is left ungrouped, to compare).
 * The search and the view stay as you switch.
 */
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { statusOf } from "./model";
import { type VariantProps } from "./shared";
import { VariantA } from "./variant-a";
import { CarryOversView } from "./variant-c";

export function VariantE({ seen, adjust }: VariantProps) {
  const [view, setView] = useState<"entitlements" | "carry-overs">(
    "entitlements",
  );
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matched = seen.filter(({ worker }) => {
    const text =
      `${worker.name} ${worker.account} ${worker.country}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  // What wants a look among the Workers matched, on the Carry-overs tab.
  const amber = matched.filter((entry) => statusOf(entry)?.amber).length;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <SearchInput
          label="Search workers"
          placeholder="Name, account or country"
          className="w-full max-w-sm"
          value={query}
          onSearch={setQuery}
        />
        <div className="flex gap-1 rounded-md border p-0.5 text-sm">
          {(
            [
              ["entitlements", "Entitlements"],
              ["carry-overs", "Carry-overs"],
            ] as const
          ).map(([key, name]) => (
            <button
              key={key}
              type="button"
              onClick={() => setView(key)}
              className={cn(
                "flex items-center gap-1.5 rounded px-3 py-1",
                view === key ? "bg-muted font-medium" : "text-muted-foreground",
              )}
            >
              {name}
              {key === "carry-overs" && amber > 0 && (
                <span className="rounded-full bg-amber-100 px-1.5 text-xs text-amber-900 tabular-nums dark:bg-amber-950 dark:text-amber-200">
                  {amber}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      {matched.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No workers match{" "}
          <strong className="font-semibold text-foreground">{query}</strong>.
        </p>
      ) : view === "entitlements" ? (
        <VariantA seen={matched} adjust={adjust} />
      ) : (
        <CarryOversView seen={matched} adjust={adjust} grouped />
      )}
    </div>
  );
}
