/**
 * PROTOTYPE (#707) variant D, B again for many Types: the Type columns
 * leave the table, which becomes a list of Workers down the side, as the
 * Policies tab lists Policies, each with a count of what wants a look.
 * The chosen Worker's page has a strip of their Types, each a small card
 * with its Entitlement and status, and below it the three-year ledger of
 * the one Type chosen, at the panel's full width.
 */
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { statusOf, yearText } from "./model";
import { type VariantProps } from "./shared";
import { TypeLedger } from "./variant-b";

export function VariantD({ seen, adjust }: VariantProps) {
  const workers = [...new Set(seen.map((entry) => entry.worker))];
  const [chosen, setChosen] = useState(workers[0]!.id);
  const [typeId, setTypeId] = useState<string>();
  const own = seen.filter((entry) => entry.worker.id === chosen);
  const shown = own.find(({ cell }) => cell.type.id === typeId) ?? own[0]!;
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <ul className="w-full shrink-0 divide-y text-sm lg:w-64">
        {workers.map((worker) => {
          const amber = seen.filter(
            (entry) => entry.worker === worker && statusOf(entry)?.amber,
          ).length;
          return (
            <li key={worker.id}>
              <button
                type="button"
                onClick={() => setChosen(worker.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded px-2 py-2 text-left hover:bg-muted/50",
                  worker.id === chosen && "bg-muted",
                )}
              >
                <span>
                  <span className="block font-medium">{worker.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {worker.account} · {worker.country}
                  </span>
                </span>
                {amber > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-900 tabular-nums dark:bg-amber-950 dark:text-amber-200">
                    {amber}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <section className="flex min-w-0 flex-1 flex-col gap-4">
        <div>
          <h3 className="font-medium">{shown.worker.name}’s Entitlements</h3>
          <p className="text-xs text-muted-foreground">
            Leave year {yearText(shown.worker.current)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {own.map((entry) => {
            const status = statusOf(entry);
            return (
              <button
                key={entry.cell.type.id}
                type="button"
                onClick={() => setTypeId(entry.cell.type.id)}
                className={cn(
                  "flex min-w-36 flex-col rounded-md border px-3 py-2 text-left text-sm hover:bg-muted/50",
                  entry === shown && "border-foreground bg-muted",
                )}
              >
                <span className="text-xs text-muted-foreground">
                  {entry.cell.type.name}
                </span>
                <span className="font-medium tabular-nums">
                  {entry.entitlement}
                </span>
                <span
                  className={cn(
                    "text-xs",
                    status?.amber
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-muted-foreground",
                  )}
                >
                  {status?.text ?? " "}
                </span>
              </button>
            );
          })}
        </div>
        <TypeLedger seen={shown} adjust={adjust} />
      </section>
    </div>
  );
}
