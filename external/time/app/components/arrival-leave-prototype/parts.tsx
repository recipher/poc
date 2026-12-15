/**
 * PROTOTYPE, throwaway (#803): the pieces the variants share: the fields that
 * describe an Arrival, its actual date, and what a request says.
 */
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Input } from "@poc/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { addDays, shortDayText } from "../../lib/days";
import { typeColour } from "../../lib/type-colours";
import { Choice, Field } from "../time-off-form";
import {
  amountText,
  type Arrival,
  arrivalText,
  type ArrivalType,
  type Judged,
  type Leave,
  leftOf,
  outsideWindow,
  shown,
  spanDays,
  typeOf,
  windowOf,
  worker,
} from "./model";
import { newId, type NewArrival, useStore } from "./store";

export const amber = "font-medium text-amber-700 dark:text-amber-400";
export const muted = "text-muted-foreground";

export function Dot({ type }: { type: ArrivalType }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-full",
        typeColour(type.colour).solid,
      )}
    />
  );
}

export const emptyArrival: NewArrival = {
  kind: "birth",
  children: 1,
  expected: "",
};

/** The kind, how many children and the expected date of a new Arrival. */
export function ArrivalFields({
  value,
  onChange,
}: {
  value: NewArrival;
  onChange: (value: NewArrival) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Choice
        name="kind"
        legend="What is it?"
        value={value.kind}
        onChange={(kind) =>
          onChange({ ...value, kind: kind as Arrival["kind"] })
        }
        options={[
          ["birth", "Birth"],
          ["placement", "Placement (adoption or fostering to adopt)"],
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field
          id="expected"
          label={value.kind === "birth" ? "Due date" : "Expected date"}
        >
          <DatePicker
            id="expected"
            name="expected"
            value={value.expected}
            onValueChange={(expected) => onChange({ ...value, expected })}
            required
          />
        </Field>
        <Field id="children" label="How many children">
          <Input
            id="children"
            type="number"
            min={1}
            value={value.children}
            onChange={(e) =>
              onChange({
                ...value,
                children: Math.max(1, Number(e.target.value) || 1),
              })
            }
          />
        </Field>
      </div>
    </div>
  );
}

/** Who will see it, said before a new Arrival is sent. */
export function WhoSees({ approver }: { approver: boolean }) {
  return (
    <p className="rounded-md bg-muted/60 p-2 text-xs">
      {approver
        ? `${worker} and all their Approvers will see this arrival: its kind, dates and how many children. Nobody else will.`
        : "All your Approvers will see this arrival: its kind, dates and how many children. That’s your Account’s owner and Workforce managers, and our Administrators. Nobody else will."}
    </p>
  );
}

/** "Which arrival?": the Worker's, one no longer shown too, or a new one. */
export function WhichArrival({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { arrivals, leave } = useStore();
  const options: [string, string, string?][] = [
    ...arrivals.map((a): [string, string, string?] => [
      a.id,
      arrivalText(a),
      shown(a, leave)
        ? undefined
        : "All its leave was declined or cancelled. Choosing it shows it again.",
    ]),
    [newId, "A new one"],
  ];
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Which arrival?</legend>
      {options.map(([id, label, note]) => (
        <label
          key={id}
          className={cn(
            "flex cursor-pointer gap-2 rounded-md border px-3 py-2 text-sm",
            value === id && "border-primary bg-muted/50",
          )}
        >
          <input
            type="radio"
            name="arrival"
            checked={value === id}
            onChange={() => onChange(id)}
          />
          <span>
            {label}
            {note && <span className={cn("block text-xs", muted)}>{note}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** A first day and a number of weeks filling in the last day, or just days. */
export function SpanFields({
  type,
  firstDay,
  lastDay,
  onChange,
}: {
  type: ArrivalType;
  firstDay: string;
  lastDay: string;
  onChange: (firstDay: string, lastDay: string) => void;
}) {
  const days = firstDay && lastDay ? spanDays(firstDay, lastDay) : 0;
  const whole = days > 0 && days % 7 === 0;
  const [weeks, setWeeks] = useState("");
  const shownWeeks = whole ? String(days / 7) : days > 0 ? "" : weeks;
  const endOf = (first: string, n: string) =>
    Number(n) > 0 ? addDays(first, 7 * Number(n) - 1) : "";
  return (
    <div
      className={cn(
        "grid gap-3",
        type.unit === "weeks" ? "grid-cols-[1fr_5rem_1fr]" : "grid-cols-2",
      )}
    >
      <Field id="first" label="First day">
        <DatePicker
          id="first"
          name="first"
          value={firstDay}
          onValueChange={(first) =>
            onChange(
              first,
              type.unit === "weeks"
                ? days > 0
                  ? addDays(first, days - 1)
                  : endOf(first, weeks)
                : lastDay < first
                  ? first
                  : lastDay,
            )
          }
          required
        />
      </Field>
      {type.unit === "weeks" && (
        <Field id="weeks" label="Weeks">
          <Input
            id="weeks"
            type="number"
            min={1}
            placeholder={days > 0 ? "–" : ""}
            value={shownWeeks}
            onChange={(e) => {
              setWeeks(e.target.value);
              if (firstDay) onChange(firstDay, endOf(firstDay, e.target.value));
            }}
          />
        </Field>
      )}
      <Field id="last" label="Last day">
        <DatePicker
          id="last"
          name="last"
          value={lastDay}
          min={firstDay || undefined}
          onValueChange={(last) => onChange(firstDay, last)}
          required
        />
      </Field>
    </div>
  );
}

/** What a request counts and leaves, and what refuses or warns of it. */
export function JudgedLines({
  judged,
  approver,
}: {
  judged: Judged;
  approver: boolean;
}) {
  const { t, count, after, before, refusals, warnings } = judged;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p>
        Counts <strong>{amountText(t, count)}</strong>
        {t.unit === "weeks" && (
          <span className={muted}>, weekends and holidays included</span>
        )}
      </p>
      {refusals.length === 0 && after !== null && after >= 0 && (
        <p className={muted}>
          Leaves {amountText(t, after)} of {amountText(t, before.allowance!)},
          to take by {shortDayText(before.window.closes)}.
        </p>
      )}
      {refusals.map((r) => (
        <p key={r} role="alert" className="font-medium text-destructive">
          {r}
        </p>
      ))}
      {refusals.length === 0 &&
        warnings.map((w) => (
          <p key={w} className={amber}>
            {w}
          </p>
        ))}
      {refusals.length === 0 && warnings.length > 0 && !approver && (
        <p className={muted}>You can still ask: an Approver decides.</p>
      )}
    </div>
  );
}

/**
 * Puts in the date it happened. Before saving it says what that does to the
 * Window and to Leave already booked. The Worker may do it once.
 */
export function ActualDate({
  arrival,
  approver,
  prominent = false,
}: {
  arrival: Arrival;
  approver: boolean;
  prominent?: boolean;
}) {
  const { today, leave, change } = useStore();
  const [date, setDate] = useState("");
  const [open, setOpen] = useState(false);
  if (arrival.actual && !approver) return null;
  const would = date ? { ...arrival, actual: date } : undefined;
  const notes = would ? outsideWindow(would, leave) : [];
  const born = arrival.kind === "birth" ? "born" : "placed";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant={prominent ? "default" : "outline"}>
          {arrival.actual
            ? "Change the date"
            : arrival.kind === "birth"
              ? "Add date of birth"
              : "Add placement date"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-3">
        <Field
          id="actual"
          label={
            arrival.children > 1 ? `When were they ${born}?` : `Date ${born}`
          }
        >
          <DatePicker
            id="actual"
            name="actual"
            value={date}
            max={today}
            onValueChange={setDate}
            required
          />
        </Field>
        {would && (
          <div className="flex flex-col gap-1 text-sm">
            {[
              ...new Set(
                leave
                  .filter((l) => l.arrivalId === arrival.id)
                  .map((l) => l.typeId),
              ),
            ].map((id) => (
              <WindowLine key={id} arrival={would} typeId={id} />
            ))}
            {notes.map((n) => (
              <p key={n} className={amber}>
                {n}
              </p>
            ))}
          </div>
        )}
        {!approver && (
          <p className={cn("text-xs", muted)}>
            Once saved, only an Approver can change it.
          </p>
        )}
        <Button
          size="sm"
          disabled={!date}
          onClick={() => {
            change(arrival.id, { actual: date });
            setOpen(false);
          }}
        >
          Save
        </Button>
      </PopoverContent>
    </Popover>
  );
}
function WindowLine({ arrival, typeId }: { arrival: Arrival; typeId: string }) {
  const t = typeOf(typeId);
  const { opens, closes } = windowOf(arrival, t);
  return (
    <p className={muted}>
      {t.name} may then be taken from {shortDayText(opens)} to{" "}
      {shortDayText(closes)}.
    </p>
  );
}

/** One bar for what's left, as a Balance's. */
export function LeftBar({
  arrival,
  type,
}: {
  arrival: Arrival;
  type: ArrivalType;
}) {
  const { leave, today } = useStore();
  const { allowance, taken, booked, awaiting } = leftOf(
    arrival,
    type,
    leave,
    today,
  );
  const whole = Math.max(allowance ?? 0, taken + booked + awaiting) || 1;
  const width = (n: number) => `${(n / whole) * 100}%`;
  const { solid } = typeColour(type.colour);
  return (
    <span
      aria-hidden
      className="flex h-2 overflow-hidden rounded-full bg-muted"
    >
      <span className={solid} style={{ width: width(taken) }} />
      <span
        className={cn(solid, "opacity-60")}
        style={{ width: width(booked) }}
      />
      <span
        className="bg-[repeating-linear-gradient(135deg,var(--color-amber-500)_0_3px,transparent_3px_6px)]"
        style={{ width: width(awaiting) }}
      />
    </span>
  );
}

/** What's left in words: "26 weeks left of 52 weeks", or over. */
export function LeftText({
  arrival,
  type,
  leave: given,
}: {
  arrival: Arrival;
  type: ArrivalType;
  leave?: readonly Leave[];
}) {
  const { leave, today } = useStore();
  const { left, allowance } = leftOf(arrival, type, given ?? leave, today);
  if (left === null) return <span>No limit</span>;
  return (
    <span>
      <strong className={cn("font-semibold", left < 0 && "text-destructive")}>
        {amountText(type, left)} {left < 0 ? "over" : "left"}
      </strong>
      {left >= 0 && (
        <span className={muted}> of {amountText(type, allowance!)}</span>
      )}
    </span>
  );
}

/** Approve and Decline, for one request or several at once. */
export function DecideButtons({
  ids,
  all = false,
}: {
  ids: readonly string[];
  all?: boolean;
}) {
  const { decide } = useStore();
  return (
    <div className="flex gap-2">
      <Button size="sm" onClick={() => decide(ids, "approved")}>
        {all ? "Approve all" : "Approve"}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => decide(ids, "declined")}
      >
        {all ? "Decline all" : "Decline"}
      </Button>
    </div>
  );
}
