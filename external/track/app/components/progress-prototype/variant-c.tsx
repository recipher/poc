// PROTOTYPE, never merge to main. C: a column a stage, from inputs to paid,
// so where the work has piled up shows first and each Pay run is one card.
import { cn } from "@poc/ui/lib/utils";
import { Link, useLocation } from "react-router";

import { cycleKindLabels } from "../../lib/pay-runs";
import {
  phases,
  type ProgressData,
  relativeDay,
  shortDate,
  troubleOf,
} from "./model";
import { placeOf } from "./marks";

export function VariantC({ data }: { data: ProgressData }) {
  const { runs, today, accounts } = data;
  const { search } = useLocation();
  return (
    <div className="-mx-6 overflow-x-auto px-6">
      <div className="grid min-w-[72rem] grid-cols-6 gap-3">
        {phases.map((phase) => {
          const held = runs
            .filter((run) => run.phase === phase.id)
            .sort(
              (a, b) =>
                Number(b.bucket === "attention") -
                Number(a.bucket === "attention"),
            );
          return (
            <section
              key={phase.id}
              aria-label={phase.label}
              className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted/60 p-2"
            >
              <header className="px-1 pt-1 pb-2">
                <h2 className="flex justify-between text-sm font-medium">
                  {phase.label}
                  <span className="text-muted-foreground tabular-nums">
                    {held.length}
                  </span>
                </h2>
                <p className="text-xs text-muted-foreground">{phase.hint}</p>
              </header>
              {held.map((run) => {
                const trouble = troubleOf(run, today);
                return (
                  <Link
                    key={run.id}
                    to={{ pathname: `/pay-runs/${run.id}`, search }}
                    className={cn(
                      "flex flex-col gap-2 rounded-md border bg-background p-3 text-sm hover:border-foreground",
                      trouble && "border-destructive",
                    )}
                  >
                    <span>
                      <span className="block font-medium">
                        {run.payGroup.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {placeOf(run, accounts.length > 1)}
                      </span>
                    </span>
                    {trouble ? (
                      <span className="text-destructive">{trouble}</span>
                    ) : (
                      run.next && (
                        <span>
                          {run.next.name}{" "}
                          <span className="text-muted-foreground">
                            {relativeDay(today, run.next.plannedDate)}
                          </span>
                        </span>
                      )
                    )}
                    <span className="flex flex-col text-xs text-muted-foreground">
                      <span>Pay date {shortDate(run.payDate)}</span>
                      {run.cycleKind !== "regular" && (
                        <span>{cycleKindLabels[run.cycleKind]}</span>
                      )}
                    </span>
                  </Link>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}
