/**
 * PROTOTYPE (#707) variant C, "Year end": the Entitlements table is left
 * exactly as it is but for its sum, and Carry-overs get a view of their
 * own beside it: one row per Worker and Type, what was left, carried,
 * lapsed and by which rule, filtered to the ones an Administrator might
 * act on, each with the Adjustments since made against it and a button
 * that opens the Adjustment dialog filled in.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { signedText } from "../../lib/balances";
import { shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";
import { dayShort, fixesOf, ruleText, type Seen, sumOf, types } from "./model";
import { type VariantProps, WorkerName } from "./shared";

const filters: { key: string; name: string; test: (seen: Seen) => boolean }[] =
  [
    { key: "all", name: "All", test: () => true },
    {
      key: "capped",
      name: "Didn’t all carry",
      test: (seen) => seen.cappedOff > 0,
    },
    {
      key: "unused",
      name: "Unused, expiring",
      test: (seen) => seen.atRisk > 0,
    },
    { key: "lapsed", name: "Lapsed", test: (seen) => seen.lapsed > 0 },
    {
      key: "deficit",
      name: "Over",
      test: (seen) => (seen.carryOver?.left ?? 0) < 0,
    },
    {
      key: "again",
      name: "Fixed again",
      test: (seen) => seen.carryOver?.fixedAgain !== undefined,
    },
    {
      key: "adjusted",
      name: "Adjusted since",
      test: (seen) => seen.cell.adjustments.length > 0,
    },
  ];

export function VariantC({ seen, adjust }: VariantProps) {
  const [view, setView] = useState<"entitlements" | "year-end">("year-end");
  const workers = [...new Set(seen.map((entry) => entry.worker))];
  const th = "py-2 pr-4 font-medium whitespace-nowrap";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1 self-start rounded-md border p-0.5 text-sm">
        {(
          [
            ["entitlements", "This Leave year"],
            ["year-end", "Carry-overs"],
          ] as const
        ).map(([key, name]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            className={cn(
              "rounded px-3 py-1",
              view === key ? "bg-muted font-medium" : "text-muted-foreground",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      {view === "entitlements" ? (
        <table aria-label="Entitlements" className="self-start text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className={cn(th, "min-w-64")}>Worker</th>
              {types.map((type) => (
                <th key={type.id} className={th}>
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
                  {types.map((type) => {
                    const entry = own.find(
                      ({ cell }) => cell.type.id === type.id,
                    );
                    return (
                      <td key={type.id} className="p-0.5 pr-4 align-top">
                        {entry ? (
                          <button
                            type="button"
                            className="block w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                            onClick={() => adjust({ seen: entry })}
                          >
                            <span className="block font-medium tabular-nums">
                              {entry.entitlement}
                            </span>
                            <span className="block text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                              {sumOf(entry)}
                            </span>
                          </button>
                        ) : (
                          <span className="px-2 text-muted-foreground">–</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <CarryOversView seen={seen} adjust={adjust} />
      )}
    </div>
  );
}

/** The Carry-overs table, its filters and the years about to end. */
export function CarryOversView({
  seen,
  adjust,
  grouped = false,
}: VariantProps & {
  /** One Worker cell spanning their Types' rows, a rule between Workers. */
  grouped?: boolean;
}) {
  const [filter, setFilter] = useState("all");
  const fixed = seen.filter((entry) => entry.carryOver);
  const coming = seen.filter((entry) => entry.forecast);
  const shown = fixed.filter(filters.find(({ key }) => key === filter)!.test);
  const th = "py-2 pr-4 font-medium whitespace-nowrap";
  const td = "py-2 pr-4 align-top tabular-nums";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {filters.map(({ key, name, test }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              "rounded-full border px-3 py-0.5",
              filter === key
                ? "border-foreground bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {name}{" "}
            <span className="tabular-nums">{fixed.filter(test).length}</span>
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table aria-label="Carry-overs" className="text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className={cn(th, "min-w-56")}>Worker</th>
              <th className={th}>Type</th>
              <th className={th}>Year ended</th>
              <th className={th}>Left</th>
              <th className={th}>Carried</th>
              <th className={th}>Didn’t carry</th>
              <th className={th}>Use by</th>
              <th className={th}>Fixed by</th>
              <th className={th}>Adjusted since</th>
              <th />
            </tr>
          </thead>
          <tbody className={cn(!grouped && "divide-y")}>
            {shown.map((entry, index) => {
              const carryOver = entry.carryOver!;
              const first = shown[index - 1]?.worker !== entry.worker;
              const rows = shown.filter(
                ({ worker }) => worker === entry.worker,
              ).length;
              const fixes = fixesOf(entry);
              return (
                <tr
                  key={entry.worker.id + entry.cell.type.id}
                  className={cn(
                    grouped &&
                      (first
                        ? "border-t"
                        : "border-t border-dashed border-border/60"),
                  )}
                >
                  {(!grouped || first) && (
                    <th
                      scope="row"
                      rowSpan={grouped ? rows : undefined}
                      className="py-2 pr-4 text-left align-top font-normal"
                    >
                      <WorkerName seen={entry} />
                    </th>
                  )}
                  <td className={td}>{entry.cell.type.name}</td>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {shortDayText(carryOver.closed.end)}
                    {carryOver.fixedAgain && (
                      <span className="block text-xs text-muted-foreground">
                        fixed again {dayShort(carryOver.fixedAgain.on)}, from{" "}
                        {carryOver.fixedAgain.was}
                      </span>
                    )}
                  </td>
                  <td className={td}>
                    {carryOver.left < 0
                      ? `${-carryOver.left} over`
                      : carryOver.left}
                  </td>
                  <td className={cn(td, "font-medium")}>
                    {carryOver.days ? signedText(carryOver.days) : "0"}
                  </td>
                  <td className={td}>
                    {entry.cappedOff
                      ? `${entry.cappedOff} lapsed`
                      : entry.writtenOff
                        ? `${entry.writtenOff} written off`
                        : "–"}
                  </td>
                  <td className={cn(td, "whitespace-nowrap")}>
                    {entry.expiry ? (
                      <>
                        {dayShort(entry.expiry)}
                        <span
                          className={cn(
                            "block text-xs",
                            entry.atRisk || entry.lapsed
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-muted-foreground",
                          )}
                        >
                          {entry.lapsed
                            ? `${entry.lapsed} lapsed`
                            : entry.atRisk
                              ? `${entry.atRisk} unused`
                              : entry.expired
                                ? "all used"
                                : "all in use"}
                        </span>
                      </>
                    ) : carryOver.days > 0 ? (
                      "never expire"
                    ) : (
                      "–"
                    )}
                  </td>
                  <td className="max-w-56 py-2 pr-4 align-top text-xs text-muted-foreground">
                    {ruleText(carryOver.rule)}
                    {entry.policyMoved && (
                      <span className="block text-amber-700 dark:text-amber-400">
                        The Policy has changed since
                      </span>
                    )}
                  </td>
                  <td className="max-w-64 py-2 pr-4 align-top">
                    {entry.cell.adjustments.length === 0
                      ? "–"
                      : entry.cell.adjustments.map((made) => (
                          <span key={made.id} className="block">
                            <span className="font-medium tabular-nums">
                              {signedText(made.days)}
                            </span>{" "}
                            <span className="text-xs text-muted-foreground">
                              “{made.reason}”, {made.by}
                            </span>
                          </span>
                        ))}
                  </td>
                  <td className="py-2 align-top">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        adjust({ seen: entry, year: "this", fix: fixes[0] })
                      }
                    >
                      Adjust
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        The System fixed each of these when the Leave year ended. To give a
        Worker more or less than carried over, adjust the Leave year they’re in.
      </p>
      {coming.length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">
            Ending in the next three months
          </h3>
          <ul className="max-w-3xl divide-y text-sm">
            {coming.map((entry) => (
              <li key={entry.worker.id + entry.cell.type.id} className="py-2">
                {entry.worker.name}, {entry.cell.type.name}, on{" "}
                {shortDayText(entry.forecast!.on)}:{" "}
                {daysText(entry.forecast!.left)} left, {entry.forecast!.carries}{" "}
                would carry over
                {entry.forecast!.lapses
                  ? ` and ${entry.forecast!.lapses} lapse`
                  : ""}
                <span className="block text-xs text-muted-foreground">
                  As the Policy stands: {ruleText(entry.cell.policy)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
