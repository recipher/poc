/** PROTOTYPE, throwaway: what the three variants' dialogs share. */
/* eslint-disable react-refresh/only-export-components -- throwaway: never merged */
import {
  ExclamationTriangleIcon,
  PlusIcon,
  XMarkIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import type { ReactNode } from "react";

import {
  amountText,
  firstLess,
  lengthText,
  monthNames,
  type Layer,
  type Leave,
  type LeaveYear,
  type Waiting,
} from "./model";

export interface LeaveYearProps {
  policy: Layer;
  initial: LeaveYear;
  above: { value: LeaveYear; from: Layer } | undefined;
  leave: Leave;
  start: string;
  onSave: (to: LeaveYear | undefined) => void;
  onClose: () => void;
}
export interface LeaveProps {
  policy: Layer;
  initial: Leave;
  above: { value: Leave; from: Layer } | undefined;
  leaveYear: LeaveYear;
  start: string;
  onSave: (to: Leave | undefined) => void;
  onClose: () => void;
}

export function Box({
  title,
  description,
  wide,
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn(
          "max-h-[90vh] overflow-y-auto",
          wide ? "sm:max-w-4xl" : "sm:max-w-lg",
        )}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-[13px]">
            {description}
          </DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Foot({
  onSave,
  onClose,
  back,
  label = "Save",
}: {
  onSave: () => void;
  onClose: () => void;
  back?: { label: string; go: () => void };
  label?: string;
}) {
  return (
    <div className="flex justify-between gap-2 pt-1">
      <div>
        {back && (
          <Button type="button" variant="outline" onClick={back.go}>
            {back.label}
          </Button>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" onClick={onSave}>
          {label}
        </Button>
      </div>
    </div>
  );
}

export const Note = ({ children }: { children: ReactNode }) => (
  <p className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs dark:bg-amber-950/30">
    <ExclamationTriangleIcon className="size-4 shrink-0 text-amber-600" />
    <span>{children}</span>
  </p>
);
export const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-xs text-muted-foreground">{children}</p>
);
export const Label = ({ children }: { children: ReactNode }) => (
  <span className="text-sm font-medium">{children}</span>
);

export function Choose<T extends string>({
  label,
  value,
  options,
  onChange,
  className = "w-40",
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (to: T) => void;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(to) => onChange(to as T)}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([key, name]) => (
          <SelectItem key={key} value={key}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export const months = monthNames.map(
  (name, index) => [String(index + 1), name] as const,
);
export const offsets = Array.from(
  { length: 12 },
  (_, n) =>
    [
      String(n),
      n === 0 ? "on it" : `${n} month${n === 1 ? "" : "s"} after it`,
    ] as const,
);

export const Num = ({
  label,
  value,
  onChange,
  className = "w-20",
  step = 1,
  bad = false,
  placeholder,
}: {
  label: string;
  value: number;
  onChange: (to: number) => void;
  className?: string;
  step?: number;
  bad?: boolean;
  placeholder?: string;
}) => (
  <Input
    type="number"
    aria-label={label}
    aria-invalid={bad || undefined}
    className={className}
    min={0}
    step={step}
    placeholder={placeholder}
    value={Number.isNaN(value) ? "" : value}
    onChange={(event) =>
      onChange(
        event.target.value === "" ? Number.NaN : Number(event.target.value),
      )
    }
  />
);
/** An amount, in hours as hours and minutes. */
export const Amount = ({
  label,
  unit,
  value,
  bad,
  onChange,
}: {
  label: string;
  unit: Leave["unit"];
  value: number;
  bad?: boolean;
  onChange: (to: number) => void;
}) =>
  unit === "days" ? (
    <span className="flex items-center gap-1.5 text-sm">
      <Num
        label={label}
        value={value}
        step={0.5}
        bad={bad}
        onChange={onChange}
      />
      days
    </span>
  ) : (
    <span className="flex items-center gap-1 text-sm">
      <Num
        label={`${label}, hours`}
        value={Math.floor(value)}
        bad={bad}
        onChange={(to) =>
          onChange((Number.isNaN(to) ? 0 : to) + ((value || 0) % 1))
        }
      />
      h
      <Num
        label={`${label}, minutes`}
        className="w-16"
        value={Math.round(((value || 0) % 1) * 60)}
        bad={bad}
        onChange={(to) =>
          onChange(Math.floor(value || 0) + (Number.isNaN(to) ? 0 : to) / 60)
        }
      />
      m
    </span>
  );

/** A row for each Step: years, months, the whole Allowance from then on. */
export function StepRows({
  leave,
  errors,
  above,
  onChange,
}: {
  leave: Leave;
  errors: Record<number, string>;
  /** The layer above's, to say beside a Step what it gives then. */
  above?: { value: Leave; from: Layer };
  onChange: (steps: Leave["steps"]) => void;
}) {
  const { steps, unit } = leave;
  const last = steps.at(-1);
  const change = (index: number, patch: Partial<Leave["steps"][number]>) =>
    onChange(
      steps.map((step, i) => (i === index ? { ...step, ...patch } : step)),
    );
  return (
    <div className="flex flex-col gap-2">
      {steps.map((step, index) => {
        const there = above?.value.steps.find(
          ({ months }) => months === step.months,
        );
        return (
          <div key={index} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1 text-sm">
              <span className="w-9 text-muted-foreground">From</span>
              <Num
                label={`Step ${index + 1}, years`}
                className="w-14 px-2"
                value={Math.floor(step.months / 12)}
                bad={!!errors[index]}
                onChange={(to) =>
                  change(index, { months: (to || 0) * 12 + (step.months % 12) })
                }
              />
              y
              <Num
                label={`Step ${index + 1}, months`}
                className="w-14 px-2"
                value={step.months % 12}
                onChange={(to) =>
                  change(index, {
                    months:
                      Math.floor(step.months / 12) * 12 + Math.min(11, to || 0),
                  })
                }
              />
              m<span className="mx-0.5 text-muted-foreground">→</span>
              <Amount
                label={`Step ${index + 1}, Allowance`}
                unit={unit}
                value={step.amount}
                bad={!!errors[index]}
                onChange={(amount) => change(index, { amount })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Remove Step ${index + 1}`}
                onClick={() => onChange(steps.filter((_, i) => i !== index))}
              >
                <XMarkIcon className="size-4" />
              </Button>
            </div>
            {errors[index] && (
              <span className="pl-10 text-xs font-medium text-destructive">
                {errors[index]}
              </span>
            )}
            {above && (!there || there.amount !== step.amount) && (
              <span className="pl-10 text-xs text-amber-700 dark:text-amber-400">
                {there
                  ? `${above.from.name}: ${amountText(there.amount, above.value.unit)}`
                  : `added here`}
              </span>
            )}
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() =>
          onChange([
            ...steps,
            {
              months: last ? last.months + 12 : 12,
              amount:
                (last?.amount ?? leave.allowance) + (unit === "days" ? 1 : 7.5),
            },
          ])
        }
      >
        <PlusIcon className="size-4" /> Add a Step
      </Button>
    </div>
  );
}

export const LessNote = ({
  leave,
  above,
}: {
  leave: Leave;
  above: { value: Leave; from: Layer } | undefined;
}) => {
  const less = above && firstLess(leave, above.value);
  return less ? (
    <Note>
      Less than {above.from.name} gives: at{" "}
      {less.months === 0
        ? "the Start date"
        : `${lengthText(less.months)}’ service`}
      , {amountText(less.here, leave.unit)} here and{" "}
      {amountText(less.there, leave.unit)} there. Allowed, but is it meant?
    </Note>
  ) : null;
};

export const CountsFrom = ({
  leave,
  onChange,
  above,
}: {
  leave: Leave;
  onChange: (to: Leave["countsFrom"]) => void;
  above: { value: Leave; from: Layer } | undefined;
}) => (
  <div className="flex flex-col gap-1.5">
    <Label>A Step reached partway through a Leave year counts</Label>
    <Choose
      label="A Step counts"
      className="w-full"
      value={leave.countsFrom}
      onChange={onChange}
      options={[
        ["reached", "For the whole of that Leave year"],
        ["next", "From the next Leave year"],
      ]}
    />
    {above?.value.steps.length !== 0 &&
      above?.value.countsFrom === "reached" &&
      leave.countsFrom === "next" && (
        <Note>
          Later than {above.from.name}, where a Step counts for the whole of the
          Leave year it’s reached in. Allowed, but is it meant?
        </Note>
      )}
  </div>
);

export const WaitingFields = ({
  waiting,
  onChange,
}: {
  waiting: Waiting | undefined;
  onChange: (to: Waiting | undefined) => void;
}) => (
  <div className="flex flex-col gap-1.5">
    <Label>Waiting period</Label>
    <div className="flex flex-wrap gap-2">
      <Choose
        label="Waiting period"
        className="w-32"
        value={String(waiting?.months ?? 0)}
        onChange={(to) =>
          onChange(
            to === "0"
              ? undefined
              : { variant: "nothingUntilEnd", ...waiting, months: Number(to) },
          )
        }
        options={Array.from(
          { length: 13 },
          (_, n) =>
            [
              String(n),
              n === 0 ? "None" : `${n} month${n === 1 ? "" : "s"}`,
            ] as const,
        )}
      />
      {waiting && (
        <Choose
          label="During the Waiting period"
          className="w-72"
          value={waiting.variant}
          onChange={(variant) => onChange({ ...waiting, variant })}
          options={[
            ["nothingUntilEnd", "Nothing is earned until it ends"],
            ["creditedAtEnd", "Earned from the Start date, credited after"],
          ]}
        />
      )}
    </div>
  </div>
);

/** The rest of the Type's dialog: here for its length. */
export const Before = () => (
  <>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" defaultChecked className="size-4 accent-primary" />
      Needs approval in advance
    </label>
    <div className="flex gap-3">
      <div className="flex flex-col gap-1.5">
        <Label>Counts</Label>
        <Choose
          label="Counts"
          value="leaveYear"
          onChange={() => {}}
          options={[["leaveYear", "Per Leave year"]]}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label>Backdating</Label>
        <Choose
          label="Backdating"
          value="none"
          onChange={() => {}}
          options={[["none", "Not allowed"]]}
        />
      </div>
    </div>
  </>
);
export const After = () => (
  <>
    <div className="flex flex-col gap-1.5">
      <Label>Accrual</Label>
      <Choose
        label="Accrual"
        value="upfront"
        onChange={() => {}}
        options={[["upfront", "Upfront"]]}
      />
    </div>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" defaultChecked className="size-4 accent-primary" />
      Pro-rate by Working pattern
    </label>
    <div className="flex flex-col gap-1.5">
      <Label>Carries over</Label>
      <Choose
        label="Carries over"
        value="none"
        onChange={() => {}}
        options={[["none", "Nothing"]]}
      />
    </div>
  </>
);
export const copyNote = (policy: Layer, above: { from: Layer } | undefined) =>
  policy.leave === undefined && above
    ? `Saving sets all of Annual leave’s settings in ${policy.name}, copied from ${above.from.name}: later changes there won’t reach it.`
    : undefined;
