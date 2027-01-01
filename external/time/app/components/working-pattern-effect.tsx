import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";

import { leaveYearDatesText } from "../lib/leave-year-names";
import type { PatternEffect } from "../lib/pattern-effect";
import { stateNames } from "../lib/time-off";
import { heldInMinutes, type Unit } from "../lib/unit-facts";
import { signedCountedText } from "../lib/units";
import type { PatternFormResult } from "../lib/working-pattern-saving";
import { PlainCell, PlainHead, PlainRow } from "./plain-table";
import { FormError, WarningNote } from "./policy-dialogs/dialog-parts";

const cell = "px-2 py-1";

/** Whether a Balance goes below nothing: one not known yet (ADR 0125) can't. */
const goesBelow = ({
  unsure,
  after,
}: Pick<PatternEffect["balances"][number], "unsure" | "after">) =>
  after.left < 0 && unsure !== "notKnown";

/**
 * A figure before and after in `unit`, below nothing with a minus: the
 * after alone, faint, if it doesn't move. Hours are minutes, "74h 19m".
 */
function Moved({
  before,
  after,
  unit,
}: {
  before: number;
  after: number;
  unit: Unit;
}) {
  const amountText = (amount: number) => signedCountedText(amount, unit);
  if (before === after) {
    return <span className="text-muted-foreground">{amountText(after)}</span>;
  }
  return (
    <>
      <s className="text-muted-foreground">{amountText(before)}</s> →{" "}
      <strong>{amountText(after)}</strong>
    </>
  );
}

/**
 * What a change does, as the preview answered it, while it's worked out,
 * or why it would be refused.
 */
export function WorkingPatternEffect({
  preview,
  failed,
}: {
  preview: PatternFormResult | undefined;
  /** Why it couldn’t be worked out at all. */
  failed: string | undefined;
}) {
  if (failed) return <FormError>{failed}</FormError>;
  if (!preview) {
    return (
      <p className="text-sm text-muted-foreground">Working out what it does…</p>
    );
  }
  if (!preview.ok) return <FormError>{preview.error}</FormError>;
  return preview.effect ? (
    <PatternEffectTables effect={preview.effect} />
  ) : null;
}

/**
 * What a change does to what's already counted: the date it Recounts
 * from, each Balance that moves (warning where one goes below nothing),
 * each Time off Recounted, and the Timesheet days that become or stop
 * being Missing.
 */
function PatternEffectTables({ effect }: { effect: PatternEffect }) {
  const { balances, timeOff, newlyMissing, noLongerMissing } = effect;
  if (
    balances.length === 0 &&
    timeOff.length === 0 &&
    newlyMissing.length === 0 &&
    noLongerMissing.length === 0
  ) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing already counted changes: no Time off, Balance or Timesheet day
        is affected.
      </p>
    );
  }
  const days = (dates: string[]) =>
    dates.map((date) => formatDate(date)).join(", ");
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm">
        Recounts their Time off from <strong>{formatDate(effect.from)}</strong>
        {effect.daysGone && ", days gone included"}.
      </p>
      {balances.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Balances</h4>
          <Table aria-label="Balances" className="tabular-nums">
            <TableHeader>
              <PlainRow>
                {["Leave year", "Entitlement", "Taken and booked", "Left"].map(
                  (name, index) => (
                    <PlainHead
                      key={name}
                      scope="col"
                      className={cn(cell, "text-xs", index > 0 && "text-right")}
                    >
                      {name}
                    </PlainHead>
                  ),
                )}
              </PlainRow>
            </TableHeader>
            <TableBody>
              {balances.map(
                ({ typeId, typeName, unit, bounds, unsure, before, after }) => (
                  <PlainRow key={`${typeId} ${bounds.start}`}>
                    <PlainHead scope="row" className={cn(cell, "font-normal")}>
                      {typeName}
                      <span className="block text-xs text-muted-foreground">
                        {leaveYearDatesText(bounds)}
                        {unsure &&
                          (unsure === "expected"
                            ? ", expected"
                            : ", what carries into it not known yet")}
                      </span>
                    </PlainHead>
                    <PlainCell className={cn(cell, "text-right")}>
                      <Moved
                        before={before.entitlement}
                        after={after.entitlement}
                        unit={unit}
                      />
                      {(before.forNextYear ?? after.forNextYear) !==
                        undefined && (
                        <span className="block text-xs">
                          <Moved
                            before={before.forNextYear ?? 0}
                            after={after.forNextYear ?? 0}
                            unit={unit}
                          />{" "}
                          for the next Leave year
                        </span>
                      )}
                    </PlainCell>
                    <PlainCell className={cn(cell, "text-right")}>
                      <Moved
                        before={before.takenAndBooked}
                        after={after.takenAndBooked}
                        unit={unit}
                      />
                    </PlainCell>
                    <PlainCell
                      className={cn(
                        cell,
                        "text-right",
                        goesBelow({ unsure, after }) && "text-warning-text",
                      )}
                    >
                      <Moved
                        before={before.left}
                        after={after.left}
                        unit={unit}
                      />
                    </PlainCell>
                  </PlainRow>
                ),
              )}
            </TableBody>
          </Table>
          {balances.some(goesBelow) && (
            <WarningNote>
              A Balance goes below nothing. Their Time off stays as it is:
              nothing is re-requested or refused.
            </WarningNote>
          )}
        </section>
      )}
      {timeOff.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Time off recounted</h4>
          <ul aria-label="Time off recounted" className="flex flex-col text-sm">
            {timeOff.map(
              ({
                id,
                typeName,
                firstDay,
                lastDay,
                state,
                unit,
                before,
                after,
              }) => (
                <li
                  key={id}
                  className="flex justify-between gap-4 border-t py-1 tabular-nums"
                >
                  <span>
                    {typeName}, {formatDate(firstDay)}
                    {lastDay
                      ? ` to ${formatDate(lastDay)}`
                      : ", still open"}{" "}
                    <span className="text-muted-foreground">
                      ({stateNames[state]})
                    </span>
                  </span>
                  <span className="whitespace-nowrap">
                    <Moved
                      before={
                        heldInMinutes(unit) ? before.minutes : before.days
                      }
                      after={heldInMinutes(unit) ? after.minutes : after.days}
                      unit={unit}
                    />
                  </span>
                </li>
              ),
            )}
          </ul>
        </section>
      )}
      {(newlyMissing.length > 0 || noLongerMissing.length > 0) && (
        <section className="flex flex-col gap-1.5">
          <h4 className="text-sm font-medium">Timesheet</h4>
          {newlyMissing.length > 0 && (
            <p className="text-sm">
              {newlyMissing.length}{" "}
              {newlyMissing.length === 1 ? "day becomes" : "days become"}{" "}
              Missing:{" "}
              <span className="text-muted-foreground">
                {days(newlyMissing)}
              </span>
            </p>
          )}
          {noLongerMissing.length > 0 && (
            <p className="text-sm">
              {noLongerMissing.length} Missing{" "}
              {noLongerMissing.length === 1 ? "day goes" : "days go"}:{" "}
              <span className="text-muted-foreground">
                {days(noLongerMissing)}
              </span>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
