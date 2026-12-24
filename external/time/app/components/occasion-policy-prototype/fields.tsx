/* eslint-disable react-refresh/only-export-components -- a throwaway prototype */
/** PROTOTYPE, throwaway: fields the variants arrange their own way. */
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { useState, type ReactNode } from "react";

import { tickClass } from "../../lib/dialog-form";
import { hoursText } from "../../lib/policies";
import { AmountInput } from "../policy-dialogs/dialog-parts";
import { amountOf, typedOf } from "../policy-dialogs/dialog-values";
import {
  amount,
  fresh,
  type Case,
  type Counting,
  type Layer,
  type Occasion,
  type Rolling,
  type Settings,
  type Span,
  type Type,
  type Unit,
} from "./model";

export const hint = "text-xs text-muted-foreground";

export function Pick<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly (readonly [T, string])[];
  label: string;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([key, text]) => (
          <SelectItem key={key} value={key}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function Num({
  value,
  onChange,
  label,
  className = "w-16",
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState(String(value));
  return (
    <Input
      type="number"
      min={1}
      aria-label={label}
      className={className}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        if (Number(event.target.value) > 0)
          onChange(Number(event.target.value));
      }}
    />
  );
}

export function Amount({
  value,
  unit,
  onChange,
  label = "Allowance",
}: {
  value: number;
  unit: Unit;
  onChange: (value: number) => void;
  label?: string;
}) {
  const real = unit === "calendarDays" ? "weeks" : unit;
  const [typed, setTyped] = useState(typedOf(value, real));
  return (
    <AmountInput
      name="amount"
      label={label}
      unit={real}
      typed={typed}
      onChange={(next) => {
        setTyped(next);
        const n = amountOf(next, real);
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

export function Tick({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className={tickClass}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {children}
    </label>
  );
}

export function Radios<T extends string>({
  legend,
  value,
  onChange,
  options,
}: {
  legend: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly (readonly [T, string, string?])[];
}) {
  return (
    <fieldset className="flex flex-col gap-1.5 text-sm">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      {options.map(([key, text, note]) => (
        <label key={key} className="flex items-center gap-2">
          <input
            type="radio"
            name={legend}
            className={tickClass}
            checked={value === key}
            onChange={() => onChange(key)}
          />
          <span className="shrink-0">{text}</span>
          {note && <span className={hint}>{note}</span>}
        </label>
      ))}
    </fieldset>
  );
}

export const perOptions = [
  ["none", "Doesn’t count", "No limit, nothing to keep count of"],
  ["leaveYear", "Per Leave year", "An Allowance that starts again each year"],
  [
    "rolling",
    "Per Rolling period",
    "An Allowance in any 12 months, say, whatever the Leave year",
  ],
  [
    "occasion",
    "Per Occasion",
    "An Allowance each time something happens, such as a death",
  ],
  ["arrival", "Per Arrival", "An Allowance for each birth or placement"],
] as const satisfies readonly (readonly [Counting["per"], string, string])[];

export const unitOptions = (per: Counting["per"]) =>
  (
    [
      ["days", "Days", "Every Working day costs 1, a Half day 0.5"],
      [
        "hours",
        "Hours",
        "A Working day costs its length that date, a Half day half",
      ],
      ["weeks", "Weeks", "Every calendar day counting, seven to a week"],
      [
        "calendarDays",
        "Calendar days",
        "Every day costs 1, Working day or not",
      ],
    ] as const
  ).filter(([key]) => per === "occasion" || key === "days" || key === "hours");

/** Amounts never carry across units: they start afresh. */
export const inUnit = <T extends Occasion | Rolling>(k: T, unit: Unit): T => {
  const first = unit === "hours" ? 480 : 1;
  return k.per === "rolling"
    ? { ...k, unit, allowance: first }
    : {
        ...k,
        unit,
        proRate: k.proRate && (unit === "days" || unit === "hours"),
        cases: k.cases.map((one) => ({
          ...one,
          allowance: one.allowance === null ? null : first,
        })),
      };
};

export const deadlineKinds = [
  ["none", "No Deadline"],
  ["start", "Start within"],
  ["finish", "Finish within"],
] as const;
const spans = [
  ["weeks", "weeks"],
  ["months", "months"],
  ["years", "years"],
] as const satisfies readonly (readonly [Span, string])[];

export function DeadlineInput({
  value,
  onChange,
}: {
  value: Case["deadline"];
  onChange: (value: Case["deadline"]) => void;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <Pick
        label="Deadline"
        className="w-34"
        value={value?.kind ?? "none"}
        options={deadlineKinds}
        onChange={(kind) =>
          onChange(
            kind === "none"
              ? null
              : {
                  count: value?.count ?? 4,
                  unit: value?.unit ?? "weeks",
                  kind,
                },
          )
        }
      />
      {value && (
        <>
          <Num
            label="Deadline’s length"
            className="w-14"
            value={value.count}
            onChange={(count) => onChange({ ...value, count })}
          />
          <Pick
            label="Deadline in"
            className="w-24"
            value={value.unit}
            options={spans}
            onChange={(unit) => onChange({ ...value, unit })}
          />
        </>
      )}
    </span>
  );
}

/** A Case's or a single amount's settings, each on a line. */
export function CaseFields({
  one,
  unit,
  onChange,
}: {
  one: Case;
  unit: Unit;
  onChange: (one: Case) => void;
}) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-24 font-medium">Allowance</span>
        {one.allowance !== null && (
          <span className="flex items-center gap-2">
            <Amount
              key={unit}
              value={one.allowance}
              unit={unit}
              onChange={(allowance) => onChange({ ...one, allowance })}
            />
            {unit !== "hours" && (
              <span className={hint}>
                {unit === "calendarDays" ? "calendar days" : unit} an Occasion
              </span>
            )}
          </span>
        )}
        <Tick
          checked={one.allowance === null}
          onChange={(none) =>
            onChange({
              ...one,
              allowance: none ? null : unit === "hours" ? 480 : 1,
            })
          }
        >
          No fixed amount
        </Tick>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="w-24 font-medium">Deadline</span>
        <DeadlineInput
          value={one.deadline}
          onChange={(deadline) => onChange({ ...one, deadline })}
        />
        {one.deadline && (
          <span className={hint}>
            of the Occasion’s date. Later is shown, never refused.
          </span>
        )}
      </div>
      <div className="flex h-9 items-center gap-3">
        <span className="w-24 font-medium">Most Blocks</span>
        <Tick
          checked={one.mostBlocks !== null}
          onChange={(limited) =>
            onChange({ ...one, mostBlocks: limited ? 1 : null })
          }
        >
          Warn past
        </Tick>
        {one.mostBlocks !== null && (
          <Num
            label="Most Blocks"
            value={one.mostBlocks}
            onChange={(mostBlocks) => onChange({ ...one, mostBlocks })}
          />
        )}
      </div>
    </div>
  );
}

/** The pro-rating choice, saying that here it scales up too. */
export function ProRate<T extends Occasion | Rolling>({
  k,
  onChange,
}: {
  k: T;
  onChange: (k: T) => void;
}) {
  if (k.unit !== "days" && k.unit !== "hours") {
    return (
      <p className={hint}>
        Never pro-rated: every calendar day counts, so a part-timer’s days off
        are in it already.
      </p>
    );
  }
  const sample =
    k.per === "rolling"
      ? k.allowance
      : (k.cases.find(({ allowance }) => allowance !== null)?.allowance ??
        null);
  const share = (days: number) =>
    sample === null
      ? ""
      : k.unit === "hours"
        ? hoursText(Math.ceil((sample * days) / 5))
        : amount(Math.ceil((sample * days * 2) / 5) / 2, k.unit);
  const when =
    k.per === "occasion"
      ? "on the Occasion’s date"
      : k.direction === "forward"
        ? "on the day the period starts"
        : "on each day taken";
  return (
    <div className="flex flex-col gap-1">
      <Tick
        checked={k.proRate}
        onChange={(proRate) => onChange({ ...k, proRate })}
      >
        Pro-rate by Working pattern, up as well as down
      </Tick>
      <p className={cn(hint, "pl-6")}>
        {!k.proRate
          ? "Every Worker gets the whole Allowance, whatever their Working pattern."
          : `By their pattern ${when}, against a Full-time week of 5 days, 40h.${
              sample === null
                ? ""
                : ` Of ${amount(sample, k.unit)}, a Worker on 4 days gets ${share(4)}, and one on 6 days ${share(6)}.`
            } Per Leave year, nobody gets more than the Allowance.`}
      </p>
    </div>
  );
}

const last = "10 Mar 2027";
const shift = (r: Rolling, back: boolean) => {
  const day = new Date(Date.UTC(2027, 2, 10));
  const by = back ? -1 : 1;
  if (r.lengthUnit === "months")
    day.setUTCMonth(day.getUTCMonth() + by * r.length);
  else day.setUTCDate(day.getUTCDate() + by * r.length * 7);
  day.setUTCDate(day.getUTCDate() - by);
  return day.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};
export const rollingExample = (r: Rolling) =>
  r.direction === "forward"
    ? `First taken on ${last}: that period runs to ${shift(r, false)}. The next starts with the first day taken after that.`
    : `A day taken on ${last} is counted with everything taken since ${shift(r, true)}.`;

export function LengthInput({
  r,
  onChange,
}: {
  r: Rolling;
  onChange: (r: Rolling) => void;
}) {
  return (
    <span className="flex items-center gap-2">
      <Num
        label="Rolling period’s length"
        value={r.length}
        onChange={(length) => onChange({ ...r, length })}
      />
      <Pick
        label="Rolling period in"
        className="w-26"
        value={r.lengthUnit}
        options={[
          ["months", "months"],
          ["weeks", "weeks"],
        ]}
        onChange={(lengthUnit) => onChange({ ...r, lengthUnit })}
      />
    </span>
  );
}

/** Approval and backdating, which both new ways of counting keep. */
export function Approval({
  s,
  onChange,
}: {
  s: Settings;
  onChange: (s: Settings) => void;
}) {
  const kind = typeof s.backdating === "number" ? "days" : s.backdating;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
      <Tick
        checked={s.approval}
        onChange={(approval) => onChange({ ...s, approval })}
      >
        Needs approval in advance
      </Tick>
      <span className="flex items-center gap-2">
        Backdating
        <Pick
          label="Backdating"
          value={kind}
          options={[
            ["none", "Not allowed"],
            ["days", "Up to some days"],
            ["unlimited", "No limit"],
          ]}
          onChange={(next) =>
            onChange({ ...s, backdating: next === "days" ? 7 : next })
          }
        />
        {typeof s.backdating === "number" && (
          <Num
            label="Days back"
            value={s.backdating}
            onChange={(backdating) => onChange({ ...s, backdating })}
          />
        )}
      </span>
    </div>
  );
}

export const withPer = (
  s: Settings,
  per: Counting["per"],
  saved: Counting,
): Settings => ({
  ...s,
  counting: fresh(per, per === saved.per ? saved : s.counting),
});

export interface DialogProps {
  type: Type;
  policy: Layer;
  initial: Settings;
  /** Whether the Policy sets the Type now. */
  own: boolean;
  above: { from: Layer; settings: Settings } | undefined;
  onSave: (s: Settings | undefined) => void;
  onClose: () => void;
}

export function Shell({
  title,
  description,
  wide = "sm:max-w-lg",
  children,
  footer,
  onSave,
  saveLabel = "Save",
  onClose,
}: {
  title: string;
  description?: ReactNode;
  wide?: string;
  children: ReactNode;
  footer?: ReactNode;
  onSave: () => void;
  saveLabel?: string;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cn("max-h-[90vh] overflow-y-auto", wide)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-[13px]">
            {description}
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 flex max-h-[65vh] flex-col gap-4 overflow-y-auto px-1">
          {children}
        </div>
        <DialogFooter className="sm:justify-between">
          <div className="flex gap-2">{footer}</div>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" onClick={onSave}>
              {saveLabel}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Hands the Type back to the layer above. */
export const HandBack = ({ own, above, onSave }: DialogProps) =>
  own ? (
    <Button type="button" variant="outline" onClick={() => onSave(undefined)}>
      {above ? `Use ${above.from.name}` : "Stop offering here"}
    </Button>
  ) : null;

export const AsToday = () => (
  <p className={hint}>Its settings are as they are today, so left out here.</p>
);
