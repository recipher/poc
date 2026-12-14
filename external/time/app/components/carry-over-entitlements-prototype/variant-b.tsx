/**
 * PROTOTYPE (#707) variant B, "The Worker's ledger": the table stays
 * bare (the Entitlement, and a dot where a Carry-over wants a look).
 * Choosing a Worker opens their ledger beside it: per Type, the year
 * that ended, this Leave year and the next, each a column of dated
 * entries, the System's and an Administrator's told apart by their
 * badge, with Adjust at the foot of the two years that take one. It
 * replaces the list of Adjustments made.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { signedText } from "../../lib/balances";
import { shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";
import {
  carryOverSentences,
  fixesOf,
  type Made,
  ruleText,
  type Seen,
  statusOf,
  types,
  yearText,
} from "./model";
import { Kind, type VariantProps, WorkerName } from "./shared";

export function VariantB({ seen, adjust }: VariantProps) {
  const workers = [...new Set(seen.map((entry) => entry.worker))];
  const [chosen, setChosen] = useState(workers[0]!.id);
  const own = seen.filter((entry) => entry.worker.id === chosen);
  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      <table aria-label="Entitlements" className="shrink-0 text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="min-w-56 py-2 pr-4 font-medium">Worker</th>
            {types.map((type) => (
              <th key={type.id} className="py-2 pr-4 font-medium">
                {type.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {workers.map((worker) => {
            const row = seen.filter((entry) => entry.worker === worker);
            return (
              <tr
                key={worker.id}
                onClick={() => setChosen(worker.id)}
                className={cn(
                  "cursor-pointer hover:bg-muted/50",
                  worker.id === chosen && "bg-muted",
                )}
              >
                <th
                  scope="row"
                  className="py-2 pr-4 pl-2 text-left font-normal"
                >
                  <WorkerName seen={row[0]!} />
                </th>
                {types.map((type) => {
                  const entry = row.find(
                    ({ cell }) => cell.type.id === type.id,
                  );
                  const status = entry && statusOf(entry);
                  return (
                    <td key={type.id} className="py-2 pr-4 tabular-nums">
                      {entry ? (
                        <span className="flex items-center gap-1.5">
                          {entry.entitlement}
                          {status && (
                            <span
                              title={status.text}
                              className={cn(
                                "size-1.5 rounded-full",
                                status.amber ? "bg-amber-500" : "bg-sky-400",
                              )}
                            />
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <section className="flex min-w-0 flex-1 flex-col gap-4 rounded-lg border p-4">
        <h3 className="font-medium">{own[0]!.worker.name}’s Entitlements</h3>
        {own.map((entry) => (
          <TypeLedger key={entry.cell.type.id} seen={entry} adjust={adjust} />
        ))}
      </section>
    </div>
  );
}

function Entry({
  days,
  children,
}: {
  days?: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="flex min-w-0 flex-col gap-0.5">{children}</span>
      {days && (
        <span className="shrink-0 font-medium tabular-nums">{days}</span>
      )}
    </li>
  );
}

const faint = "text-xs text-muted-foreground";

function Adjustments({ made }: { made: Made[] }) {
  return made.map((adjustment) => (
    <Entry key={adjustment.id} days={signedText(adjustment.days)}>
      <span className="flex flex-wrap items-center gap-2">
        <Kind kind="adjustment" />
        <span className={faint}>
          {adjustment.by}, {shortDayText(adjustment.on)}
        </span>
      </span>
      <span className={faint}>“{adjustment.reason}”</span>
    </Entry>
  ));
}

export function TypeLedger({
  seen,
  adjust,
}: { seen: Seen } & Pick<VariantProps, "adjust">) {
  const { worker, cell, carryOver, forecast, lapsed, expiry, policyMoved } =
    seen;
  const column = "flex min-w-0 flex-1 flex-col rounded-md border p-3 text-sm";
  const heading = "text-xs font-medium text-muted-foreground uppercase";
  const fixes = fixesOf(seen);
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-sm font-medium">{cell.type.name}</h4>
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className={cn(column, "bg-muted/40")}>
          <span className={heading}>Year ended</span>
          {carryOver ? (
            <>
              <span className={faint}>{yearText(carryOver.closed)}</span>
              <ul className="mt-2 divide-y">
                <Entry days={String(carryOver.allowance)}>
                  Allowance, as it stood
                </Entry>
                <Entry days={String(carryOver.left)}>Left when it ended</Entry>
                <Entry days={signedText(carryOver.days)}>
                  <span className="flex items-center gap-2">
                    <Kind kind="carry-over" />
                  </span>
                  <span className={faint}>{ruleText(carryOver.rule)}</span>
                  <span className={faint}>
                    Fixed {shortDayText(carryOver.made)}
                    {carryOver.fixedAgain &&
                      `; again ${shortDayText(carryOver.fixedAgain.on)}, from ${carryOver.fixedAgain.was}: ${carryOver.fixedAgain.why}`}
                  </span>
                </Entry>
                {(seen.cappedOff > 0 || seen.writtenOff > 0) && (
                  <Entry days={String(seen.cappedOff || seen.writtenOff)}>
                    {seen.cappedOff
                      ? "Lapsed, over the cap"
                      : "Over, written off"}
                  </Entry>
                )}
              </ul>
              <span className={cn(faint, "mt-auto pt-2")}>
                Closed: it takes no Adjustments.
              </span>
            </>
          ) : (
            <span className={cn(faint, "mt-2")}>
              No Carry-over. {cell.none}
            </span>
          )}
        </div>
        <div className={column}>
          <span className={heading}>This Leave year</span>
          <span className={faint}>{yearText(worker.current)}</span>
          <ul className="mt-2 divide-y">
            <Entry days={String(seen.base)}>
              Allowance
              {cell.proRated && (
                <span className={faint}>
                  {cell.allowance} pro-rated: {cell.proRated.why}
                </span>
              )}
            </Entry>
            {carryOver && carryOver.days !== 0 && (
              <Entry days={signedText(carryOver.days)}>
                <Kind kind="carry-over" />
                {carryOverSentences(seen)
                  .slice(1)
                  .map((line) => (
                    <span
                      key={line}
                      className={cn(
                        faint,
                        seen.atRisk > 0 && "text-amber-700 dark:text-amber-400",
                      )}
                    >
                      {line}
                    </span>
                  ))}
              </Entry>
            )}
            {lapsed > 0 && (
              <Entry days={signedText(-lapsed)}>
                Lapsed on {shortDayText(expiry!)}
              </Entry>
            )}
            <Adjustments
              made={cell.adjustments.filter(({ year }) => year === "this")}
            />
            <Entry days={daysText(seen.entitlement)}>
              <span className="font-medium">Entitlement</span>
            </Entry>
          </ul>
          <div className="mt-auto flex flex-wrap gap-2 pt-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => adjust({ seen, year: "this" })}
            >
              Adjust
            </Button>
            {fixes.map((fix) => (
              <Button
                key={fix.label}
                size="sm"
                variant="ghost"
                onClick={() => adjust({ seen, year: "this", fix })}
              >
                {fix.label}
              </Button>
            ))}
          </div>
        </div>
        <div className={column}>
          <span className={heading}>Next Leave year</span>
          <span className={faint}>{yearText(worker.next)}</span>
          <ul className="mt-2 divide-y">
            <Entry days={String(cell.allowance)}>Allowance</Entry>
            <Entry
              days={forecast ? `${signedText(forecast.carries)}?` : undefined}
            >
              <span className="flex items-center gap-2">
                <Kind kind="carry-over" />
                <span className={faint}>not fixed yet</span>
              </span>
              <span className={faint}>
                {forecast
                  ? `As the Policy stands, of ${daysText(forecast.left)} left${
                      forecast.lapses ? `: ${forecast.lapses} would lapse` : ""
                    }.`
                  : `Fixed when this year ends, on ${shortDayText(worker.current.end)}.`}
              </span>
              <span
                className={cn(
                  faint,
                  policyMoved && "text-amber-700 dark:text-amber-400",
                )}
              >
                {policyMoved ? "The Policy now says: " : "By today’s Policy: "}
                {ruleText(cell.policy)}
              </span>
            </Entry>
            <Adjustments
              made={cell.adjustments.filter(({ year }) => year === "next")}
            />
            <Entry days={daysText(seen.nextEntitlement)}>
              <span className="font-medium">Entitlement, so far</span>
            </Entry>
          </ul>
          <div className="mt-auto pt-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => adjust({ seen, year: "next" })}
            >
              Adjust
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
