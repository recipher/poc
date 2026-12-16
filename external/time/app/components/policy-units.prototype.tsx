 
/**
 * PROTOTYPE (#849), throwaway, never merged: the Policy grid with each
 * Type's unit (days or hours, or weeks per Arrival), the amounts it asks
 * for when a unit changes, the per-Type "pro-rate by Working pattern"
 * setting, the Policy's Standard day and its full-time week. Three
 * variants on fake in-memory data, flipped by `?variant=`:
 *
 * - A: In the cell. Standard day and Full-time week are rows like Leave
 *   year; a Type's unit and pro-rating are lines in its cell, set in the
 *   one Type dialog.
 * - B: Rows of their own. A "Working time" group; each Type gets
 *   "Counted in" and "Pro-rated" rows under it, the unit changed in a
 *   two-step dialog that restates its amounts.
 * - C: Panel and chips. Working time is a panel above the grid, edited in
 *   place; each cell carries a unit chip and a pro-rate chip, the own
 *   column's chips toggling and the cell asking for its amounts inline.
 */
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useState, type ReactNode } from "react";

// ---------------------------------------------------------------- model

type Unit = "days" | "hours" | "weeks";
type Counting = "none" | "leaveYear" | "arrival";

type TypeDef = {
  id: string;
  name: string;
  family: string;
  counting: Counting;
};

/** Days in half days, hours in minutes, weeks whole. */
type Entry = {
  unit: Unit;
  allowance?: number;
  cap?: number;
  proRate?: boolean;
};

type FullTimeWeek = { days: number; minutes: number };

type Layer = {
  id: string;
  name: string;
  /** The Country's Working week, in days; none on the Default. */
  workingWeekDays?: number;
  standardDay?: number;
  fullTimeWeek?: FullTimeWeek;
  entries: Record<string, Entry>;
};

const types: TypeDef[] = [
  {
    id: "annual",
    name: "Annual leave",
    family: "Leave",
    counting: "leaveYear",
  },
  {
    id: "volunteering",
    name: "Volunteering",
    family: "Leave",
    counting: "leaveYear",
  },
  { id: "sickness", name: "Sickness", family: "Absence", counting: "none" },
  {
    id: "maternity",
    name: "Maternity leave",
    family: "Family leave",
    counting: "arrival",
  },
  {
    id: "paternity",
    name: "Paternity leave",
    family: "Family leave",
    counting: "arrival",
  },
];

const initialStack: Layer[] = [
  {
    id: "default",
    name: "Default",
    standardDay: 480,
    entries: {
      annual: { unit: "days", allowance: 20, cap: 5, proRate: true },
      volunteering: { unit: "days", allowance: 1, cap: 0, proRate: false },
      sickness: { unit: "days" },
      maternity: { unit: "weeks", allowance: 26 },
      paternity: { unit: "weeks", allowance: 1 },
    },
  },
  {
    id: "gb",
    name: "United Kingdom",
    workingWeekDays: 5,
    entries: {
      annual: { unit: "days", allowance: 25, cap: 5, proRate: true },
      maternity: { unit: "weeks", allowance: 52 },
      paternity: { unit: "days", allowance: 10 },
    },
  },
  {
    id: "acme",
    name: "Acme UK",
    workingWeekDays: 5,
    standardDay: 450,
    fullTimeWeek: { days: 5, minutes: 37 * 60 + 30 },
    entries: {
      volunteering: {
        unit: "hours",
        allowance: 15 * 60,
        cap: 0,
        proRate: false,
      },
    },
  },
];

/** The part-time Worker each pro-rate example is worked for. */
const example = { label: "Mon–Thu, 7h 30m a day", days: 4, minutes: 30 * 60 };

/** Fake Workers on the own Policy with no Working pattern. */
const workersWithoutPattern = 14;

// -------------------------------------------------------------- helpers

const fmtMinutes = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
};

const fmtAmount = (unit: Unit, n: number) => {
  if (unit === "hours") return fmtMinutes(n);
  const word = unit === "days" ? "day" : "week";
  return `${n} ${word}${n === 1 ? "" : "s"}`;
};

const unitWord: Record<Unit, string> = {
  days: "Days",
  hours: "Hours",
  weeks: "Weeks",
};

const unitsFor = (type: TypeDef): Unit[] =>
  type.counting === "arrival" ? ["days", "hours", "weeks"] : ["days", "hours"];

type From<T> = { value: T; from: Layer; setHere: boolean };

function resolveEntry(stack: Layer[], typeId: string) {
  for (let i = stack.length - 1; i >= 0; i--) {
    const entry = stack[i].entries[typeId];
    if (entry)
      return { value: entry, from: stack[i], setHere: i === stack.length - 1 };
  }
  return undefined;
}

function resolveStandardDay(stack: Layer[]): From<number> {
  for (let i = stack.length - 1; i >= 0; i--) {
    const day = stack[i].standardDay;
    if (day !== undefined) {
      return { value: day, from: stack[i], setHere: i === stack.length - 1 };
    }
  }
  return { value: 480, from: stack[0], setHere: false };
}

/** The full-time week: set on a Policy, or its Working week × Standard day. */
function resolveFullTimeWeek(
  stack: Layer[],
):
  | (From<FullTimeWeek> & { derived: false })
  | { derived: true; value: FullTimeWeek | undefined; standardDay: number } {
  for (let i = stack.length - 1; i >= 0; i--) {
    const week = stack[i].fullTimeWeek;
    if (week) {
      return {
        value: week,
        from: stack[i],
        setHere: i === stack.length - 1,
        derived: false,
      };
    }
  }
  const standardDay = resolveStandardDay(stack).value;
  const days = [...stack]
    .reverse()
    .find((l) => l.workingWeekDays)?.workingWeekDays;
  return {
    derived: true,
    standardDay,
    value: days ? { days, minutes: days * standardDay } : undefined,
  };
}

const fullTimeText = (week: FullTimeWeek) =>
  `${week.days} days, ${fmtMinutes(week.minutes)}`;

/** The average working day the full-time week gives. */
const averageDay = (stack: Layer[]) => {
  const week = resolveFullTimeWeek(stack).value ?? { days: 5, minutes: 2400 };
  return Math.round(week.minutes / week.days);
};

