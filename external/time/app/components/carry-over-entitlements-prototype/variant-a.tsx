/**
 * PROTOTYPE (#707) variant A, "In the cell": the table as it is today.
 * Each cell's sum gains the days carried, and a third line says the one
 * thing worth knowing of the Carry-over. Everything else (what was left,
 * the rule it was fixed with, the Fixes) is in the Adjustment dialog,
 * above its form. The list beneath stays Adjustments alone.
 */
import { cn } from "@poc/ui/lib/utils";

import { signedText } from "../../lib/balances";
import { shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";
import {
  carryOverSentences,
  ruleText,
  type Seen,
  statusOf,
  sumOf,
  types,
  yearText,
} from "./model";
import { Kind, type VariantProps, WorkerName } from "./shared";

export function VariantA({ seen, adjust }: VariantProps) {
  const workers = [...new Set(seen.map((entry) => entry.worker))];
  const made = seen.flatMap((entry) =>
    entry.cell.adjustments.map((adjustment) => ({ entry, adjustment })),
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <table aria-label="Entitlements" className="text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="min-w-64 py-2 pr-4 font-medium">Worker</th>
              <th className="py-2 pr-4 font-medium">Leave year</th>
              {types.map((type) => (
                <th key={type.id} className="py-2 pr-4 font-medium">
                  {type.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {workers.map((worker) => {
              const own = seen.filter((entry) => entry.worker === worker);
              return (
                <tr key={worker.id}>
                  <th scope="row" className="py-2 pr-4 text-left font-normal">
                    <WorkerName seen={own[0]!} />
                  </th>
                  <td className="py-2 pr-4 text-xs whitespace-nowrap text-muted-foreground">
                    {shortDayText(worker.current.start)} –<br />
                    {shortDayText(worker.current.end)}
                  </td>
                  {types.map((type) => {
                    const entry = own.find(
                      ({ cell }) => cell.type.id === type.id,
                    );
                    if (!entry)
                      return (
                        <td
                          key={type.id}
                          className="py-2 pr-4 text-muted-foreground"
                        >
                          –
                        </td>
                      );
                    const sum = sumOf(entry);
                    const status = statusOf(entry);
                    return (
                      <td key={type.id} className="p-0.5 pr-4 align-top">
                        <button
                          type="button"
                          className="block w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                          onClick={() => adjust({ seen: entry })}
                        >
                          <span className="block font-medium tabular-nums">
                            {entry.entitlement}
                          </span>
                          {sum && (
                            <span className="block text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                              {sum}
                            </span>
                          )}
                          {status && (
                            <span
                              className={cn(
                                "block text-xs whitespace-nowrap",
                                status.amber
                                  ? "text-amber-700 dark:text-amber-400"
                                  : "text-muted-foreground",
                              )}
                            >
                              {status.text}
                            </span>
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Each Worker’s Entitlement for the Leave year they’re in, with what
        carried over into it. Click one to see how it’s made up, and adjust it.
      </p>
      <section className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">Adjustments made</h3>
        {made.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet.</p>
        ) : (
          <ul className="max-w-3xl divide-y text-sm">
            {made.map(({ entry, adjustment }) => (
              <li
                key={adjustment.id}
                className="flex items-baseline gap-3 py-2"
              >
                <span className="w-20 shrink-0 font-medium tabular-nums">
                  {signedText(adjustment.days)} days
                </span>
                <span className="flex-1">
                  {entry.worker.name}, {entry.cell.type.name},{" "}
                  {adjustment.year === "this" ? "this" : "next"} Leave year
                  <span className="block text-xs text-muted-foreground">
                    “{adjustment.reason}”, {adjustment.by},{" "}
                    {shortDayText(adjustment.on)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** How the Entitlement is made up, above the dialog's form. */
export function MadeUp({ seen }: { seen: Seen }) {
  const { cell, carryOver, lapsed, policyMoved, worker } = seen;
  const row = "flex items-baseline justify-between gap-4 py-1.5";
  return (
    <div className="rounded-md border px-3 py-1 text-sm">
      <div className="py-1.5 text-xs text-muted-foreground">
        This Leave year, {yearText(worker.current)}
      </div>
      <div className={cn(row, "border-t")}>
        <span>
          Allowance
          {cell.proRated && (
            <span className="block text-xs text-muted-foreground">
              {cell.allowance} pro-rated: {cell.proRated.why}
            </span>
          )}
        </span>
        <span className="tabular-nums">{seen.base}</span>
      </div>
      <div className={cn(row, "border-t")}>
        <span className="flex flex-col gap-1">
          <span className="flex items-center gap-2">
            Carried over <Kind kind="carry-over" />
          </span>
          {carryOver ? (
            <span className="text-xs text-muted-foreground">
              {carryOverSentences(seen).map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
              <span className="mt-1 block">
                Fixed {shortDayText(carryOver.made)} by:{" "}
                {ruleText(carryOver.rule)}; Allowance {carryOver.allowance}.
              </span>
              {carryOver.fixedAgain && (
                <span className="block">
                  Fixed again {shortDayText(carryOver.fixedAgain.on)} (
                  {carryOver.fixedAgain.why}): was {carryOver.fixedAgain.was}.
                </span>
              )}
              {policyMoved && (
                <span className="block text-amber-700 dark:text-amber-400">
                  The Policy now says: {ruleText(cell.policy)}. That applies
                  from the next Carry-over.
                </span>
              )}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {cell.none ?? "None."}
            </span>
          )}
        </span>
        <span className="tabular-nums">
          {carryOver ? signedText(carryOver.days) : "–"}
        </span>
      </div>
      {lapsed > 0 && (
        <div className={cn(row, "border-t")}>
          <span>Lapsed on {shortDayText(seen.expiry!)}</span>
          <span className="tabular-nums">{signedText(-lapsed)}</span>
        </div>
      )}
      {cell.adjustments
        .filter(({ year }) => year === "this")
        .map((made) => (
          <div key={made.id} className={cn(row, "border-t")}>
            <span className="flex flex-col gap-1">
              <span className="flex items-center gap-2">
                <Kind kind="adjustment" />
                <span className="text-xs text-muted-foreground">
                  {made.by}, {shortDayText(made.on)}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                “{made.reason}”
              </span>
            </span>
            <span className="tabular-nums">{signedText(made.days)}</span>
          </div>
        ))}
      <div className={cn(row, "border-t font-medium")}>
        <span>Entitlement</span>
        <span className="tabular-nums">{daysText(seen.entitlement)}</span>
      </div>
    </div>
  );
}
