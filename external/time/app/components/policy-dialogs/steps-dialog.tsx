import { PlusIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useId, useRef, useState } from "react";

import type { DayCount } from "../../lib/day-counts";
import {
  type FormCheck,
  tickClass,
  useDialogForm,
} from "../../lib/dialog-form";
import type { Resolved } from "../../lib/effective-policy";
import {
  amountText,
  type LeaveYearUnit,
  perYearOf,
  type PolicyEntry,
  type Type,
  type TypeSettings,
  unitNames,
  workingUnitOf,
} from "../../lib/policies";
import { partFields } from "../../lib/type-settings/parts";
import { stepDifferences, stepsGiveLess } from "../../lib/step-differences";
import {
  defaultStepsCountFrom,
  mostStepYears,
  type Step,
  type Steps,
  type StepsCountFrom,
} from "../../lib/steps";
import { stepField, type StepValues, stepValuesOf } from "../../lib/steps-form";
import { stepText } from "../../lib/steps-text";
import { AboveGives, AddedTag } from "../case-marks";
import {
  FieldError,
  AmountInput,
  Buttons,
  FormDialog,
  FormError,
  LessThanNote,
} from "./dialog-parts";
import { givenOf, type NamedPolicy, titleName } from "./dialog-values";
import { useDialogScroll, usePageForm } from "./page-form";
import { StepsRule } from "./steps-rule";
import { atStart, inText, possessive } from "../../lib/place-names";
import { heldInMinutes } from "../../lib/unit-facts";

/**
 * Sets the Steps of `type`, counted per Leave year, in `policy` (ADR 0105).
 * Where the Policy sets none of the Type's settings, saving copies the rest
 * from the layer above, which it says. An empty list saves, overriding the layer above.
 */