/** An amount moved to another unit, rounded up in the Worker's favour. */
function convert(n: number, from: Unit, to: Unit, avgDay: number): number {
  const inMinutes =
    from === "hours" ? n : from === "days" ? n * avgDay : n * 5 * avgDay;
  if (to === "hours") return Math.ceil(inMinutes);
  if (to === "days") return Math.ceil((inMinutes / avgDay) * 2) / 2;
  return Math.ceil(inMinutes / (5 * avgDay));
}

const conversionNote = (n: number, from: Unit, to: Unit, avgDay: number) =>
  from === "days" && to === "hours"
    ? `${fmtAmount("days", n)} × ${fmtMinutes(avgDay)}`
    : from === "hours" && to === "days"
      ? `${fmtMinutes(n)} ÷ ${fmtMinutes(avgDay)}, rounded up to a half day`
      : `at ${fmtMinutes(avgDay)} a day`;

/** What the example part-timer gets of an Allowance. */
function proRated(entry: Entry, stack: Layer[]) {
  const week = resolveFullTimeWeek(stack).value ?? { days: 5, minutes: 2400 };
  const ratio = Math.min(
    1,
    entry.unit === "hours"
      ? example.minutes / week.minutes
      : example.days / week.days,
  );
  const n = (entry.allowance ?? 0) * ratio;
  return entry.unit === "hours" ? Math.ceil(n) : Math.ceil(n * 2) / 2;
}

const allowanceLine = (type: TypeDef, entry: Entry) =>
  type.counting === "none"
    ? `Counted in ${entry.unit}, no Allowance`
    : type.counting === "arrival"
      ? `${fmtAmount(entry.unit, entry.allowance ?? 0)} an Arrival`
      : `${fmtAmount(entry.unit, entry.allowance ?? 0)} a Leave year`;

const capLine = (entry: Entry) =>
  entry.cap
    ? `Carries over up to ${fmtAmount(entry.unit, entry.cap)}`
    : "No carry-over";

const proRateLine = (entry: Entry) =>
  entry.proRate ? "Pro-rated by Working pattern" : "Not pro-rated";

/** Types counted in hours in a stack: what a Standard day change Recounts. */
const hoursTypes = (stack: Layer[]) =>
  types.filter((t) => resolveEntry(stack, t.id)?.value.unit === "hours");

// ------------------------------------------------------- shared pieces

type Setter = (update: (own: Layer) => Layer) => void;

type Props = { stack: Layer[]; update: Setter };

/** Hours and minutes, held to the minute. */
function HoursInput({
  value,
  onChange,
  invalid,
  label,
}: {
  value: number | undefined;
  onChange: (minutes: number | undefined) => void;
  invalid?: boolean;
  label: string;
}) {
  const h = value === undefined ? "" : String(Math.floor(value / 60));
  const m = value === undefined ? "" : String(value % 60);
  const set = (hours: string, minutes: string) =>
    onChange(
      hours === "" && minutes === ""
        ? undefined
        : Number(hours || 0) * 60 + Math.min(59, Number(minutes || 0)),
    );
  return (
    <span className="flex items-center gap-1" aria-label={label} role="group">
      <Input
        aria-label={`${label}, hours`}
        aria-invalid={invalid}
        type="number"
        min={0}
        className="w-20"
        value={h}
        onChange={(e) => set(e.target.value, m)}
      />
      <span className="text-sm text-muted-foreground">h</span>
      <Input
        aria-label={`${label}, minutes`}
        aria-invalid={invalid}
        type="number"
        min={0}
        max={59}
        className="w-16"
        value={m}
        onChange={(e) => set(h, e.target.value)}
      />
      <span className="text-sm text-muted-foreground">m</span>
    </span>
  );
}

function AmountInput({
  unit,
  value,
  onChange,
  invalid,
  label,
}: {
  unit: Unit;
  value: number | undefined;
  onChange: (n: number | undefined) => void;
  invalid?: boolean;
  label: string;
}) {
  if (unit === "hours") {
    return (
      <HoursInput
        value={value}
        onChange={onChange}
        invalid={invalid}
        label={label}
      />
    );
  }
  return (
    <span className="flex items-center gap-1">
      <Input
        aria-label={label}
        aria-invalid={invalid}
        type="number"
        min={0}
        step={unit === "days" ? 0.5 : 1}
        className="w-24"
        value={value ?? ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? undefined : Number(e.target.value))
        }
      />
      <span className="text-sm text-muted-foreground">{unit}</span>
    </span>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {error && (
        <span className="text-xs font-medium text-destructive">{error}</span>
      )}
    </div>
  );
}

