import { PlusIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import { useId, useRef, useState } from "react";

import { type FormCheck, useDialogForm } from "../../lib/dialog-form";
import type { Resolved } from "../../lib/effective-policy";
import {
  amountText,
  countsInHours,
  type DayUnit,
  type PolicyEntry,
  settingsValues,
  type Type,
  type TypeSettings,
} from "../../lib/policies";
import type { Steps } from "../../lib/steps";
import { stepField, type StepValues, stepValuesOf } from "../../lib/steps-form";
import { AmountInput, Buttons, FormDialog, FormError } from "./dialog-parts";
import { type NamedPolicy, titleName } from "./dialog-values";

/**
 * Sets the Steps of `type`, counted per Leave year, in `policy` (ADR 0105).
 * The list is part of the Type's whole set of settings, so saving sets all
 * of them here, copied from the layer above where the Policy sets none,
 * which it says. An empty list saves, overriding the layer above.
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
  const counting =
    settings?.counting.per === "leaveYear" ? settings.counting : undefined;
  const inherited = above && countsInHours(above.settings) ? "hours" : "days";
  const unit = counting?.unit ?? inherited;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name}’s Steps in ${titleName(policy)}`}
      description={
        counting &&
        `A Worker has ${amountText(counting.allowance, unit)} until the first Step. Each Step is the whole Allowance from that length of service on.`
      }
    >
      {open && settings && counting && (
        <StepsForm
          type={type}
          unit={unit}
          rest={settingsValues(settings, inherited)}
          steps={counting.steps}
          note={
            entry === undefined && above
              ? `Saving sets all of ${type.name}’s settings in ${titleName(policy)}, copied from ${above.from.name}: later changes there won’t reach it.`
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

/** The months of service typed, 0 for anything that isn't a number. */
const monthsOf = ({ years, months }: StepValues) =>
  (Number(years) || 0) * 12 + (Number(months) || 0);

/**
 * The form for a list of Steps, their Allowances in `unit`: a line each, in
 * any order, as saving puts them in order of service. It sends the Type's
 * other settings, `rest`, with it, set together; with `check`, checking
 * them for a Policy set up in one go, writing nothing.
 */
function StepsForm({
  type,
  unit,
  rest,
  steps,
  note,
  close,
  check,
}: {
  type: Type;
  unit: DayUnit;
  /** The fields of all the Type's settings, its Steps' replaced. */
  rest: Record<string, string>;
  steps: Steps | undefined;
  note: string | undefined;
  close: () => void;
  check: FormCheck<TypeSettings> | undefined;
}) {
  const id = useId();
  const { fetcher, saving, errors } = useDialogForm(close, check);
  const next = useRef(steps?.list.length ?? 0);
  const [edited, setEdited] = useState<readonly Editing[]>(
    () =>
      steps?.list.map((step, key) => ({ ...stepValuesOf(step, unit), key })) ??
      [],
  );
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
        allowance: "",
        ...(unit === "hours" && { allowanceMinutes: "" }),
        key,
      },
    ]);
  };
  return (
    <form
      // The action is the authority, its errors shown by each Step.
      noValidate
      aria-label={`${type.name}’s Steps`}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setSent(edited.map(({ key }) => key));
        void fetcher.submit(
          {
            ...rest,
            stepsCountFrom: steps?.countFrom ?? "reachedIn",
            steps: JSON.stringify(edited, (field, value: unknown) =>
              field === "key" ? undefined : value,
            ),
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
          className="-mx-1 flex max-h-[55vh] flex-col gap-2 overflow-y-auto px-1"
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
                    max={50}
                    className="w-16"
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
                    className="w-16"
                    value={one.months}
                    onChange={(event) =>
                      change(one.key, { months: event.target.value })
                    }
                  />
                  <span className="mr-2 text-muted-foreground">months</span>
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
                        ...(unit === "hours" && { allowanceMinutes: minutes }),
                      })
                    }
                  />
                  {unit === "days" && (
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
                </div>
                {error && (
                  <p
                    id={errorId}
                    className="text-xs font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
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
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      {[...new Set(elsewhere)].map((message) => (
        <FormError key={message}>{message}</FormError>
      ))}
      <Buttons
        saving={saving}
        label={check ? "Done" : "Save"}
        onCancel={close}
      />
    </form>
  );
}