export function StepsDialog({
  type,
  policy,
  entry,
  above,
  open,
  onOpenChange,
  check,
}: {
  type: Type;
  policy: NamedPolicy;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<TypeSettings>;
}) {
  const settings = entry && entry !== "withdrawn" ? entry : above?.settings;
  const counting = settings && perYearOf(settings);
  const inherited = above ? workingUnitOf(above.settings) : "days";
  const unit = counting?.unit ?? inherited;
  const abovePerYear = above && perYearOf(above.settings);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name}’s Steps in ${titleName(policy)}`}
      description={
        counting &&
        `A Worker has ${amountText(counting.allowance, unit)} until the first Step. Each Step is the whole Allowance from that Length of service on.`
      }
    >
      {open && settings && counting && (
        <StepsForm
          type={type}
          unit={unit}
          dayCount={counting.dayCount}
          sends={partFields("steps", {
            unit,
            setup: check && { entry, inherited },
          })}
          allowance={counting.allowance}
          steps={counting.steps}
          above={
            above &&
            abovePerYear && {
              name: above.from.name,
              unit: inherited,
              dayCount: abovePerYear.dayCount,
              allowance: abovePerYear.allowance,
              steps: abovePerYear.steps,
            }
          }
          note={
            entry === undefined && above
              ? `Saving sets all of ${type.name}’s settings in ${titleName(policy)}, copied from ${inText(above.from.name)}: later changes there won’t reach it.`
              : undefined
          }
          close={() => onOpenChange(false)}
          check={check}
        />
      )}
    </FormDialog>
  );
}

/** A Step as the dialog edits it: as typed, and a key. */
type Editing = StepValues & { key: number };

/** What the layer above gives of a Type counted per Leave year, and its name. */
interface Above {
  name: string;
  unit: LeaveYearUnit;
  dayCount: DayCount | undefined;
  allowance: number;
  steps: Steps | undefined;
}

/** The months of service typed, 0 for anything that isn't a number. */
const monthsOf = ({ years, months }: StepValues) =>
  (Number(years) || 0) * 12 + (Number(months) || 0);

/** No Allowance typed yet, in `unit`. */
const blankAllowance = (unit: LeaveYearUnit) => ({
  allowance: "",
  ...(heldInMinutes(unit) && { allowanceMinutes: "" }),
});

/** `one` as a Step in `unit`, its Allowance not a number while it isn't said. */
const typedStepOf = (one: Editing, unit: LeaveYearUnit): Step => ({
  months: monthsOf(one),
  allowance:
    givenOf(
      { value: one.allowance, minutes: one.allowanceMinutes ?? "" },
      unit,
    ) ?? Number.NaN,
});

/** Which Leave year a Step reached partway through one counts for, as it's chosen. */
const countFromChoices = [
  ["reachedIn", "For the whole of that Leave year"],
  ["next", "From the next Leave year"],
] as const satisfies readonly (readonly [StepsCountFrom, string])[];

/**
 * The form for a list of Steps, their Allowances in `unit`: a line each, in
 * any order, as saving puts them in order of service. The Type's other
 * settings stay as they are; with `check`, it checks them for a Policy set
 * up in one go, writing nothing.
 *
 * Each that differs from the layer above's is marked, and those left out
 * are listed, struck through; the list can start again from that layer's,
 * its amounts said afresh in another unit, or be filled in from a rule.
 * Where these give less than it, or count later, a note says so, never a
 * refusal.
 */
function StepsForm({
  type,
  unit,
  dayCount,
  sends,
  allowance,
  steps,
  above,
  note,
  close,
  check,
}: {
  type: Type;
  unit: LeaveYearUnit;
  /** Which days it counts, in calendar days. */
  dayCount: DayCount | undefined;
  /** The fields that say it sends its Steps alone (`partFields`). */
  sends: Record<string, string>;
  /** The Type's own, before the first Step. */
  allowance: number;
  steps: Steps | undefined;
  above: Above | undefined;
  note: string | undefined;
  close: () => void;
  check: FormCheck<TypeSettings> | undefined;
}) {
  const id = useId();
  const { fetcher, saving, invalid, errors } = useDialogForm(close, check);
  const next = useRef(steps?.list.length ?? 0);
  const [edited, setEdited] = useState<readonly Editing[]>(
    () =>
      steps?.list.map((step, key) => ({ ...stepValuesOf(step, unit), key })) ??
      [],
  );
  const [countFrom, setCountFrom] = useState<StepsCountFrom>(
    steps?.countFrom ?? defaultStepsCountFrom,
  );
  /** The Steps as they're sent: a key is the form's own. */
  const typed = {
    stepsCountFrom: countFrom,
    steps: JSON.stringify(edited, (field, value: unknown) =>
      field === "key" ? undefined : value,
    ),
  };
  const { form } = usePageForm({ saving, invalid, sends: typed });
  const scroll = useDialogScroll("max-h-[55vh] overflow-y-auto");
  // Whether it started again from amounts in another unit.
  const [afresh, setAfresh] = useState(false);
  // The keys in the order last sent, which the errors' places are in.
  const [sent, setSent] = useState<readonly number[]>([]);
  const elsewhere = Object.entries(errors).flatMap(([field, message]) =>
    message === undefined ||
    field.startsWith("steps.") ||
    // Said of the Allowance too where the first Step doesn't pass it.
    field === "allowance"
      ? []
      : [message],
  );
  const change = (key: number, to: Partial<StepValues>) =>
    setEdited((all) =>
      all.map((one) => (one.key === key ? { ...one, ...to } : one)),
    );
  const own = edited.map((one) => typedStepOf(one, unit));
  const differences =
    above &&
    stepDifferences(
      { unit, list: own },
      { unit: above.unit, list: above.steps?.list ?? [] },
    );
  /** Puts `list` in place of the Steps there are, its amounts blank if `blank`. */
  const replace = (list: readonly Step[], blank = false) => {
    setEdited(
      list.map((step) => ({
        ...stepValuesOf(step, unit),
        ...(blank && blankAllowance(unit)),
        key: next.current++,
      })),
    );
    setAfresh(blank);
  };
  /** Adds one a year after the last, or at 1 year. */
  const add = () => {
    const key = next.current++;
    setEdited((all) => [
      ...all,
      {
        ...stepValuesOf(
          { months: Math.max(0, ...all.map(monthsOf)) + 12, allowance: 0 },
          unit,
        ),
        ...blankAllowance(unit),
        key,
      },
    ]);
  };
  return (
    <form
      ref={form}
      // The action is the authority, its errors shown by each Step.
      noValidate
      aria-label={`${type.name}’s Steps`}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setSent(edited.map(({ key }) => key));
        void fetcher.submit(
          {
            ...sends,
            ...typed,
            intent: check ? "check-type" : "set-type",
            typeId: type.id,
          },
          { method: "post", ...(check && { action: check.action }) },
        );
      }}
    >
      {edited.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Saving with none sets none here
          {note ? ", whatever the layer above says" : ""}.
        </p>
      ) : (
        <ol
          aria-label="Steps"
          className={cn("-m-1 flex flex-col gap-2 p-1", scroll)}
        >
          {edited.map((one, index) => {
            const name = `Step ${index + 1}`;
            const error = errors[stepField(sent.indexOf(one.key))];
            const errorId = `${id}-${one.key}`;
            const invalid = error
              ? { "aria-invalid": true as const, "aria-describedby": errorId }
              : {};
            return (
              <li key={one.key} className="flex flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-1 text-sm">
                  <span className="text-muted-foreground">From</span>
                  <Input
                    {...invalid}
                    type="number"
                    aria-label={`${name}, years`}
                    min={0}
                    max={mostStepYears}
                    className="w-14"
                    value={one.years}
                    onChange={(event) =>
                      change(one.key, { years: event.target.value })
                    }
                  />
                  <span className="text-muted-foreground">years</span>
                  <Input
                    {...invalid}
                    type="number"
                    aria-label={`${name}, months`}
                    min={0}
                    max={11}
                    className="w-14"
                    value={one.months}
                    onChange={(event) =>
                      change(one.key, { months: event.target.value })
                    }
                  />
                  <span className="mr-1 text-muted-foreground">months</span>
                  <AmountInput
                    control={invalid}
                    name="allowance"
                    label={`${name}, Allowance`}
                    unit={unit}
                    typed={{
                      value: one.allowance,
                      minutes: one.allowanceMinutes ?? "",
                    }}
                    onChange={({ value, minutes }) =>
                      change(one.key, {
                        allowance: value,
                        ...(heldInMinutes(unit) && {
                          allowanceMinutes: minutes,
                        }),
                      })
                    }
                  />
                  {!heldInMinutes(unit) && (
                    <span className="text-muted-foreground">days</span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${name}`}
                    onClick={() =>
                      setEdited((all) =>
                        all.filter(({ key }) => key !== one.key),
                      )
                    }
                  >
                    <XMarkIcon className="size-4" />
                  </Button>
                  {differences?.steps[index]!.added && <AddedTag />}
                </div>
                {above && differences?.steps[index]!.was && (
                  <AboveGives
                    name={above.name}
                    was={[differences.steps[index]!.was]}
                  />
                )}
                {error && <FieldError id={errorId}>{error}</FieldError>}
              </li>
            );
          })}
        </ol>
      )}
      {above && differences && differences.leftOut.length > 0 && (
        <div className="flex flex-col gap-1 text-xs">
          <span id={`${id}-left-out`} className="font-medium">
            {atStart(possessive(above.name))} Steps left out
          </span>
          <ul aria-labelledby={`${id}-left-out`}>
            {differences.leftOut.map((step) => (
              <li key={step.months} className="text-muted-foreground">
                <s>{stepText(step, above.unit)}</s>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        onClick={add}
      >
        <PlusIcon aria-hidden className="size-4" />
        Add a Step
      </Button>
      <StepsRule
        allowance={allowance}
        unit={unit}
        replaces={edited.length > 0}
        onFill={(filled) => replace(filled)}
      />
      {edited.length > 0 && (
        <fieldset
          aria-labelledby={`${id}-count-from`}
          className="flex flex-col gap-1.5 text-sm"
        >
          <legend id={`${id}-count-from`} className="mb-1.5 font-medium">
            A Step reached partway through a Leave year counts
          </legend>
          {countFromChoices.map(([value, label]) => (
            <label key={value} className="flex items-center gap-2">
              <input
                type="radio"
                name="stepsCountFrom"
                value={value}
                className={tickClass}
                checked={countFrom === value}
                onChange={() => setCountFrom(value)}
              />
              {label}
            </label>
          ))}
          {countFrom === "next" && above?.steps?.countFrom === "reachedIn" && (
            <p className="text-xs font-medium text-amber-700">
              Later than {inText(above.name)}, where a Step counts for the whole
              of the Leave year it’s reached in. Allowed, but is it meant?
            </p>
          )}
        </fieldset>
      )}
      {above && (
        <LessThanNote
          name={above.name}
          less={stepsGiveLess(
            { unit, dayCount, allowance, list: own },
            { ...above, list: above.steps?.list ?? [] },
          )}
        />
      )}
      {afresh && (
        <p className="text-xs font-medium text-amber-700">
          Counted in {unitNames[unit].toLowerCase()} here, each amount is said
          afresh.
        </p>
      )}
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      {[...new Set(elsewhere)].map((message) => (
        <FormError key={message}>{message}</FormError>
      ))}
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {above?.steps && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              replace(above.steps!.list, above.unit !== unit);
              setCountFrom(above.steps!.countFrom);
            }}
          >
            Start again from {possessive(above.name)}
          </Button>
        )}
      </Buttons>
    </form>
  );
}
