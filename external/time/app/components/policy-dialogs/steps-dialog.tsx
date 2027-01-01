import { PlusIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@poc/ui/components/radio-group";
import { useInlineChecks } from "@poc/ui/hooks/use-inline-checks";
import { useId, useMemo, useRef, useState } from "react";

import type { DayCount } from "../../lib/day-counts";
import {
  type FormCheck,
  refusedAs,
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
import { checkPart } from "../../lib/policy-checks";
import { partFields, type Standing } from "../../lib/type-settings/parts";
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
  AmountInput,
  Buttons,
  FormDialog,
  FormError,
  StickyFoot,
  HiddenFields,
  LessThanNote,
} from "./dialog-parts";
import {
  givenOf,
  type NamedPolicy,
  standingOf,
  titleName,
} from "./dialog-values";
import { usePageForm } from "./page-form";
import { StepsRule } from "./steps-rule";
import { atStart, inText, possessive } from "../../lib/place-names";
import { heldInMinutes } from "../../lib/unit-facts";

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
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
          standing={standingOf(entry, above)}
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

type Editing = StepValues & { key: number };

interface Above {
  name: string;
  unit: LeaveYearUnit;
  dayCount: DayCount | undefined;
  allowance: number;
  steps: Steps | undefined;
}

const monthsOf = ({ years, months }: StepValues) =>
  (Number(years) || 0) * 12 + (Number(months) || 0);

const blankAllowance = (unit: LeaveYearUnit) => ({
  allowance: "",
  ...(heldInMinutes(unit) && { allowanceMinutes: "" }),
});

const typedStepOf = (one: Editing, unit: LeaveYearUnit): Step => ({
  months: monthsOf(one),
  allowance:
    givenOf(
      { value: one.allowance, minutes: one.allowanceMinutes ?? "" },
      unit,
    ) ?? Number.NaN,
});

const countFromChoices = [
  ["reachedIn", "For the whole of that Leave year"],
  ["next", "From the next Leave year"],
] as const satisfies readonly (readonly [StepsCountFrom, string])[];

const lineOf = (key: number) => `step-${key}`;

/** `errors` of Steps in the order of their `keys`, each by its line, wherever that has moved to. */
const byLine = (
  errors: Partial<Record<string, string>>,
  keys: readonly number[],
) =>
  Object.fromEntries(
    Object.entries(errors).map(([field, message]) => {
      const key = keys.find((_, index) => stepField(index) === field);
      return [key === undefined ? field : lineOf(key), message];
    }),
  ) as Record<string, string>;

function StepsForm({
  type,
  unit,
  dayCount,
  sends,
  standing,
  allowance,
  steps,
  above,
  note,
  close,
  check,
}: {
  type: Type;
  unit: LeaveYearUnit;
  dayCount: DayCount | undefined;
  sends: Record<string, string>;
  standing: Standing;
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
  // The keys in the order last sent, which the server's errors are in.
  const [sent, setSent] = useState<readonly number[]>([]);
  const server = useMemo(
    () =>
      invalid &&
      refusedAs({ ...invalid, errors: byLine(invalid.errors, sent) }),
    [invalid, sent],
  );
  const keys = edited.map(({ key }) => key);
  const checks = useInlineChecks<string>({
    fields: [...keys.map(lineOf), "stepsCountFrom"],
    idPrefix: "steps",
    check: (values) =>
      byLine(
        checkPart(type.id, "steps", { ...values, ...sends }, standing),
        keys,
      ),
    server,
  });
  const { form } = usePageForm({
    saving,
    invalid,
    toFix: checks.toFix,
    sends: typed,
  });
  // Whether it started again from amounts in another unit.
  const [afresh, setAfresh] = useState(false);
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
      {...checks.form}
      aria-label={`${type.name}’s Steps`}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        checks.form.onSubmit(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        setSent(keys);
        void fetcher.submit(
          {
            ...sends,
            ...typed,
            intent: check ? "check-type" : "set-type",
            typeId: type.id,
            name: type.name,
          },
          { method: "post", ...(check && { action: check.action }) },
        );
      }}
    >
      <HiddenFields fields={{ steps: typed.steps }} />
      {edited.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Saving with none sets none here
          {note ? ", whatever the layer above says" : ""}.
        </p>
      ) : (
        <ol
          aria-label="Steps"
          className="relative -m-1 flex flex-col gap-2 p-1"
        >
          {edited.map((one, index) => {
            const name = `Step ${index + 1}`;
            return (
              <li key={one.key} className="flex flex-col gap-0.5">
                <FormField
                  {...checks.field(lineOf(one.key))}
                  group
                  label={name}
                  hiddenLabel
                >
                  {({ "aria-labelledby": label, ...control }) => (
                    <div
                      role="group"
                      aria-labelledby={label}
                      className="flex flex-wrap items-center gap-1 text-sm"
                    >
                      <span className="text-muted-foreground">From</span>
                      <Input
                        {...control}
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
                        {...control}
                        id={`${control.id}-months`}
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
                        inGroup
                        control={{ ...control, id: `${control.id}-allowance` }}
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
                  )}
                </FormField>
                {above && differences?.steps[index]!.was && (
                  <AboveGives
                    name={above.name}
                    was={[differences.steps[index]!.was]}
                  />
                )}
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
        <div className="flex flex-col gap-1">
          <FormField
            {...checks.field("stepsCountFrom")}
            group
            label="A Step reached partway through a Leave year counts"
          >
            {(control) => (
              <RadioGroup
                {...control}
                name="stepsCountFrom"
                required
                value={countFrom}
                onValueChange={(from) => setCountFrom(from as StepsCountFrom)}
              >
                {countFromChoices.map(([value, label]) => (
                  <RadioGroupItem key={value} value={value}>
                    {label}
                  </RadioGroupItem>
                ))}
              </RadioGroup>
            )}
          </FormField>
          {countFrom === "next" && above?.steps?.countFrom === "reachedIn" && (
            <p className="text-xs font-medium text-warning-text">
              Later than {inText(above.name)}, where a Step counts for the whole
              of the Leave year it’s reached in. Allowed, but is it meant?
            </p>
          )}
        </div>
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
        <p className="text-xs font-medium text-warning-text">
          Counted in {unitNames[unit].toLowerCase()} here, each amount is said
          afresh.
        </p>
      )}
      <StickyFoot>
        {note && (
          <p className="text-xs font-medium text-warning-text">{note}</p>
        )}
        {[...new Set(elsewhere)].map((message) => (
          <FormError key={message}>{message}</FormError>
        ))}
        <Buttons
          saving={saving}
          label={check ? "Done" : "Save"}
          onCancel={close}
        >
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
      </StickyFoot>
    </form>
  );
}