function UnitRadios({
  type,
  unit,
  onChange,
}: {
  type: TypeDef;
  unit: Unit;
  onChange: (unit: Unit) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Counted in</legend>
      {unitsFor(type).map((u) => (
        <label key={u} className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            className="size-4 accent-primary"
            checked={unit === u}
            onChange={() => onChange(u)}
          />
          {unitWord[u]}
          <span className="text-xs text-muted-foreground">
            {u === "days"
              ? "every Working day costs 1, a Half day 0.5"
              : u === "hours"
                ? "a Working day costs its length that date"
                : "whole weeks from the Arrival"}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The amounts a Type asks for, in its unit, and, where the unit differs
 * from what the layers above give, the note that they must be restated
 * with a suggestion converted at the average working day.
 */
function AmountFields({
  type,
  draft,
  setDraft,
  above,
  avgDay,
  showErrors,
}: {
  type: TypeDef;
  draft: Entry;
  setDraft: (entry: Entry) => void;
  above: Entry | undefined;
  avgDay: number;
  showErrors: boolean;
}) {
  if (type.counting === "none") return null;
  const restating = above !== undefined && above.unit !== draft.unit;
  const suggest = (n: number | undefined) =>
    above && n !== undefined
      ? convert(n, above.unit, draft.unit, avgDay)
      : undefined;
  const suggestion = {
    allowance: suggest(above?.allowance),
    cap: suggest(above?.cap),
  };
  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        restating &&
          "rounded-md border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950/30",
      )}
    >
      {restating && (
        <p className="text-sm">
          The layers above give {fmtAmount(above.unit, above.allowance ?? 0)}
          {type.counting === "leaveYear" &&
            `, carrying over up to ${fmtAmount(above.unit, above.cap ?? 0)}`}
          . Counted in {draft.unit}, this Policy says its own
          {type.counting === "leaveYear"
            ? " Allowance and Carry-over cap"
            : " Allowance"}
          .
        </p>
      )}
      <div className="flex flex-wrap items-start gap-4">
        <Field
          label="Allowance"
          error={
            showErrors && draft.allowance === undefined
              ? "Say the Allowance"
              : undefined
          }
          hint={
            restating && suggestion.allowance !== undefined ? (
              <button
                type="button"
                className="underline"
                onClick={() =>
                  setDraft({ ...draft, allowance: suggestion.allowance })
                }
              >
                Use {fmtAmount(draft.unit, suggestion.allowance)} (
                {conversionNote(
                  above.allowance ?? 0,
                  above.unit,
                  draft.unit,
                  avgDay,
                )}
                )
              </button>
            ) : type.counting === "leaveYear" ? (
              "A Leave year, for a full-time Worker"
            ) : (
              "An Arrival"
            )
          }
        >
          <AmountInput
            unit={draft.unit}
            label="Allowance"
            value={draft.allowance}
            invalid={showErrors && draft.allowance === undefined}
            onChange={(allowance) => setDraft({ ...draft, allowance })}
          />
        </Field>
        {type.counting === "leaveYear" && (
          <Field
            label="Carry-over cap"
            error={
              showErrors && draft.cap === undefined ? "Say the cap" : undefined
            }
            hint={
              restating && suggestion.cap !== undefined ? (
                <button
                  type="button"
                  className="underline"
                  onClick={() => setDraft({ ...draft, cap: suggestion.cap })}
                >
                  Use {fmtAmount(draft.unit, suggestion.cap)}
                </button>
              ) : (
                "0 for none"
              )
            }
          >
            <AmountInput
              unit={draft.unit}
              label="Carry-over cap"
              value={draft.cap}
              invalid={showErrors && draft.cap === undefined}
              onChange={(cap) => setDraft({ ...draft, cap })}
            />
          </Field>
        )}
      </div>
    </div>
  );
}

function ProRateField({
  draft,
  setDraft,
  stack,
}: {
  draft: Entry;
  setDraft: (entry: Entry) => void;
  stack: Layer[];
}) {
  const week = resolveFullTimeWeek(stack).value;
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={draft.proRate ?? true}
          onChange={(e) => setDraft({ ...draft, proRate: e.target.checked })}
        />
        Pro-rate by Working pattern
      </label>
      <span className="pl-6 text-xs text-muted-foreground">
        {draft.proRate === false
          ? "Every Worker gets the whole Allowance, whatever their pattern."
          : draft.allowance !== undefined && week
            ? `Against the full-time week (${fullTimeText(week)}): a Worker on ${example.label} gets ${fmtAmount(draft.unit, proRated(draft, stack))} of ${fmtAmount(draft.unit, draft.allowance)}.`
            : "Against the full-time week."}
      </span>
    </div>
  );
}

const missingAmounts = (type: TypeDef, entry: Entry) =>
  (type.counting !== "none" && entry.allowance === undefined) ||
  (type.counting === "leaveYear" && entry.cap === undefined);

/** The Type's settings in the own Policy, unit and pro-rate included. */
function TypeDialog({
  type,
  stack,
  update,
  onClose,
  withUnit = true,
  withProRate = true,
}: Props & {
  type: TypeDef;
  onClose: () => void;
  withUnit?: boolean;
  withProRate?: boolean;
}) {
  const above = resolveEntry(stack.slice(0, -1), type.id)?.value;
  const start = resolveEntry(stack, type.id)?.value ?? {
    unit: "days" as Unit,
    proRate: true,
  };
  const [draft, setDraft] = useState<Entry>(start);
  const [showErrors, setShowErrors] = useState(false);
  const avgDay = averageDay(stack);
  const changeUnit = (unit: Unit) => {
    if (unit === draft.unit) return;
    // Amounts never carry across units: back to the above's if it matches.
    setDraft(
      above?.unit === unit
        ? { ...draft, unit, allowance: above.allowance, cap: above.cap }
        : { ...draft, unit, allowance: undefined, cap: undefined },
    );
  };
  const save = () => {
    if (missingAmounts(type, draft)) {
      setShowErrors(true);
      return;
    }
    update((own) => ({
      ...own,
      entries: { ...own.entries, [type.id]: draft },
    }));
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {type.name} in {stack.at(-1)!.name}
          </DialogTitle>
          <DialogDescription>
            Setting it here replaces all of its settings. Applies from now on,
            to new requests only.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {withUnit && (
            <UnitRadios type={type} unit={draft.unit} onChange={changeUnit} />
          )}
          <AmountFields
            type={type}
            draft={draft}
            setDraft={setDraft}
            above={above}
            avgDay={avgDay}
            showErrors={showErrors}
          />
          {withProRate && type.counting === "leaveYear" && (
            <ProRateField draft={draft} setDraft={setDraft} stack={stack} />
          )}
          {withUnit && start.unit !== draft.unit && (
            <p className="text-xs text-muted-foreground">
              Time off already counted keeps both its days and its hours, so
              every Balance sums the new unit at once. Adjustments and
              Carry-overs made in {start.unit} convert at each Worker’s average
              working day.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Recounting a Standard day change does, in words. */
function standardDayEffect(stack: Layer[]) {
  const inHours = hoursTypes(stack);
  return inHours.length === 0
    ? "No Type counts in hours here, so nothing is Recounted. It still sets the full-time week and each day’s Expected on a Timesheet."
    : `Recounts the Time off to come of ${workersWithoutPattern} Workers with no Working pattern, in ${inHours
        .map((t) => t.name)
        .join(" and ")}. Days gone keep their count.`;
}

function StandardDayDialog({
  stack,
  update,
  onClose,
}: Props & { onClose: () => void }) {
  const above =
    stack.length > 1 ? resolveStandardDay(stack.slice(0, -1)) : undefined;
  const own = stack.at(-1)!;
  const [value, setValue] = useState(own.standardDay);
  const invalid = value !== undefined && (value <= 0 || value > 24 * 60);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Standard day in {own.name}</DialogTitle>
          <DialogDescription>
            How long each Working day is for a Worker with no Working pattern.
            {above && ` ${above.from.name} gives ${fmtMinutes(above.value)}.`}
          </DialogDescription>
        </DialogHeader>
        <Field
          label="Standard day"
          hint={
            above
              ? "Leave blank to take the layers above’s"
              : "More than 0, at most 24h"
          }
          error={invalid ? "More than 0, at most 24h" : undefined}
        >
          <HoursInput
            value={value}
            onChange={setValue}
            label="Standard day"
            invalid={invalid}
          />
        </Field>
        <p className="text-xs text-muted-foreground">
          {standardDayEffect(stack)}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={invalid || (value === undefined && !above)}
            onClick={() => {
              update((l) => ({ ...l, standardDay: value }));
              onClose();
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FullTimeWeekDialog({
  stack,
  update,
  onClose,
}: Props & { onClose: () => void }) {
  const own = stack.at(-1)!;
  const above =
    stack.length > 1 ? resolveFullTimeWeek(stack.slice(0, -1)) : undefined;
  const [days, setDays] = useState<number | undefined>(own.fullTimeWeek?.days);
  const [minutes, setMinutes] = useState<number | undefined>(
    own.fullTimeWeek?.minutes,
  );
  const blank = days === undefined && minutes === undefined;
  const invalid =
    !blank &&
    (days === undefined ||
      minutes === undefined ||
      days < 1 ||
      days > 7 ||
      minutes <= 0 ||
      minutes > days * 24 * 60);
  const aboveText = above
    ? above.derived
      ? `Unset, it’s the Working week × the Standard day${above.value ? ` (${fullTimeText(above.value)})` : ""}.`
      : `${above.from.name} gives ${fullTimeText(above.value)}.`
    : "Unset, it’s each Country’s Working week × the Standard day.";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Full-time week in {own.name}</DialogTitle>
          <DialogDescription>
            What Allowances are pro-rated against: days a week for Types counted
            in days, hours a week for those in hours. {aboveText}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-4">
          <Field label="Days a week" hint="1 to 7">
            <AmountInput
              unit="days"
              label="Days a week"
              value={days}
              onChange={setDays}
            />
          </Field>
          <Field label="Hours a week">
            <HoursInput
              value={minutes}
              onChange={setMinutes}
              label="Hours a week"
            />
          </Field>
        </div>
        {invalid && (
          <p className="text-xs font-medium text-destructive">
            Say both: 1 to 7 days, and more than 0 hours but no more than 24h a
            day.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Leave both blank to take the layers above’s. Allowances move at once;
          nothing already counted changes.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={invalid}
            onClick={() => {
              update((l) => ({
                ...l,
                fullTimeWeek: blank
                  ? undefined
                  : { days: days!, minutes: minutes! },
              }));
              onClose();
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const fullTimeCell = (stack: Layer[]) => {
  const r = resolveFullTimeWeek(stack);
  if (r.derived) {
    return {
      text: r.value
        ? fullTimeText(r.value)
        : `Working week × ${fmtMinutes(r.standardDay)}`,
      sub: r.value ? "Working week × Standard day" : undefined,
      setHere: false,
    };
  }
  return { text: fullTimeText(r.value), sub: undefined, setHere: r.setHere };
};

/** The own Policy's state, for the prototype's reader. */
function StateDump({ stack }: { stack: Layer[] }) {
  return (
    <details className="max-w-4xl text-xs" open>
      <summary className="cursor-pointer text-muted-foreground">
        PROTOTYPE state: {stack.at(-1)!.name} (amounts in days, minutes or
        weeks)
      </summary>
      <pre className="mt-2 overflow-x-auto rounded bg-muted p-3">
        {JSON.stringify(stack.at(-1), null, 2)}
      </pre>
    </details>
  );
}

const th =
  "sticky left-0 z-10 border-b bg-background py-2 pr-3 text-left align-top";
const cellBox = "block w-full rounded px-2 py-1.5 text-left";

function Grid({ stack, rows }: { stack: Layer[]; rows: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full max-w-4xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 w-56 min-w-44 bg-background" />
            {stack.map((layer, i) => (
              <th
                key={layer.id}
                className={cn(
                  "min-w-48 border-b border-l px-3 py-2 text-left align-bottom font-medium",
                  i === stack.length - 1 && "bg-primary/5",
                )}
              >
                {layer.name}
                <span className="block text-xs font-normal text-muted-foreground">
                  {i === stack.length - 1
                    ? "This Policy: click a cell to change it"
                    : "Open to change"}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}

/** A row of cells, one a layer, the own one a button. */
function Row({
  heading,
  stack,
  render,
  onOpen,
  sub = false,
  label,
}: {
  heading: ReactNode;
  stack: Layer[];
  render: (upTo: Layer[]) => { content: ReactNode; setHere: boolean };
  onOpen?: () => void;
  sub?: boolean;
  label?: string;
}) {
  return (
    <tr>
      <th className={cn(th, sub ? "pl-4 font-normal" : "font-medium")}>
        {heading}
      </th>
      {stack.map((layer, i) => {
        const { content, setHere } = render(stack.slice(0, i + 1));
        const own = i === stack.length - 1;
        const style = cn(cellBox, !setHere && "text-muted-foreground/70");
        return (
          <td
            key={layer.id}
            className={cn(
              "border-b border-l p-0.5 align-top",
              own && "bg-primary/5",
            )}
          >
            {own && onOpen ? (
              <button
                type="button"
                aria-label={label}
                className={cn(style, "hover:bg-muted")}
                onClick={onOpen}
              >
                {content}
              </button>
            ) : (
              <span className={style}>{content}</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}

const families = ["Leave", "Absence", "Family leave"];

function FamilyHeading({ family, span }: { family: string; span: number }) {
  return (
    <tr>
      <th
        colSpan={span}
        className="pt-4 pb-1 text-left text-xs font-medium text-muted-foreground"
      >
        {family}
      </th>
    </tr>
  );
}

function LeaveYearRow({ stack }: { stack: Layer[] }) {
  return (
    <Row
      heading="Leave year starts"
      stack={stack}
      render={(upTo) => ({ content: "1 January", setHere: upTo.length === 1 })}
    />
  );
}

type Open =
  | { dialog: "type" | "unit" | "pro-rate"; type: TypeDef }
  | { dialog: "standard-day" | "full-time" }
  | undefined;

// ---------------------------------------------------------- variant A

/** A: In the cell. Unit and pro-rating are lines in each Type's cell. */
function VariantA({ stack, update }: Props) {
  const [open, setOpen] = useState<Open>();
  const close = () => setOpen(undefined);
  return (
    <div className="flex flex-col gap-4">
      <Grid
        stack={stack}
        rows={
          <>
            <LeaveYearRow stack={stack} />
            <Row
              heading="Standard day"
              stack={stack}
              onOpen={() => setOpen({ dialog: "standard-day" })}
              render={(upTo) => {
                const r = resolveStandardDay(upTo);
                return {
                  content: (
                    <>
                      {fmtMinutes(r.value)}
                      <span className="block text-xs">
                        Without a Working pattern
                      </span>
                    </>
                  ),
                  setHere: upTo.at(-1)!.standardDay !== undefined,
                };
              }}
            />
            <Row
              heading="Full-time week"
              stack={stack}
              onOpen={() => setOpen({ dialog: "full-time" })}
              render={(upTo) => {
                const r = fullTimeCell(upTo);
                return {
                  content: (
                    <>
                      {r.text}
                      {r.sub && <span className="block text-xs">{r.sub}</span>}
                    </>
                  ),
                  setHere: r.setHere,
                };
              }}
            />
            {families.flatMap((family) => [
              <FamilyHeading
                key={family}
                family={family}
                span={stack.length + 1}
              />,
              ...types
                .filter((t) => t.family === family)
                .map((type) => (
                  <Row
                    key={type.id}
                    heading={type.name}
                    stack={stack}
                    onOpen={() => setOpen({ dialog: "type", type })}
                    render={(upTo) => {
                      const r = resolveEntry(upTo, type.id);
                      if (!r) return { content: "–", setHere: false };
                      const e = r.value;
                      return {
                        setHere: upTo.at(-1)!.entries[type.id] !== undefined,
                        content: (
                          <>
                            <span className="block">
                              {allowanceLine(type, e)}
                            </span>
                            {type.counting === "leaveYear" && (
                              <>
                                <span className="block text-xs">
                                  {proRateLine(e)}
                                </span>
                                <span className="block text-xs">
                                  {capLine(e)}
                                </span>
                              </>
                            )}
                          </>
                        ),
                      };
                    }}
                  />
                )),
            ])}
          </>
        }
      />
      <Legend />
      {open?.dialog === "type" && (
        <TypeDialog
          type={open.type}
          stack={stack}
          update={update}
          onClose={close}
        />
      )}
      {open?.dialog === "standard-day" && (
        <StandardDayDialog stack={stack} update={update} onClose={close} />
      )}
      {open?.dialog === "full-time" && (
        <FullTimeWeekDialog stack={stack} update={update} onClose={close} />
      )}
    </div>
  );
}

function Legend() {
  return (
    <p className="text-xs text-muted-foreground">
      <strong className="text-foreground">Bold</strong> is set in that Policy;
      faint comes from the left; “–” isn’t offered.
    </p>
  );
}

// ---------------------------------------------------------- variant B

/**
 * Changing a unit, step by step: pick it, then restate the amounts, the
 * old beside the new.
 */
function UnitDialog({
  type,
  stack,
  update,
  onClose,
}: Props & { type: TypeDef; onClose: () => void }) {
  const current = resolveEntry(stack, type.id)?.value ?? {
    unit: "days" as Unit,
  };
  const above = resolveEntry(stack.slice(0, -1), type.id)?.value;
  const [step, setStep] = useState<1 | 2>(1);
  const [unit, setUnit] = useState<Unit>(current.unit);
  const avgDay = averageDay(stack);
  const fresh = (u: Unit): Entry => {
    const source = above?.unit === u ? above : undefined;
    return {
      ...current,
      unit: u,
      allowance: source
        ? source.allowance
        : current.allowance === undefined
          ? undefined
          : convert(current.allowance, current.unit, u, avgDay),
      cap: source
        ? source.cap
        : current.cap === undefined
          ? undefined
          : convert(current.cap, current.unit, u, avgDay),
    };
  };
  const [draft, setDraft] = useState<Entry>(current);
  const save = (entry: Entry) => {
    update((own) => ({
      ...own,
      entries: { ...own.entries, [type.id]: entry },
    }));
    onClose();
  };
  const needsAmounts = type.counting !== "none";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {type.name}’s unit in {stack.at(-1)!.name}
          </DialogTitle>
          <DialogDescription>
            Step {needsAmounts ? `${step} of 2` : "1 of 1"}:{" "}
            {step === 1 ? "what it’s counted in" : "its amounts, restated"}
          </DialogDescription>
        </DialogHeader>
        {step === 1 ? (
          <UnitRadios type={type} unit={unit} onChange={setUnit} />
        ) : (
          <div className="flex flex-col gap-3">
            <table className="text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-1 font-normal" />
                  <th className="pb-1 font-normal">Was, in {current.unit}</th>
                  <th className="pb-1 font-normal">Now, in {unit}</th>
                </tr>
              </thead>
              <tbody>
                {(["allowance", "cap"] as const)
                  .filter(
                    (k) => k === "allowance" || type.counting === "leaveYear",
                  )
                  .map((k) => (
                    <tr key={k}>
                      <th className="py-1.5 pr-3 text-left font-medium">
                        {k === "allowance" ? "Allowance" : "Carry-over cap"}
                      </th>
                      <td className="py-1.5 pr-3 text-muted-foreground">
                        {current[k] === undefined
                          ? "–"
                          : fmtAmount(current.unit, current[k])}
                      </td>
                      <td className="py-1.5">
                        <AmountInput
                          unit={unit}
                          label={k}
                          value={draft[k]}
                          onChange={(n) => setDraft({ ...draft, [k]: n })}
                        />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <p className="text-xs text-muted-foreground">
              Filled in at {fmtMinutes(avgDay)} a day (the full-time week ÷ its
              days), rounded up. Change them to the figures your contracts say.
            </p>
          </div>
        )}
        <DialogFooter>
          {step === 2 && (
            <Button variant="outline" onClick={() => setStep(1)}>
              Back
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {step === 1 && needsAmounts && unit !== current.unit ? (
            <Button
              onClick={() => {
                setDraft(fresh(unit));
                setStep(2);
              }}
            >
              Next
            </Button>
          ) : (
            <Button
              disabled={step === 2 && missingAmounts(type, draft)}
              onClick={() => save(step === 2 ? draft : { ...current, unit })}
            >
              Save
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProRateDialog({
  type,
  stack,
  update,
  onClose,
}: Props & { type: TypeDef; onClose: () => void }) {
  const current = resolveEntry(stack, type.id)!.value;
  const [draft, setDraft] = useState<Entry>(current);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Pro-rating {type.name} in {stack.at(-1)!.name}
          </DialogTitle>
          <DialogDescription>
            Whether a part-time Worker’s Allowance shrinks with their Working
            pattern.
          </DialogDescription>
        </DialogHeader>
        <ProRateField draft={draft} setDraft={setDraft} stack={stack} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              update((own) => ({
                ...own,
                entries: { ...own.entries, [type.id]: draft },
              }));
              onClose();
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** B: Rows of their own. Counted in and Pro-rated are rows under each Type. */
function VariantB({ stack, update }: Props) {
  const [open, setOpen] = useState<Open>();
  const close = () => setOpen(undefined);
  const span = stack.length + 1;
  return (
    <div className="flex flex-col gap-4">
      <Grid
        stack={stack}
        rows={
          <>
            <LeaveYearRow stack={stack} />
            <FamilyHeading family="Working time" span={span} />
            <Row
              heading="Standard day"
              stack={stack}
              onOpen={() => setOpen({ dialog: "standard-day" })}
              render={(upTo) => ({
                content: fmtMinutes(resolveStandardDay(upTo).value),
                setHere: upTo.at(-1)!.standardDay !== undefined,
              })}
            />
            <Row
              heading="Full-time week"
              stack={stack}
              onOpen={() => setOpen({ dialog: "full-time" })}
              render={(upTo) => {
                const r = fullTimeCell(upTo);
                return {
                  content: (
                    <>
                      {r.text}
                      {r.sub && <span className="block text-xs">{r.sub}</span>}
                    </>
                  ),
                  setHere: r.setHere,
                };
              }}
            />
            {families.flatMap((family) => [
              <FamilyHeading key={family} family={family} span={span} />,
              ...types
                .filter((t) => t.family === family)
                .flatMap((type) => {
                  const setIn = (upTo: Layer[]) =>
                    upTo.at(-1)!.entries[type.id] !== undefined;
                  return [
                    <Row
                      key={type.id}
                      heading={type.name}
                      stack={stack}
                      onOpen={() => setOpen({ dialog: "type", type })}
                      render={(upTo) => {
                        const r = resolveEntry(upTo, type.id);
                        if (!r) return { content: "–", setHere: false };
                        return {
                          setHere: setIn(upTo),
                          content: (
                            <>
                              <span className="block">
                                {allowanceLine(type, r.value)}
                              </span>
                              {type.counting === "leaveYear" && (
                                <span className="block text-xs">
                                  {capLine(r.value)}
                                </span>
                              )}
                            </>
                          ),
                        };
                      }}
                    />,
                    <Row
                      key={`${type.id}-unit`}
                      sub
                      heading="Counted in"
                      stack={stack}
                      onOpen={() => setOpen({ dialog: "unit", type })}
                      render={(upTo) => {
                        const r = resolveEntry(upTo, type.id);
                        return {
                          setHere: setIn(upTo),
                          content: r ? (
                            <span className="text-xs">
                              {unitWord[r.value.unit]}
                            </span>
                          ) : (
                            "–"
                          ),
                        };
                      }}
                    />,
                    ...(type.counting === "leaveYear"
                      ? [
                          <Row
                            key={`${type.id}-pro-rate`}
                            sub
                            heading="Pro-rated by pattern"
                            stack={stack}
                            onOpen={() => setOpen({ dialog: "pro-rate", type })}
                            render={(upTo) => {
                              const r = resolveEntry(upTo, type.id);
                              return {
                                setHere: setIn(upTo),
                                content: r ? (
                                  <span className="text-xs">
                                    {r.value.proRate
                                      ? "Yes"
                                      : "No, the whole Allowance"}
                                  </span>
                                ) : (
                                  "–"
                                ),
                              };
                            }}
                          />,
                        ]
                      : []),
                  ];
                }),
            ])}
          </>
        }
      />
      <Legend />
      {open?.dialog === "type" && (
        <TypeDialog
          type={open.type}
          stack={stack}
          update={update}
          onClose={close}
          withUnit={false}
          withProRate={false}
        />
      )}
      {open?.dialog === "unit" && (
        <UnitDialog
          type={open.type}
          stack={stack}
          update={update}
          onClose={close}
        />
      )}
      {open?.dialog === "pro-rate" && (
        <ProRateDialog
          type={open.type}
          stack={stack}
          update={update}
          onClose={close}
        />
      )}
      {open?.dialog === "standard-day" && (
        <StandardDayDialog stack={stack} update={update} onClose={close} />
      )}
      {open?.dialog === "full-time" && (
        <FullTimeWeekDialog stack={stack} update={update} onClose={close} />
      )}
    </div>
  );
}

// ---------------------------------------------------------- variant C

function Chip({
  children,
  onClick,
  tone = "plain",
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "plain" | "accent" | "off";
  title?: string;
}) {
  const style = cn(
    "inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase",
    tone === "accent" &&
      "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
    tone === "off" && "border-dashed text-muted-foreground",
    onClick && "cursor-pointer hover:ring-2 hover:ring-primary/30",
  );
  return onClick ? (
    <button type="button" className={style} onClick={onClick} title={title}>
      {children}
    </button>
  ) : (
    <span className={style} title={title}>
      {children}
    </span>
  );
}

/** A panel field edited in place, its inheritance beside it. */
function PanelField({
  label,
  shown,
  from,
  editor,
  onReset,
  note,
}: {
  label: string;
  shown: string;
  from: string | undefined;
  editor: (done: () => void) => ReactNode;
  onReset?: () => void;
  note: string;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex min-w-60 flex-1 flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground uppercase">
        {label}
      </span>
      {editing ? (
        editor(() => setEditing(false))
      ) : (
        <button
          type="button"
          className={cn(
            "self-start rounded px-1 text-left text-2xl font-semibold hover:bg-muted",
            from && "text-muted-foreground/70",
          )}
          onClick={() => setEditing(true)}
        >
          {shown}
        </button>
      )}
      <span className="text-xs text-muted-foreground">
        {from ? `From ${from}` : "Set in this Policy"}
        {!from && onReset && (
          <>
            {" · "}
            <button type="button" className="underline" onClick={onReset}>
              Take the layers above’s
            </button>
          </>
        )}
      </span>
      <span className="text-xs text-muted-foreground">{note}</span>
    </div>
  );
}

function WorkingTimePanel({ stack, update }: Props) {
  const own = stack.at(-1)!;
  const day = resolveStandardDay(stack);
  const week = resolveFullTimeWeek(stack);
  const [dayDraft, setDayDraft] = useState<number | undefined>(day.value);
  const [weekDraft, setWeekDraft] = useState<FullTimeWeek>(
    week.value ?? { days: 5, minutes: 5 * day.value },
  );
  return (
    <section className="flex max-w-4xl flex-wrap gap-6 rounded-lg border bg-primary/5 p-4">
      <PanelField
        label="Standard day"
        shown={fmtMinutes(day.value)}
        from={day.setHere ? undefined : day.from.name}
        onReset={() => update((l) => ({ ...l, standardDay: undefined }))}
        note={standardDayEffect(stack)}
        editor={(done) => (
          <span className="flex items-center gap-2">
            <HoursInput
              value={dayDraft}
              onChange={setDayDraft}
              label="Standard day"
            />
            <Button
              size="sm"
              disabled={!dayDraft || dayDraft > 1440}
              onClick={() => {
                update((l) => ({ ...l, standardDay: dayDraft }));
                done();
              }}
            >
              Save
            </Button>
          </span>
        )}
      />
      <PanelField
        label="Full-time week"
        shown={
          week.value ? fullTimeText(week.value) : "Working week × Standard day"
        }
        from={
          week.derived
            ? "the Working week × the Standard day"
            : week.setHere
              ? undefined
              : week.from.name
        }
        onReset={() => update((l) => ({ ...l, fullTimeWeek: undefined }))}
        note={`Allowances are pro-rated against it. Average working day ${fmtMinutes(averageDay(stack))}.`}
        editor={(done) => (
          <span className="flex flex-wrap items-center gap-2">
            <AmountInput
              unit="days"
              label="Days a week"
              value={weekDraft.days}
              onChange={(d) => setWeekDraft({ ...weekDraft, days: d ?? 0 })}
            />
            <HoursInput
              label="Hours a week"
              value={weekDraft.minutes}
              onChange={(m) => setWeekDraft({ ...weekDraft, minutes: m ?? 0 })}
            />
            <Button
              size="sm"
              disabled={
                weekDraft.days < 1 ||
                weekDraft.days > 7 ||
                weekDraft.minutes <= 0 ||
                weekDraft.minutes > weekDraft.days * 1440
              }
              onClick={() => {
                update((l) => ({ ...l, fullTimeWeek: weekDraft }));
                done();
              }}
            >
              Save
            </Button>
          </span>
        )}
      />
      <span className="sr-only">{own.name}</span>
    </section>
  );
}

/** The own cell's inline restating, after its unit chip was flipped. */
function InlineRestate({
  type,
  stack,
  update,
  unit,
  onDone,
}: Props & { type: TypeDef; unit: Unit; onDone: () => void }) {
  const current = resolveEntry(stack, type.id)?.value ?? {
    unit: "days" as Unit,
  };
  const avgDay = averageDay(stack);
  const conv = (n: number | undefined) =>
    n === undefined ? undefined : convert(n, current.unit, unit, avgDay);
  const [draft, setDraft] = useState<Entry>({
    ...current,
    unit,
    allowance: conv(current.allowance),
    cap: conv(current.cap),
  });
  return (
    <div className="flex flex-col gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-foreground dark:bg-amber-950/30">
      <span className="font-medium">
        Counted in {unit}: say its amounts in {unit}
      </span>
      <AmountInput
        unit={unit}
        label="Allowance"
        value={draft.allowance}
        onChange={(allowance) => setDraft({ ...draft, allowance })}
      />
      {type.counting === "leaveYear" && (
        <>
          <span>Carry-over cap</span>
          <AmountInput
            unit={unit}
            label="Carry-over cap"
            value={draft.cap}
            onChange={(cap) => setDraft({ ...draft, cap })}
          />
        </>
      )}
      <span className="text-muted-foreground">
        Filled in from {fmtAmount(current.unit, current.allowance ?? 0)} at{" "}
        {fmtMinutes(avgDay)} a day, rounded up.
      </span>
      <span className="flex gap-2">
        <Button
          size="sm"
          disabled={missingAmounts(type, draft)}
          onClick={() => {
            update((own) => ({
              ...own,
              entries: { ...own.entries, [type.id]: draft },
            }));
            onDone();
          }}
        >
          Save
        </Button>
        <Button size="sm" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </span>
    </div>
  );
}

/** C: Panel and chips. Working time above the grid; chips in the cells. */
function VariantC({ stack, update }: Props) {
  const [open, setOpen] = useState<Open>();
  const [restating, setRestating] = useState<{ typeId: string; unit: Unit }>();
  const close = () => setOpen(undefined);
  const own = stack.at(-1)!;
  const flipUnit = (type: TypeDef, unit: Unit) => {
    const units = unitsFor(type);
    const next = units[(units.indexOf(unit) + 1) % units.length];
    if (type.counting === "none") {
      update((l) => ({
        ...l,
        entries: { ...l.entries, [type.id]: { unit: next } },
      }));
    } else setRestating({ typeId: type.id, unit: next });
  };
  const flipProRate = (type: TypeDef, entry: Entry) =>
    update((l) => ({
      ...l,
      entries: {
        ...l.entries,
        [type.id]: { ...entry, proRate: !entry.proRate },
      },
    }));
  return (
    <div className="flex flex-col gap-4">
      <WorkingTimePanel
        key={JSON.stringify(own)}
        stack={stack}
        update={update}
      />
      <div className="overflow-x-auto">
        <table className="w-full max-w-4xl border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-56 min-w-44 bg-background" />
              {stack.map((layer, i) => (
                <th
                  key={layer.id}
                  className={cn(
                    "min-w-52 border-b border-l px-3 py-2 text-left align-bottom font-medium",
                    i === stack.length - 1 && "bg-primary/5",
                  )}
                >
                  {layer.name}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {i === stack.length - 1
                      ? "This Policy: click a cell or a chip"
                      : "Open to change"}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <LeaveYearRow stack={stack} />
            {families.flatMap((family) => [
              <FamilyHeading
                key={family}
                family={family}
                span={stack.length + 1}
              />,
              ...types
                .filter((t) => t.family === family)
                .map((type) => (
                  <tr key={type.id}>
                    <th className={cn(th, "font-medium")}>{type.name}</th>
                    {stack.map((layer, i) => {
                      const upTo = stack.slice(0, i + 1);
                      const r = resolveEntry(upTo, type.id);
                      const isOwn = i === stack.length - 1;
                      const setHere = layer.entries[type.id] !== undefined;
                      if (isOwn && restating?.typeId === type.id) {
                        return (
                          <td
                            key={layer.id}
                            className="border-b border-l bg-primary/5 p-1 align-top"
                          >
                            <InlineRestate
                              type={type}
                              stack={stack}
                              update={update}
                              unit={restating.unit}
                              onDone={() => setRestating(undefined)}
                            />
                          </td>
                        );
                      }
                      return (
                        <td
                          key={layer.id}
                          className={cn(
                            "border-b border-l p-0.5 align-top",
                            isOwn && "bg-primary/5",
                          )}
                        >
                          {!r ? (
                            <span className={cellBox}>–</span>
                          ) : (
                            <div
                              className={cn(
                                cellBox,
                                !setHere && "text-muted-foreground/70",
                              )}
                            >
                              <div className="mb-1 flex flex-wrap gap-1">
                                <Chip
                                  tone={
                                    r.value.unit === "hours"
                                      ? "accent"
                                      : "plain"
                                  }
                                  onClick={
                                    isOwn
                                      ? () => flipUnit(type, r.value.unit)
                                      : undefined
                                  }
                                  title={isOwn ? "Change the unit" : undefined}
                                >
                                  {r.value.unit}
                                </Chip>
                                {type.counting === "leaveYear" && (
                                  <Chip
                                    tone={r.value.proRate ? "plain" : "off"}
                                    onClick={
                                      isOwn
                                        ? () => flipProRate(type, r.value)
                                        : undefined
                                    }
                                    title={
                                      r.value.proRate
                                        ? "Pro-rated by Working pattern"
                                        : "Not pro-rated"
                                    }
                                  >
                                    {r.value.proRate ? "÷ pattern" : "whole"}
                                  </Chip>
                                )}
                              </div>
                              {isOwn ? (
                                <button
                                  type="button"
                                  className="block w-full text-left hover:underline"
                                  onClick={() =>
                                    setOpen({ dialog: "type", type })
                                  }
                                >
                                  <CellText
                                    type={type}
                                    entry={r.value}
                                    setHere={setHere}
                                  />
                                </button>
                              ) : (
                                <CellText
                                  type={type}
                                  entry={r.value}
                                  setHere={setHere}
                                />
                              )}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                )),
            ])}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Chips: <Chip>days</Chip> <Chip tone="accent">hours</Chip>{" "}
        <Chip>weeks</Chip> the unit; <Chip>÷ pattern</Chip> pro-rated by Working
        pattern, <Chip tone="off">whole</Chip> not. In this Policy’s column,
        click a chip to change it.
      </p>
      {open?.dialog === "type" && (
        <TypeDialog
          type={open.type}
          stack={stack}
          update={update}
          onClose={close}
          withUnit={false}
          withProRate={false}
        />
      )}
    </div>
  );
}

function CellText({
  type,
  entry,
  setHere,
}: {
  type: TypeDef;
  entry: Entry;
  setHere: boolean;
}) {
  return (
    <>
      <span className={cn("block", setHere && "font-medium")}>
        {type.counting === "none"
          ? "No Allowance"
          : type.counting === "arrival"
            ? `${fmtAmount(entry.unit, entry.allowance ?? 0)} an Arrival`
            : `${fmtAmount(entry.unit, entry.allowance ?? 0)} a Leave year`}
      </span>
      {type.counting === "leaveYear" && (
        <span className="block text-xs">{capLine(entry)}</span>
      )}
    </>
  );
}

// ------------------------------------------------------------- export

export type Variant = "A" | "B" | "C";

export function PolicyUnitsPrototype({ variant }: { variant: Variant }) {
  const [stack, setStack] = useState(initialStack);
  const update: Setter = (fn) =>
    setStack((s) => [...s.slice(0, -1), fn(s.at(-1)!)]);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Acme UK</h1>
          <p className="text-sm text-muted-foreground">
            Account Policy, under United Kingdom and the Default
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setStack(initialStack)}
        >
          Reset prototype
        </Button>
      </header>
      {variant === "A" && <VariantA stack={stack} update={update} />}
      {variant === "B" && <VariantB stack={stack} update={update} />}
      {variant === "C" && <VariantC stack={stack} update={update} />}
      <StateDump stack={stack} />
    </div>
  );
}
