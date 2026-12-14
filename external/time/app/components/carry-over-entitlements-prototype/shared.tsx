/** PROTOTYPE (#707), throwaway: what the three variants share. */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";
import { FormDialog } from "../policy-dialogs";
import {
  type Fix,
  fixesOf,
  type Made,
  type Seen,
  today,
  yearText,
} from "./model";

/** What the dialog is opened on: a Worker's Type, perhaps with a Fix filled in. */
export interface Target {
  seen: Seen;
  year?: Made["year"];
  fix?: Fix;
}

/** What every variant is handed. */
export interface VariantProps {
  seen: Seen[];
  adjust: (target: Target) => void;
}

/** Who a record is by: the System's Carry-over, or an Administrator's Adjustment. */
export function Kind({ kind }: { kind: "carry-over" | "adjustment" }) {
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

/** A Worker's name over their Account and Country, as the real table has it. */
export function WorkerName({ seen }: { seen: Seen }) {
  const { worker } = seen;
  return (
    <>
      <span className="block font-medium">{worker.name}</span>
      <span className="block text-xs whitespace-nowrap text-muted-foreground">
        {worker.account} · {worker.country}
      </span>
    </>
  );
}

/**
 * The fake Adjustment dialog: the real one's fields, plus the Fixes a
 * Carry-over suggests and a line saying what an Adjustment does and
 * doesn't touch. `children` go above the form.
 */
export function AdjustDialog({
  target,
  onClose,
  onAdd,
  children,
}: {
  target: Target | undefined;
  onClose: () => void;
  onAdd: (seen: Seen, made: Omit<Made, "id">) => void;
  children?: React.ReactNode;
}) {
  return (
    <FormDialog
      open={target !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        target
          ? `Adjust ${target.seen.worker.name}’s ${target.seen.cell.type.name}`
          : "Adjust"
      }
      description="An Adjustment is never changed or removed: counter it with another."
    >
      {target && (
        <AdjustForm target={target} onClose={onClose} onAdd={onAdd}>
          {children}
        </AdjustForm>
      )}
    </FormDialog>
  );
}

function AdjustForm({
  target,
  onClose,
  onAdd,
  children,
}: {
  target: Target;
  onClose: () => void;
  onAdd: (seen: Seen, made: Omit<Made, "id">) => void;
  children?: React.ReactNode;
}) {
  const { seen } = target;
  const [days, setDays] = useState(target.fix ? String(target.fix.days) : "");
  const [reason, setReason] = useState(target.fix?.reason ?? "");
  const [year, setYear] = useState<Made["year"]>(target.year ?? "this");
  const typed = Number(days);
  const valid =
    days.trim() !== "" &&
    Number.isFinite(typed) &&
    typed !== 0 &&
    Number.isInteger(typed * 2) &&
    reason.trim() !== "";
  const now = year === "next" ? seen.nextEntitlement : seen.entitlement;
  const fixes = fixesOf(seen);
  const { carryOver, forecast } = seen;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        onAdd(seen, {
          days: typed,
          reason: reason.trim(),
          by: "You",
          on: today,
          year,
        });
        onClose();
      }}
    >
      {children}
      {fixes.length > 0 && year === "this" && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Put the Carry-over right</span>
          <div className="flex flex-wrap gap-2">
            {fixes.map((fix) => (
              <Button
                key={fix.label}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setDays(String(fix.days));
                  setReason(fix.reason);
                }}
              >
                {fix.label}
              </Button>
            ))}
          </div>
        </div>
      )}
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Days</span>
        <input
          type="number"
          step={0.5}
          value={days}
          onChange={(event) => setDays(event.target.value)}
          className="w-32 rounded-md border bg-background px-3 py-1.5"
        />
        <span className="text-xs text-muted-foreground">
          In halves: 2 to add, or -1.5 to take away
        </span>
      </label>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Leave year</legend>
        {(["this", "next"] as const).map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              checked={year === option}
              onChange={() => setYear(option)}
            />
            {option === "this"
              ? `This Leave year, ${yearText(seen.worker.current)}`
              : `Next Leave year, ${yearText(seen.worker.next)}`}
          </label>
        ))}
        {carryOver && (
          <span className="text-xs text-muted-foreground">
            The Leave year to {shortDayText(carryOver.closed.end)} has ended and
            takes no Adjustments.
          </span>
        )}
      </fieldset>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium">Reason</span>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={2}
          className="rounded-md border bg-background px-3 py-1.5"
        />
        <span className="text-xs text-muted-foreground">
          {seen.worker.name} reads it
        </span>
      </label>
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <p>
          {seen.cell.type.name} Entitlement: {daysText(now)}
          {days.trim() !== "" && Number.isFinite(typed) && typed !== 0 && (
            <>
              {" "}
              →{" "}
              <strong className="text-foreground">
                {daysText(now + typed)}
              </strong>
            </>
          )}
        </p>
        {year === "this" ? (
          carryOver && (
            <p className="text-xs">
              It adds to this year’s own days and never expires. The Carry-over
              itself stays as the System fixed it.
            </p>
          )
        ) : (
          <p className="text-xs">
            Next Leave year’s Carry-over is fixed when this one ends, on{" "}
            {shortDayText(seen.worker.current.end)}
            {forecast
              ? `: as the Policy stands, ${
                  forecast.carries
                    ? `${daysText(forecast.carries)} will carry over`
                    : "nothing will carry over"
                }${forecast.lapses ? ` and ${daysText(forecast.lapses)} will lapse` : ""}.`
              : "."}{" "}
            An Adjustment made now is on top of it.
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid}>
          Adjust
        </Button>
      </div>
    </form>
  );
}
