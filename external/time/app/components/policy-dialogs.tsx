import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState, type ReactNode } from "react";

import type {
  Resolved,
  ResolvedHolidays,
  ResolvedTimesheet,
} from "../lib/effective-policy";
import { arrivalLessThan, windowExampleText } from "../lib/arrivals";
import { standardDayMinutes } from "../lib/working-days";
import {
  byCounting,
  carryOverExample,
  carryOverExpiryMonths,
  entrySummary,
  familyDefaults,
  familyNames,
  families,
  holidaysText,
  timesheetText,
  standardDayEffect,
  mostBackdatingDays,
  monthNames,
  monthsText,
  noCarryOver,
  leaveYearText,
  mostBlocksLimit,
  mostWindowOpensWeeks,
  windowCloseUnits,
  type ArrivalSetting,
  protectedExpiryMonths,
  protectorField,
  protectorValues,
  settingsValues,
  type CarryOverRule,
  type CountingPer,
  type Family,
  type Holidays,
  type HolidaysKind,
  type LeaveYear,
  type PolicyEntry,
  type Protector,
  type Timesheet,
  type TimesheetState,
  type TypeSettings,
  type Type,
  type WindowCloseUnit,
  type WindowSetting,
  amountText,
  conversionText,
  convertedAmount,
  proRateExample,
  fullTimeWeekText,
  type FullTimeWeek,
  unitHints,
  unitNames,
  unitOf,
  countsInHours,
  inheritUnit,
  type DayUnit,
  type Unit,
} from "../lib/policies";
import { cn } from "@poc/ui/lib/utils";
import { tickClass, useDialogForm, type FormCheck } from "../lib/dialog-form";
import { durationText } from "../lib/timesheet";
import type { GridLayer } from "./policy-grid";

/** A refusal that belongs to no one field, above the form's buttons. */
export function FormError({ children }: { children?: string }) {
  return children ? (
    <p role="alert" className="text-sm font-medium text-destructive">
      {children}
    </p>
  ) : null;
}

/** A dialog of one of the Policy page's forms. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Scrolls when taller than the screen, as an Adjustment's is with a
          line for each Protected part of a Carry-over. */}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && (
            <DialogDescription className="text-[13px]">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Save and Cancel, at the foot of a dialog's form. */
export function Buttons({
  saving,
  label = "Save",
  onCancel,
  children,
}: {
  saving: boolean;
  label?: string;
  onCancel: () => void;
  children?: ReactNode;
}) {
  return (
    <DialogFooter className="sm:justify-between">
      <div className="flex gap-2">{children}</div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {label}
        </Button>
      </div>
    </DialogFooter>
  );
}

/**
 * Adds a Type, with its name and Family, or renames `type`, whose Family
 * never changes. Neither offers it anywhere new.
 */
export function TypeNameDialog({
  type,
  open,
  onOpenChange,
}: {
  /** The Type to rename; none to add one. */
  type?: Type;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={type ? `Rename ${type.name}` : "Add a Type"}
      description={
        type
          ? `It stays in ${familyNames[type.family]}: a Type’s Family never changes.`
          : "No Policy offers it until one sets it. Its Family can’t change later."
      }
    >
      {open && <TypeNameForm type={type} close={close} />}
    </FormDialog>
  );
}

function TypeNameForm({ type, close }: { type?: Type; close: () => void }) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [family, setFamily] = useState<Family>(
    (values?.family as Family | undefined) ?? "leave",
  );
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label={type ? `Rename ${type.name}` : "Add a Type"}
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={type ? "rename-type" : "add-type"}
      />
      {type && <input type="hidden" name="typeId" value={type.id} />}
      <FormField
        name="typeName"
        id={`${id}-name`}
        label="Name"
        hint="Unique across every Type, Archived ones too"
        error={errors.typeName}
      >
        {(control) => (
          <Input
            {...control}
            name="typeName"
            defaultValue={values?.typeName ?? type?.name ?? ""}
            autoComplete="off"
          />
        )}
      </FormField>
      {!type && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Family</legend>
          <div className="flex gap-4">
            {families.map((option) => (
              <label key={option} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="family"
                  value={option}
                  className={tickClass}
                  checked={family === option}
                  onChange={() => setFamily(option)}
                />
                {familyNames[option]}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {family === "leave"
              ? "Planned and asked for. A Policy starts it needing approval, with no backdating, counted."
              : "Reported, not planned. A Policy starts it needing no approval, backdated without limit, not counted. Workers don’t see each other’s."}
          </p>
          {errors.family && (
            <p className="text-xs font-medium text-destructive">
              {errors.family}
            </p>
          )}
        </fieldset>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={type ? "Save" : "Add"} onCancel={close} />
    </fetcher.Form>
  );
}

/** The Policy a dialog writes to, named. */
type NamedPolicy = GridLayer;

/** A Policy's name as a dialog's title says it: "the Default Policy", "Netherlands". */
const titleName = (policy: NamedPolicy) =>
  policy.country === null ? "the Default Policy" : policy.name;

/**
 * Sets all of `type`'s settings in `policy` together: approval in
 * advance, backdating and whether it counts, with its Allowance. It starts
 * from what the Policy sets, or else what the layer above gives, or else
 * the Type's Family's settings, and says what the layer above gives. A Type
 * the Policy lists can be handed back to the layer above (in the Default,
 * no longer offered); a Country Policy can withdraw one the layer above
 * offers.
 */
export function TypeSettingsDialog({
  type,
  policy,
  entry,
  above,
  typeName,
  open,
  onOpenChange,
  check,
  standardDay = standardDayMinutes,
  fullTimeWeek = null,
}: {
  type: Type;
  policy: NamedPolicy;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  /** Each Type's name, by its id. */
  typeName: (typeId: string) => string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<TypeSettings>;
  /**
   * The Policy's Standard day, in minutes, which amounts in another unit
   * are converted at to suggest them.
   */
  standardDay?: number;
  /**
   * The Full-time week the Policy's stack sets, or `null` for the Working
   * week × Standard day, which its pro-rating example is worked against.
   */
  fullTimeWeek?: FullTimeWeek | null;
}) {
  const close = () => onOpenChange(false);
  const isDefault = policy.country === null;
  const gives = above && entrySummary(above.settings, typeName);
  const description = isDefault
    ? entry === undefined
      ? `Not offered yet: it starts from ${familyNames[type.family]}’s settings. Saving offers it to every Worker no other Policy withdraws it from.`
      : "Setting it replaces all of its settings. Applies from now on, to new requests only."
    : `${
        above
          ? `${above.from.name} gives: ${gives!.charAt(0).toLowerCase()}${gives!.slice(1)}.`
          : "Not offered by the layers above: setting it here adds it."
      } Setting it here replaces all of its settings. Applies from now on, to new requests only.`;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name} in ${titleName(policy)}`}
      description={description}
    >
      {open && (
        <TypeSettingsForm
          type={type}
          policy={policy}
          entry={entry}
          above={above}
          close={close}
          check={check}
          standardDay={standardDay}
          fullTimeWeek={fullTimeWeek}
        />
      )}
    </FormDialog>
  );
}

/** Whether `entry` sets its Type counting per Leave year. */
const countsPerYear = (entry: PolicyEntry) =>
  entry !== "withdrawn" &&
  byCounting(entry.counting, {
    none: () => false,
    leaveYear: () => true,
    arrival: () => false,
  });

/** The protecting Types' fields among a form's `values`. */
const sentProtectors = (values: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(values).filter(([field]) =>
      field.startsWith(protectorField("")),
    ),
  );

/** What the button that hands a Type back to the layer above says. */
function handBackLabel(
  policy: NamedPolicy,
  entry: PolicyEntry,
  above: Resolved<NamedPolicy> | undefined,
) {
  if (policy.country === null) return "Stop offering";
  if (above) return `Use ${above.from.name}`;
  return entry === "withdrawn" ? "Stop withdrawing" : "Stop offering here";
}

/** The ways a Type may count, as the dialog offers them, with a hint each. */
const countingChoices = [
  ["none", "Doesn’t count", "No limit, nothing to keep count of"],
  ["leaveYear", "Per Leave year", "An Allowance that starts again each year"],
  ["arrival", "Per Arrival", "An Allowance for each birth or placement"],
] as const satisfies readonly (readonly [CountingPer, string, string])[];

/**
 * The form inside `TypeSettingsDialog`, or, with `check`, checking its
 * fields for a Policy set up in one go, writing nothing, with no hand
 * back or withdraw.
 */
function TypeSettingsForm({
  type,
  policy,
  entry,
  above,
  close,
  check,
  standardDay,
  fullTimeWeek,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  close: () => void;
  check?: FormCheck<TypeSettings>;
  standardDay: number;
  fullTimeWeek: FullTimeWeek | null;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close, check);
  const initial =
    entry && entry !== "withdrawn"
      ? entry
      : (above?.settings ?? familyDefaults[type.family]);
  const withdraws =
    policy.country !== null &&
    policy.accountId === null &&
    above !== undefined &&
    entry !== "withdrawn";
  const [backdating, setBackdating] = useState(
    values?.backdating ??
      (typeof initial.backdating === "number" ? "days" : initial.backdating),
  );
  const perYear = byCounting(initial.counting, {
    none: () => undefined,
    leaveYear: (counting) => counting,
    arrival: () => undefined,
  });
  const perArrival = byCounting(initial.counting, {
    none: () => undefined,
    leaveYear: () => undefined,
    arrival: (counting) => counting,
  });
  const [counts, setCounts] = useState<CountingPer>(
    (values?.counts as CountingPer | undefined) ?? initial.counting.per,
  );
  const approval = values ? values.approval !== undefined : initial.approval;
  const days =
    values?.backdatingDays ??
    (typeof initial.backdating === "number" ? String(initial.backdating) : "7");
  // A Policy below the Default may leave the unit to the layers above,
  // its amounts then in the one they come to; one set up in one go says
  // its own.
  const inheritable = policy.country !== null && !check;
  const inherited: DayUnit =
    above && countsInHours(above.settings) ? "hours" : "days";
  const ownInherits =
    entry !== undefined &&
    entry !== "withdrawn" &&
    entry.counting.per !== "arrival" &&
    entry.counting.unit == null;
  /** The unit the Policy's own amounts, or the layer above's, are in. */
  const ownUnit = ownInherits ? inherited : unitOf(initial);
  const [inherits, setInherits] = useState(
    values
      ? values.unit === inheritUnit
      : inheritable &&
          initial.counting.per !== "arrival" &&
          (ownInherits || entry === undefined || entry === "withdrawn"),
  );
  const [unit, setUnit] = useState<Unit>(
    values?.unit === inheritUnit
      ? ((values.inheritedUnit as DayUnit | undefined) ?? inherited)
      : ((values?.unit as Unit | undefined) ?? ownUnit),
  );
  const abovePerYear =
    above &&
    byCounting(above.settings.counting, {
      none: () => undefined,
      leaveYear: (counting) => counting,
      arrival: () => undefined,
    });
  const aboveArrival =
    above &&
    byCounting(above.settings.counting, {
      none: () => undefined,
      leaveYear: () => undefined,
      arrival: (counting) => counting,
    });
  /**
   * What a Leave year's amounts start as in `inUnit`: what the Policy
   * sets, or the layer above's, where either is in it; blank otherwise, as
   * an amount is never carried across units.
   */
  const perYearIn = (inUnit: Unit) =>
    perYear && ownUnit === inUnit
      ? perYear
      : abovePerYear && unitOf(above!.settings) === inUnit
        ? abovePerYear
        : undefined;
  /** As `perYearIn`, for a Type counted per Arrival, and whether it's blank. */
  const arrivalIn = (
    inUnit: Unit,
  ): { setting: ArrivalSetting; blank: boolean } => {
    const from =
      perArrival?.unit === inUnit
        ? perArrival
        : aboveArrival?.unit === inUnit
          ? aboveArrival
          : freshArrival.unit === inUnit && !perArrival && !aboveArrival
            ? freshArrival
            : undefined;
    return from
      ? { setting: from, blank: false }
      : {
          setting: {
            ...(perArrival ?? aboveArrival ?? freshArrival),
            unit: inUnit,
            allowance: null,
            allowanceForSeveral: null,
          },
          blank: true,
        };
  };
  const [allowance, setAllowance] = useState<Typed>(
    values
      ? {
          value: values.allowance ?? "",
          minutes: values.allowanceMinutes ?? "",
        }
      : typedOf(perYear?.allowance ?? 0, unit),
  );
  /**
   * Changes the unit, or with `inheriting` leaves it to the layers above,
   * its amounts starting afresh in it (`perYearIn`).
   */
  const changeUnit = (next: Unit, inheriting = false) => {
    setInherits(inheriting);
    setUnit(next);
    setAllowance(typedOf(perYearIn(next)?.allowance, next));
  };
  const changeCounts = (next: CountingPer) => {
    setCounts(next);
    if (next === "arrival" && counts !== "arrival") {
      setInherits(false);
      setUnit((perArrival ?? aboveArrival ?? freshArrival).unit);
    } else if (next !== "arrival" && unit === "weeks") {
      changeUnit("days");
    }
  };
  // Where the layers above count it the same way in another unit, or with
  // none above, the Policy itself until now, its amounts are said afresh,
  // in an amber box, with suggestions.
  const reference = above
    ? { settings: above.settings, unit: unitOf(above.settings) }
    : entry !== undefined && entry !== "withdrawn"
      ? { settings: entry, unit: ownUnit }
      : undefined;
  const referencePerYear =
    reference &&
    byCounting(reference.settings.counting, {
      none: () => undefined,
      leaveYear: (counting) => counting,
      arrival: () => undefined,
    });
  const referenceArrival =
    reference &&
    byCounting(reference.settings.counting, {
      none: () => undefined,
      leaveYear: () => undefined,
      arrival: (counting) => counting,
    });
  const aboveAmounts =
    counts === "leaveYear"
      ? referencePerYear
      : counts === "arrival"
        ? referenceArrival
        : undefined;
  const aboveUnit = reference?.unit;
  const restating =
    aboveAmounts !== undefined && aboveUnit !== undefined && aboveUnit !== unit;
  const suggest = (amount: number | null | undefined) =>
    restating && amount !== null && amount !== undefined
      ? {
          amount: convertedAmount(amount, aboveUnit, unit, standardDay),
          note: conversionText(amount, aboveUnit, unit, standardDay),
        }
      : undefined;
  const allowanceSuggestion = suggest(aboveAmounts?.allowance);
  const [proRate, setProRate] = useState(
    values
      ? values.proRate !== undefined
      : (perYear ?? abovePerYear)?.proRate !== false,
  );
  const legend = `${id}-counts`;
  const unitLegend = `${id}-unit`;

  return (
    <fetcher.Form
      method="post"
      action={check?.action}
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label={`${type.name}’s settings`}
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-type" : "set-type"}
      />
      <input type="hidden" name="typeId" value={type.id} />
      <div className="-mx-1 flex max-h-[60vh] flex-col gap-4 overflow-y-auto px-1">
        {counts !== "arrival" && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="approval"
              className={tickClass}
              defaultChecked={approval}
            />
            Needs approval in advance
          </label>
        )}
        <fieldset aria-labelledby={legend} className="flex flex-col gap-1.5">
          <legend id={legend} className="mb-1.5 text-sm font-medium">
            Counts
          </legend>
          {countingChoices.map(([value, label, hint]) => (
            <label key={value} className="flex items-center gap-2">
              <input
                type="radio"
                name="counts"
                value={value}
                className={tickClass}
                checked={counts === value}
                onChange={() => changeCounts(value)}
              />
              {label}
              <span className="text-xs text-muted-foreground">{hint}</span>
            </label>
          ))}
        </fieldset>
        <fieldset
          aria-labelledby={unitLegend}
          className="flex flex-col gap-1.5"
        >
          <legend id={unitLegend} className="mb-1.5 text-sm font-medium">
            Counted in
          </legend>
          {inheritable && counts !== "arrival" && (
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="unit"
                value={inheritUnit}
                className={tickClass}
                checked={inherits}
                onChange={() => changeUnit(inherited, true)}
              />
              As the layers above: {unitNames[inherited]}
              <span className="text-xs text-muted-foreground">
                Left to them, days where they say none
              </span>
            </label>
          )}
          {inherits && counts !== "arrival" && (
            <input type="hidden" name="inheritedUnit" value={inherited} />
          )}
          {(counts === "arrival"
            ? (["days", "hours", "weeks"] as const)
            : (["days", "hours"] as const)
          ).map((value) => (
            <label key={value} className="flex items-center gap-2">
              <input
                type="radio"
                name="unit"
                value={value}
                className={tickClass}
                checked={unit === value && !(inherits && counts !== "arrival")}
                onChange={() => changeUnit(value)}
              />
              {unitNames[value]}
              <span className="text-xs text-muted-foreground">
                {unitHints[value]}
              </span>
            </label>
          ))}
          {errors.unit && (
            <p className="text-xs font-medium text-destructive">
              {errors.unit}
            </p>
          )}
        </fieldset>
        {/* Backdating and its days share a line, each a
            FormField, so their labels, controls and hints line up. */}
        {counts !== "arrival" && (
          <div className="flex flex-wrap items-start gap-3">
            <FormField
              name="backdating"
              id={`${id}-backdating`}
              label="Backdating"
              error={errors.backdating}
            >
              {(control) => (
                <>
                  <input type="hidden" name="backdating" value={backdating} />
                  <Select value={backdating} onValueChange={setBackdating}>
                    <SelectTrigger
                      id={control.id}
                      aria-describedby={control["aria-describedby"]}
                      aria-invalid={control["aria-invalid"]}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not allowed</SelectItem>
                      <SelectItem value="days">
                        Allowed up to some days
                      </SelectItem>
                      <SelectItem value="unlimited">
                        Allowed, with no limit
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </>
              )}
            </FormField>
            {backdating === "days" && (
              <div className="w-24">
                <FormField
                  name="backdatingDays"
                  id={`${id}-days`}
                  label="Days back"
                  hint={`1 to ${mostBackdatingDays}`}
                  error={errors.backdatingDays}
                >
                  {(control) => (
                    <Input
                      {...control}
                      name="backdatingDays"
                      type="number"
                      min={1}
                      max={mostBackdatingDays}
                      className="w-24"
                      defaultValue={days}
                    />
                  )}
                </FormField>
              </div>
            )}
          </div>
        )}
        {counts !== "none" && (
          <div
            data-testid={restating ? "restating" : undefined}
            className={cn(
              "flex flex-col gap-4",
              restating &&
                "rounded-md border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950/30",
            )}
          >
            {restating && aboveAmounts && (
              <p className="text-sm">
                {above ? `${above.from.name} gives` : "Now it gives"}{" "}
                {referencePerYear && counts === "leaveYear"
                  ? `${amountText(referencePerYear.allowance, aboveUnit)} a year, ${
                      referencePerYear.carryOver.cap === null
                        ? "carrying nothing over"
                        : `carrying over up to ${amountText(referencePerYear.carryOver.cap, aboveUnit)}`
                    }`
                  : referenceArrival!.allowance === null
                    ? "no limit but the Window"
                    : `${amountText(referenceArrival!.allowance, aboveUnit)} an Arrival`}
                . Counted in {unit},{" "}
                {above ? "this Policy says its own " : "it says its "}
                {counts === "leaveYear"
                  ? "Allowance and Carry-over cap"
                  : "Allowance"}
                {above ? "" : " afresh"}.
              </p>
            )}
            {counts === "leaveYear" && (
              <>
                <div className="flex flex-col gap-1">
                  <FormField
                    name="allowance"
                    id={`${id}-allowance`}
                    label="Allowance"
                    hint={
                      unit === "hours"
                        ? "Hours and minutes a Leave year; 0 for none"
                        : "Days a Leave year, in half days; 0 for none"
                    }
                    error={errors.allowance}
                  >
                    {(control) => (
                      <AmountInput
                        control={control}
                        name="allowance"
                        label="Allowance"
                        unit={unit}
                        typed={allowance}
                        onChange={setAllowance}
                      />
                    )}
                  </FormField>
                  {allowanceSuggestion && (
                    <Suggestion
                      unit={unit}
                      suggestion={allowanceSuggestion}
                      onUse={(amount) => setAllowance(typedOf(amount, unit))}
                    />
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <input type="hidden" name="proRateShown" value="on" />
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="proRate"
                      className={tickClass}
                      checked={proRate}
                      onChange={(event) => setProRate(event.target.checked)}
                    />
                    Pro-rate by Working pattern
                  </label>
                  <p className="pl-6 text-xs text-muted-foreground">
                    {proRateExample({
                      proRate,
                      allowance: Number.isFinite(amountOf(allowance, unit))
                        ? amountOf(allowance, unit)
                        : undefined,
                      unit: unit === "hours" ? "hours" : "days",
                      fullTimeWeek,
                      standardDay,
                    })}
                  </p>
                </div>
                <CarryOverFields
                  key={unit}
                  initial={
                    perYearIn(unit)?.carryOver ?? {
                      ...(perYear?.carryOver ?? noCarryOver),
                      cap: null,
                    }
                  }
                  blankCap={
                    perYearIn(unit) === undefined &&
                    (perYear ?? abovePerYear)?.carryOver.cap != null
                  }
                  values={values}
                  errors={errors}
                  allowance={amountOf(allowance, unit)}
                  unit={unit === "hours" ? "hours" : "days"}
                  suggestion={suggest(referencePerYear?.carryOver.cap)}
                />
              </>
            )}
            {counts === "arrival" && (
              <ArrivalFields
                key={unit}
                unit={unit}
                initial={arrivalIn(unit).setting}
                blank={arrivalIn(unit).blank}
                values={values}
                errors={errors}
                suggestion={allowanceSuggestion}
                above={
                  aboveArrival && above && !restating
                    ? { name: above.from.name, setting: aboveArrival }
                    : undefined
                }
              />
            )}
          </div>
        )}
        {counts === "arrival" && errors.backdating && (
          <p className="text-xs font-medium text-destructive">
            {errors.backdating}
          </p>
        )}
      </div>
      {/* Its Protected days, set in their own dialog, kept as they are. */}
      {Object.entries(
        values
          ? sentProtectors(values)
          : protectorValues(perYear?.carryOver.protectedBy ?? []),
      ).map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      {!check && entry !== undefined && countsPerYear(entry) && (
        <p className="text-xs text-muted-foreground">
          “{handBackLabel(policy, entry, above)}” drops all of {type.name}’s
          settings here, its Protected days too.
        </p>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {!check && entry !== undefined && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-type", typeId: type.id },
                { method: "post" },
              )
            }
          >
            {handBackLabel(policy, entry, above)}
          </Button>
        )}
        {!check && withdraws && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "withdraw-type", typeId: type.id },
                { method: "post" },
              )
            }
          >
            Withdraw in {policy.name}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}

/** An amount as typed: its number, and in hours the minutes beside it. */
interface Typed {
  value: string;
  minutes: string;
}

/** `amount` in `unit` as typed, blank for none. */
const typedOf = (amount: number | null | undefined, unit: Unit): Typed =>
  amount === null || amount === undefined
    ? { value: "", minutes: "" }
    : unit === "hours"
      ? { value: String(Math.floor(amount / 60)), minutes: String(amount % 60) }
      : { value: String(amount), minutes: "" };

/** What `typed` comes to in `unit`, in minutes in hours; `NaN` if it isn't one. */
const amountOf = ({ value, minutes }: Typed, unit: Unit) =>
  unit === "hours"
    ? Number(value || 0) * 60 + Number(minutes || 0)
    : value.trim() === ""
      ? Number.NaN
      : Number(value);

/**
 * An amount typed in `unit`, named `name`: in hours, whole hours in it and
 * the minutes in `<name>Minutes`, each its own box; else one box, whole
 * weeks or days in halves.
 */
function AmountInput({
  control,
  name,
  label,
  unit,
  typed,
  onChange,
}: {
  control?: Partial<FieldControl>;
  name: string;
  label: string;
  unit: Unit;
  typed: Typed;
  onChange: (typed: Typed) => void;
}) {
  if (unit !== "hours") {
    return (
      <Input
        {...control}
        name={name}
        type="number"
        {...(!control?.id && { "aria-label": label })}
        min={0}
        step={unit === "weeks" ? 1 : 0.5}
        className="w-24"
        value={typed.value}
        onChange={(event) => onChange({ ...typed, value: event.target.value })}
      />
    );
  }
  return (
    <span className="flex items-center gap-1">
      <Input
        {...control}
        name={name}
        type="number"
        aria-label={`${label}, hours`}
        min={0}
        className="w-20"
        value={typed.value}
        onChange={(event) => onChange({ ...typed, value: event.target.value })}
      />
      <span className="text-sm text-muted-foreground">h</span>
      <Input
        name={`${name}Minutes`}
        type="number"
        aria-label={`${label}, minutes`}
        aria-invalid={control?.["aria-invalid"]}
        min={0}
        max={59}
        className="w-16"
        value={typed.minutes}
        onChange={(event) =>
          onChange({ ...typed, minutes: event.target.value })
        }
      />
      <span className="text-sm text-muted-foreground">m</span>
    </span>
  );
}

/**
 * The one-click suggestion of an amount converted from the layer above's:
 * "Use 187h 30m (25 days × 7h 30m)", or without its working, "Use 37h 30m".
 */
function Suggestion({
  unit,
  suggestion,
  onUse,
  withNote = true,
}: {
  unit: Unit;
  suggestion: { amount: number; note: string };
  onUse: (amount: number) => void;
  withNote?: boolean;
}) {
  return (
    <button
      type="button"
      className="self-start text-left text-xs underline"
      onClick={() => onUse(suggestion.amount)}
    >
      Use {amountText(suggestion.amount, unit)}
      {withNote && ` (${suggestion.note})`}
    </button>
  );
}

/**
 * Where a per-Arrival setting starts when a Type first counts per Arrival:
 * 12 weeks, from the day to a year after, any number of Blocks.
 */
const freshArrival: ArrivalSetting = {
  unit: "weeks",
  allowance: 12,
  allowanceForSeveral: null,
  window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
  mostBlocks: null,
};

/** The names a Window's close is counted in, as the dialog offers them. */
const windowCloseUnitNames = {
  weeks: "weeks",
  months: "months",
  years: "years",
} as const satisfies Record<WindowCloseUnit, string>;

/** A number typed, or `null` when it isn't one. */
const typed = (value: string) =>
  value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : null;

/**
 * The settings of a Type counted per Arrival (ADR 0083, 0084): its unit,
 * its Allowance or no limit but the Window, optionally another for two or
 * more children, its Window, with an example in dates, and optionally the
 * most Blocks. Where the layer above counts it per Arrival too and this
 * gives less, a note says how, never a refusal.
 */
function ArrivalFields({
  unit,
  initial,
  values,
  errors,
  above,
  suggestion,
  blank = false,
}: {
  /** The unit it's counted in, chosen above it. */
  unit: Unit;
  /** Whether its Allowances start blank, to be said in `unit`. */
  blank?: boolean;
  initial: ArrivalSetting;
  /** What was typed, when the action refused it. */
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
  /** The layer above's per-Arrival setting, and its name, if it has one. */
  above: { name: string; setting: ArrivalSetting } | undefined;
  /** The Allowance converted from the layer above's, where it's in another unit. */
  suggestion?: { amount: number; note: string };
}) {
  const id = useId();
  const typedValues = (field: string): Typed | undefined =>
    values && {
      value: values[field] ?? "",
      minutes: values[`${field}Minutes`] ?? "",
    };
  const [noLimit, setNoLimit] = useState(
    values
      ? values.noLimit !== undefined
      : !blank && initial.allowance === null,
  );
  const fresh = unit === "hours" ? null : 12;
  const [allowance, setAllowance] = useState<Typed>(
    typedValues("arrivalAllowance") ??
      typedOf(blank ? null : (initial.allowance ?? fresh), unit),
  );
  const [several, setSeveral] = useState(
    values
      ? values.several !== undefined
      : initial.allowanceForSeveral !== null,
  );
  const [forSeveral, setForSeveral] = useState<Typed>(
    typedValues("arrivalAllowanceForSeveral") ??
      typedOf(
        blank
          ? null
          : (initial.allowanceForSeveral ?? initial.allowance ?? fresh),
        unit,
      ),
  );
  const amountTyped = (typed: Typed) => {
    const amount = amountOf(typed, unit);
    return Number.isFinite(amount) ? amount : null;
  };
  const [opens, setOpens] = useState(
    values?.windowOpensWeeks ?? String(initial.window.opensWeeksBefore),
  );
  const [closes, setCloses] = useState(
    values?.windowCloses ?? String(initial.window.closes.count),
  );
  const [closesUnit, setClosesUnit] = useState<WindowCloseUnit>(
    (values?.windowClosesUnit as WindowCloseUnit | undefined) ??
      initial.window.closes.unit,
  );
  const [blocksLimited, setBlocksLimited] = useState(
    values ? values.blocksLimited !== undefined : initial.mostBlocks !== null,
  );
  const [blocks, setBlocks] = useState(
    values?.mostBlocks ?? String(initial.mostBlocks ?? 1),
  );

  const windowSet: WindowSetting | undefined =
    typed(closes) !== null && typed(closes)! >= 1
      ? {
          opensWeeksBefore: Math.max(typed(opens) ?? 0, 0),
          closes: { count: typed(closes)!, unit: closesUnit },
        }
      : undefined;
  const less =
    above && windowSet
      ? arrivalLessThan(
          {
            unit,
            allowance: noLimit ? null : amountTyped(allowance),
            allowanceForSeveral:
              noLimit || !several ? null : amountTyped(forSeveral),
            window: windowSet,
            mostBlocks: blocksLimited ? typed(blocks) : null,
          },
          above.setting,
        )
      : [];
  const tick = (
    name: string,
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
    height = "h-9",
  ) => (
    <label className={`flex ${height} items-center gap-2`}>
      <input
        type="checkbox"
        name={name}
        className={tickClass}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );

  return (
    <>
      <div className="flex flex-wrap items-start gap-3">
        {!noLimit && (
          <div className="flex flex-col gap-1">
            <FormField
              name="arrivalAllowance"
              id={`${id}-allowance`}
              label="Allowance"
              hint={
                unit === "weeks"
                  ? "Whole weeks; 0 for none"
                  : unit === "hours"
                    ? "Hours and minutes; 0 for none"
                    : "In half days; 0 for none"
              }
              error={errors.arrivalAllowance}
            >
              {(control) => (
                <AmountInput
                  control={control}
                  name="arrivalAllowance"
                  label="Allowance"
                  unit={unit}
                  typed={allowance}
                  onChange={setAllowance}
                />
              )}
            </FormField>
            {suggestion && (
              <Suggestion
                unit={unit}
                suggestion={suggestion}
                onUse={(amount) => setAllowance(typedOf(amount, unit))}
              />
            )}
          </div>
        )}
      </div>
      {/* The two ticks sit close, as one choice about the Allowance. */}
      <div className="-mt-2 flex flex-col">
        {tick("noLimit", "No limit but the Window", noLimit, setNoLimit, "h-7")}
        {!noLimit && (
          <div className="flex flex-wrap items-start gap-3">
            {tick(
              "several",
              "A different Allowance for two or more children",
              several,
              setSeveral,
            )}
            {several && (
              <div className="flex flex-col gap-1">
                <AmountInput
                  control={
                    errors.arrivalAllowanceForSeveral
                      ? { "aria-invalid": true }
                      : undefined
                  }
                  name="arrivalAllowanceForSeveral"
                  label="Allowance for two or more children"
                  unit={unit}
                  typed={forSeveral}
                  onChange={setForSeveral}
                />
                {errors.arrivalAllowanceForSeveral && (
                  <p className="text-xs font-medium text-destructive">
                    {errors.arrivalAllowanceForSeveral}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {/* The Window's open and close, side by side in two columns. */}
      <div className="grid grid-cols-2 items-start gap-4">
        <FormField
          name="windowOpensWeeks"
          id={`${id}-opens`}
          label="Window opens"
          hint="Weeks before the date; 0 for the day"
          error={errors.windowOpensWeeks}
        >
          {(control) => (
            <Input
              {...control}
              name="windowOpensWeeks"
              type="number"
              min={0}
              max={mostWindowOpensWeeks}
              className="w-24"
              value={opens}
              onChange={(event) => setOpens(event.target.value)}
            />
          )}
        </FormField>
        <FormField
          name="windowCloses"
          id={`${id}-closes`}
          label="Window closes"
          hint="After the date, at most 18 years"
          error={errors.windowCloses}
        >
          {(control) => (
            <div className="flex items-center gap-2">
              <Input
                {...control}
                name="windowCloses"
                type="number"
                min={1}
                className="w-16"
                value={closes}
                onChange={(event) => setCloses(event.target.value)}
              />
              <input type="hidden" name="windowClosesUnit" value={closesUnit} />
              <Select
                value={closesUnit}
                onValueChange={(next) => setClosesUnit(next as WindowCloseUnit)}
              >
                <SelectTrigger aria-label="Window closes in" className="w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {windowCloseUnits.map((value) => (
                    <SelectItem key={value} value={value}>
                      {windowCloseUnitNames[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-sm">after</span>
            </div>
          )}
        </FormField>
      </div>
      {windowSet && (
        <p className="text-xs text-muted-foreground">
          {windowExampleText(windowSet)} Days outside it are refused.
        </p>
      )}
      <div className="flex flex-wrap items-start gap-3">
        {tick(
          "blocksLimited",
          "Warn past a number of Blocks",
          blocksLimited,
          setBlocksLimited,
        )}
        {blocksLimited && (
          <div className="flex flex-col gap-1">
            <Input
              name="mostBlocks"
              type="number"
              aria-label="Most Blocks"
              aria-invalid={errors.mostBlocks ? true : undefined}
              min={1}
              max={mostBlocksLimit}
              className="w-24"
              value={blocks}
              onChange={(event) => setBlocks(event.target.value)}
            />
            {errors.mostBlocks && (
              <p className="text-xs font-medium text-destructive">
                {errors.mostBlocks}
              </p>
            )}
          </div>
        )}
      </div>
      {less.length > 0 && above && (
        <p className="text-xs font-medium text-amber-700">
          Less than {above.name} gives: {less.join("; ")}. Allowed, but is it
          meant?
        </p>
      )}
    </>
  );
}

/**
 * The Carry-over section of a Type's settings, shown while it counts: the
 * most days that carry over, or none, how long they last, only with a cap,
 * and whether a deficit carries over, with a sentence saying what the rule
 * does. A cap above the `allowance` draws a note, never a refusal.
 */
function CarryOverFields({
  initial,
  values,
  errors,
  allowance,
  unit,
  blankCap = false,
  suggestion,
}: {
  initial: CarryOverRule;
  /** What was typed, when the action refused it. */
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
  /** The Allowance typed, in `unit`. */
  allowance: number;
  unit: DayUnit;
  /** Whether it carries over with its cap blank, to be said in `unit`. */
  blankCap?: boolean;
  /** The cap converted from the layer above's, where it's in another unit. */
  suggestion?: { amount: number; note: string };
}) {
  const id = useId();
  const hours = unit === "hours";
  const [carries, setCarries] = useState(
    values
      ? values.carriesOver !== undefined
      : blankCap || initial.cap !== null,
  );
  const [typedCap, setTypedCap] = useState<Typed>(
    values
      ? {
          value: values.carryOverCap ?? "",
          minutes: values.carryOverCapMinutes ?? "",
        }
      : blankCap
        ? typedOf(null, unit)
        : typedOf(initial.cap ?? (hours ? 5 * 60 : 5), unit),
  );
  const [expiry, setExpiry] = useState(
    values?.carryOverExpiry ??
      (initial.expiryMonths === null ? "never" : String(initial.expiryMonths)),
  );
  const [deficit, setDeficit] = useState(
    values ? values.deficitCarries !== undefined : initial.deficitCarries,
  );
  const capDays = amountOf(typedCap, unit);
  const capShown =
    (typedCap.value.trim() !== "" || typedCap.minutes.trim() !== "") &&
    Number.isFinite(capDays);
  const rule: CarryOverRule = {
    cap: carries && capShown ? capDays : null,
    expiryMonths: carries && expiry !== "never" ? Number(expiry) : null,
    deficitCarries: deficit,
    protectedBy: initial.protectedBy,
  };
  const legend = `${id}-legend`;
  return (
    <fieldset aria-labelledby={legend} className="flex flex-col gap-3">
      <legend id={legend} className="mb-1 text-sm font-medium">
        Carry-over
      </legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="carriesOver"
          className={tickClass}
          checked={carries}
          onChange={(event) => setCarries(event.target.checked)}
        />
        Unused {hours ? "hours" : "days"} carry over
      </label>
      {carries && (
        <div className="flex flex-wrap items-start gap-3">
          <div className="flex flex-col gap-1">
            <FormField
              name="carryOverCap"
              id={`${id}-cap`}
              label={hours ? "Most carried over" : "Most days carried over"}
              hint={hours ? "Hours and minutes" : "In half days, from 0.5"}
              error={errors.carryOverCap}
            >
              {(control) => (
                <AmountInput
                  control={control}
                  name="carryOverCap"
                  label={hours ? "Most carried over" : "Most days carried over"}
                  unit={unit}
                  typed={typedCap}
                  onChange={setTypedCap}
                />
              )}
            </FormField>
            {suggestion && (
              <Suggestion
                unit={unit}
                suggestion={suggestion}
                withNote={false}
                onUse={(amount) => setTypedCap(typedOf(amount, unit))}
              />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`${id}-expiry`}
              className="text-sm leading-none font-medium"
            >
              Carried days last
            </label>
            <input type="hidden" name="carryOverExpiry" value={expiry} />
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger id={`${id}-expiry`} className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">For good</SelectItem>
                {carryOverExpiryMonths.map((months) => (
                  <SelectItem key={months} value={String(months)}>
                    For {monthsText(months)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.carryOverExpiry && (
              <p className="text-xs font-medium text-destructive">
                {errors.carryOverExpiry}
              </p>
            )}
          </div>
        </div>
      )}
      {carries && capShown && capDays > allowance && (
        <p className="text-xs font-medium text-amber-700">
          More than the Allowance of {amountText(allowance, unit)}: allowed, but
          is it meant?
        </p>
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="deficitCarries"
          className={tickClass}
          checked={deficit}
          onChange={(event) => setDeficit(event.target.checked)}
        />
        A deficit carries over too
      </label>
      <p className="text-xs text-muted-foreground">
        {carryOverExample(rule, unit)}
      </p>
    </fieldset>
  );
}

/**
 * Sets when `policy`'s Leave year starts: a day and a month. Below the
 * Default, it says what the layer above gives, and one the Policy sets can
 * be left to the layer above again.
 */
export function LeaveYearDialog({
  policy,
  above,
  open,
  onOpenChange,
  check,
}: {
  policy: NamedPolicy;
  /** When the layers above start it, and which Policy says so. */
  above: { leaveYear: LeaveYear; from: NamedPolicy } | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<LeaveYear>;
}) {
  const close = () => onOpenChange(false);
  const moving =
    "Moving it moves every Leave year’s ends, past ones too: each day of time off counts in the year it now falls in.";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Leave year in ${titleName(policy)}`}
      description={
        above
          ? `${above.from.name} starts it on ${leaveYearText(above.leaveYear)}. ${moving}`
          : moving
      }
    >
      {open && (
        <LeaveYearForm
          // The Default always has one; below it, the layer above's to start from.
          leaveYear={policy.leaveYear ?? above!.leaveYear}
          handBack={
            !check && policy.leaveYear && above
              ? `Use ${above.from.name}`
              : undefined
          }
          close={close}
          check={check}
        />
      )}
    </FormDialog>
  );
}

/** The form inside `LeaveYearDialog`, or, with `check`, checking its fields. */
function LeaveYearForm({
  leaveYear,
  handBack,
  close,
  check,
}: {
  leaveYear: LeaveYear;
  /** What the button that leaves it to the layer above says, if it shows. */
  handBack: string | undefined;
  close: () => void;
  check?: FormCheck<LeaveYear>;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close, check);
  const [month, setMonth] = useState(String(values?.month ?? leaveYear.month));
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      action={check?.action}
      aria-label="Leave year"
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-leave-year" : "set-leave-year"}
      />
      <div className="flex flex-wrap items-start gap-3">
        <FormField
          name="day"
          id={`${id}-day`}
          label="Day"
          hint="1 to 28"
          error={errors.day}
        >
          {(control) => (
            <Input
              {...control}
              name="day"
              type="number"
              min={1}
              max={28}
              className="w-20"
              defaultValue={values?.day ?? leaveYear.day}
            />
          )}
        </FormField>
        <FormField
          name="month"
          id={`${id}-month`}
          label="Month"
          error={errors.month}
        >
          {(control) => (
            <>
              <input type="hidden" name="month" value={month} />
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger {...control} className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthNames.map((name, index) => (
                    <SelectItem key={name} value={String(index + 1)}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </FormField>
      </div>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-leave-year" },
                { method: "post" },
              )
            }
          >
            {handBack}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}

/**
 * Sets how long `policy` makes each Working day of a Worker with no
 * Working pattern, in hours and minutes. Below the Default, both left
 * blank leave it to the layer above, which it says; the Default always
 * has one. It says what saving Recounts.
 */
export function StandardDayDialog({
  policy,
  above,
  typesInHours,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
  /** What the layers above make it, and which Policy says so. */
  above: { minutes: number; from: NamedPolicy | undefined } | undefined;
  /** The names of the Types the Policy's stack counts in hours. */
  typesInHours: readonly string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const meaning =
    "How long each Working day is for a Worker with no Working pattern.";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Standard day in ${titleName(policy)}`}
      description={
        above
          ? `${meaning} ${above.from?.name ?? "Default"} gives ${durationText(above.minutes)}.`
          : meaning
      }
    >
      {open && (
        <StandardDayForm
          minutes={policy.standardDay ?? undefined}
          hint={
            above
              ? "Leave both blank to take the layer above’s"
              : "More than 0, at most 24h"
          }
          effect={standardDayEffect(typesInHours)}
          close={close}
        />
      )}
    </FormDialog>
  );
}

/** The form inside `StandardDayDialog`. */
function StandardDayForm({
  minutes,
  hint,
  effect,
  close,
}: {
  /** The Policy's own Standard day, if it sets one. */
  minutes: number | undefined;
  hint: string;
  effect: string;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const field = (name: "hours" | "minutes", label: string, value: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${name}`} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={`${id}-${name}`}
        name={name}
        type="number"
        min={0}
        max={name === "hours" ? 24 : 59}
        className="w-20"
        aria-invalid={errors.standardDay ? true : undefined}
        aria-describedby={`${id}-hint`}
        defaultValue={values?.[name] ?? value}
      />
    </div>
  );
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by the fields.
      noValidate
      aria-label="Standard day"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-standard-day" />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Standard day</legend>
        <div className="flex items-start gap-3">
          {field(
            "hours",
            "Hours",
            minutes === undefined ? "" : String(Math.floor(minutes / 60)),
          )}
          {field(
            "minutes",
            "Minutes",
            minutes === undefined ? "" : String(minutes % 60),
          )}
        </div>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
        {errors.standardDay && (
          <p className="text-xs font-medium text-destructive">
            {errors.standardDay}
          </p>
        )}
      </fieldset>
      <p className="text-xs text-muted-foreground">{effect}</p>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}

/**
 * Sets what `policy` takes as full-time, days a week and hours a week
 * together, which Working patterns are measured against to pro-rate an
 * Allowance. Both blank leave it to the layer above, or, where none sets
 * it, the Working week × Standard day.
 */
export function FullTimeWeekDialog({
  policy,
  above,
  open,
  onOpenChange,
}: {
  policy: NamedPolicy;
  /**
   * What the layers above make it, the Policy that says so, and their
   * Standard day, for the Working week × Standard day where none does.
   */
  above:
    | {
        fullTimeWeek: FullTimeWeek | null;
        from: NamedPolicy | undefined;
        standardDay: number;
      }
    | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const meaning =
    "What a Working pattern is measured against to pro-rate an Allowance: days a week for Types counted in days, hours a week for those in hours.";
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Full-time week in ${titleName(policy)}`}
      description={
        above
          ? `${meaning} ${
              above.from
                ? `${above.from.name} gives ${fullTimeWeekText(above.fullTimeWeek, above.standardDay)}.`
                : `Unset, it’s the ${fullTimeWeekText(null, above.standardDay)}.`
            }`
          : `${meaning} Unset, it’s each Country’s Working week × the Standard day.`
      }
    >
      {open && (
        <FullTimeWeekForm fullTimeWeek={policy.fullTimeWeek} close={close} />
      )}
    </FormDialog>
  );
}

/** The form inside `FullTimeWeekDialog`. */
function FullTimeWeekForm({
  fullTimeWeek,
  close,
}: {
  /** The Policy's own Full-time week, if it sets one. */
  fullTimeWeek: FullTimeWeek | null;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const field = (
    name: "days" | "hours" | "minutes",
    label: string,
    max: number,
    value: string,
  ) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${name}`} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={`${id}-${name}`}
        name={name}
        type="number"
        min={0}
        max={max}
        className="w-20"
        aria-invalid={errors.fullTimeWeek ? true : undefined}
        aria-describedby={`${id}-hint`}
        defaultValue={values?.[name] ?? value}
      />
    </div>
  );
  const given = (of: (week: FullTimeWeek) => number) =>
    fullTimeWeek ? String(of(fullTimeWeek)) : "";
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by the fields.
      noValidate
      aria-label="Full-time week"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="intent" value="set-full-time-week" />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Full-time week</legend>
        <div className="flex items-start gap-3">
          {field(
            "days",
            "Days a week",
            7,
            given(({ days }) => days),
          )}
          {field(
            "hours",
            "Hours",
            168,
            given(({ minutes }) => Math.floor(minutes / 60)),
          )}
          {field(
            "minutes",
            "Minutes",
            59,
            given(({ minutes }) => minutes % 60),
          )}
        </div>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          1 to 7 days, and the hours a week they come to. Leave all blank to
          take the layer above’s.
        </p>
        {errors.fullTimeWeek && (
          <p className="text-xs font-medium text-destructive">
            {errors.fullTimeWeek}
          </p>
        )}
      </fieldset>
      <p className="text-xs text-muted-foreground">
        Allowances pro-rated by Working pattern move at once; nothing already
        counted changes.
      </p>
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}

/**
 * Sets what `policy` makes its Workers' Holidays: Fixed, or Floating into
 * one of `types`, those that count against an Entitlement in its stack.
 * Below the Default they can be left to the layer above; in the Default,
 * unset is Fixed.
 */
export function HolidaysDialog({
  policy,
  above,
  types,
  typeName,
  open,
  onOpenChange,
  check,
}: {
  policy: NamedPolicy;
  /** What the layers above make them, and which Policy says so, if any. */
  above: ResolvedHolidays<NamedPolicy> | undefined;
  /** The Types they may float into. */
  types: Type[];
  typeName: (typeId: string) => string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<Holidays>;
}) {
  const close = () => onOpenChange(false);
  const switching =
    "Fixed Holidays are days off on their dates. Floating ones are Working days, and as many days as each Worker has Holidays in a Leave year are added to one Type’s Entitlement.";
  const aboveName = above?.from?.name ?? "Default";
  const handBack =
    check || policy.holidays === null
      ? undefined
      : policy.country === null
        ? "Unset, so Fixed"
        : `Use ${aboveName}`;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Holidays in ${titleName(policy)}`}
      description={
        above
          ? `${above.from ? above.from.name : "No Policy above"} makes them ${holidaysText(above.holidays, typeName)}. ${switching}`
          : `Unset, they’re Fixed. ${switching}`
      }
    >
      {open && (
        <HolidaysForm
          kind={policy.holidays?.kind ?? above?.holidays.kind ?? "fixed"}
          typeId={
            policy.holidays?.kind === "floating"
              ? policy.holidays.typeId
              : above?.holidays.kind === "floating"
                ? above.holidays.typeId
                : undefined
          }
          types={types}
          handBack={handBack}
          close={close}
          check={check}
        />
      )}
    </FormDialog>
  );
}

/** The form inside `HolidaysDialog`, or, with `check`, checking its fields. */
function HolidaysForm({
  kind: initialKind,
  typeId: initialTypeId,
  types,
  handBack,
  close,
  check,
}: {
  kind: HolidaysKind;
  typeId: string | undefined;
  types: Type[];
  /** What the button that unsets them says, if it shows. */
  handBack: string | undefined;
  close: () => void;
  check?: FormCheck<Holidays>;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close, check);
  const [kind, setKind] = useState<HolidaysKind>(
    (values?.holidays as HolidaysKind | undefined) ?? initialKind,
  );
  const [typeId, setTypeId] = useState(
    values?.holidaysTypeId ??
      (types.some((type) => type.id === initialTypeId) ? initialTypeId : ""),
  );
  const options = [
    { value: "fixed", label: "Fixed", hint: "Days off on their dates" },
    {
      value: "floating",
      label: "Floating",
      hint: "Working days, added to a Type’s Entitlement to take whenever",
    },
  ] as const;
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      action={check?.action}
      aria-label="Holidays"
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-holidays" : "set-holidays"}
      />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Holidays are</legend>
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <input
              type="radio"
              name="holidays"
              value={option.value}
              className={tickClass}
              checked={kind === option.value}
              onChange={() => setKind(option.value)}
            />
            {option.label}
            <span className="text-xs text-muted-foreground">{option.hint}</span>
          </label>
        ))}
        {errors.holidays && (
          <p className="text-xs font-medium text-destructive">
            {errors.holidays}
          </p>
        )}
      </fieldset>
      {kind === "floating" && (
        <FormField
          name="holidaysTypeId"
          id={`${id}-type`}
          label="Type"
          hint={
            types.length === 0
              ? "No Type counts per Leave year in this Policy"
              : "One that counts per Leave year here"
          }
          error={errors.holidaysTypeId}
        >
          {(control) => (
            <>
              <input type="hidden" name="holidaysTypeId" value={typeId} />
              <Select value={typeId} onValueChange={setTypeId}>
                <SelectTrigger {...control} className="w-60">
                  <SelectValue placeholder="Choose a Type" />
                </SelectTrigger>
                <SelectContent>
                  {types.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      {type.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </FormField>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-holidays" },
                { method: "post" },
              )
            }
          >
            {handBack}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}

/**
 * Sets what `policy` makes its Workers' Timesheet (ADR 0075): Off,
 * Optional, or Required from a date, which starts from what it is, else
 * what the layer above says, else `today`, and may be in the future. Below
 * the Default it can be left to the layer above; the Default's is never
 * blank. An Account Policy may raise its Country's, never lower it, which
 * the data refuses.
 */
export function TimesheetDialog({
  policy,
  above,
  today,
  open,
  onOpenChange,
  check,
}: {
  policy: NamedPolicy;
  /** What the layers above make it, and which Policy says so, if any. */
  above: ResolvedTimesheet<NamedPolicy> | undefined;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Checks its fields, writing nothing, for a Policy set up in one go. */
  check?: FormCheck<Timesheet>;
}) {
  const close = () => onOpenChange(false);
  const meaning =
    "Required: each Working day from the date needs a record. Optional: Workers may record. Off: they can’t.";
  const handBack =
    check || policy.timesheet === null || policy.country === null
      ? undefined
      : `Use ${above?.from?.name ?? "Default"}`;
  const fromAbove =
    above?.timesheet.state === "required" ? above.timesheet.from : undefined;
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Timesheet in ${titleName(policy)}`}
      description={
        above
          ? `${above.from ? above.from.name : "No Policy above"} makes it ${timesheetText(above.timesheet)}.${
              policy.accountId === null
                ? ""
                : " An Account Policy may raise it, never lower it."
            } ${meaning}`
          : meaning
      }
    >
      {open && (
        <TimesheetForm
          state={policy.timesheet?.state ?? above?.timesheet.state ?? "off"}
          from={
            policy.timesheet?.state === "required"
              ? policy.timesheet.from
              : (fromAbove ?? today)
          }
          handBack={handBack}
          close={close}
          check={check}
        />
      )}
    </FormDialog>
  );
}

/** The form inside `TimesheetDialog`, or, with `check`, checking its fields. */
function TimesheetForm({
  state: initialState,
  from: initialFrom,
  handBack,
  close,
  check,
}: {
  state: TimesheetState;
  from: string;
  /** What the button that leaves it to the layer above says, if it shows. */
  handBack: string | undefined;
  close: () => void;
  check?: FormCheck<Timesheet>;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close, check);
  const [state, setState] = useState<TimesheetState>(
    (values?.timesheet as TimesheetState | undefined) ?? initialState,
  );
  const [from, setFrom] = useState(values?.timesheetFrom ?? initialFrom);
  const options = [
    { value: "off", label: "Off", hint: "Workers can’t record" },
    { value: "optional", label: "Optional", hint: "Workers may record" },
    {
      value: "required",
      label: "Required",
      hint: "Each Working day from a date needs a record",
    },
  ] as const;
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      action={check?.action}
      aria-label="Timesheet"
      className="flex flex-col gap-4"
    >
      <input
        type="hidden"
        name="intent"
        value={check ? "check-timesheet" : "set-timesheet"}
      />
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Timesheet is</legend>
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2">
            <input
              type="radio"
              name="timesheet"
              value={option.value}
              className={tickClass}
              checked={state === option.value}
              onChange={() => setState(option.value)}
            />
            {option.label}
            <span className="text-xs text-muted-foreground">{option.hint}</span>
          </label>
        ))}
        {errors.timesheet && (
          <p className="text-xs font-medium text-destructive">
            {errors.timesheet}
          </p>
        )}
      </fieldset>
      {state === "required" && (
        <FormField
          name="timesheetFrom"
          id={`${id}-from`}
          label="Applies from"
          hint="Days before it are never missing. It may be in the future."
          error={errors.timesheetFrom}
        >
          {(control) => (
            <Input
              {...control}
              type="date"
              name="timesheetFrom"
              className="w-44"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          )}
        </FormField>
      )}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} label={check ? "Done" : "Save"} onCancel={close}>
        {handBack && (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() =>
              void fetcher.submit(
                { intent: "clear-timesheet" },
                { method: "post" },
              )
            }
          >
            {handBack}
          </Button>
        )}
      </Buttons>
    </fetcher.Form>
  );
}

/**
 * Sets the Types that protect `type`'s unused days in `policy` (ADR 0085),
 * each ticked with how long it keeps them, 1 to 60 months or for good:
 * any of `types` but `type` itself, whether or not it counts. They're part
 * of the Type's whole set of settings, so saving sets all of them in
 * `policy`, copied from the layer above where it sets none, which it says.
 */
export function ProtectedDaysDialog({
  type,
  policy,
  entry,
  above,
  types,
  open,
  onOpenChange,
}: {
  type: Type;
  policy: NamedPolicy;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  /** Every Type, Archived ones included. */
  types: Type[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const close = () => onOpenChange(false);
  const settings = entry && entry !== "withdrawn" ? entry : above?.settings;
  const perYear =
    settings &&
    byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (counting) => counting,
      arrival: () => undefined,
    });
  const note =
    above &&
    (entry === undefined
      ? `Saving sets all of ${type.name}’s settings in ${titleName(policy)}, copied from ${above.from.name}: later changes there won’t reach it.`
      : `${type.name} is set in ${titleName(policy)}. To use ${above.from.name}’s Protected days again, hand back all of its settings from its own cell.`);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name}’s Protected days in ${titleName(policy)}`}
      description={`${type.name} a Worker couldn’t take because they were off on one of these is kept beyond the most carried over, counted from the start of the next Leave year.`}
    >
      {open && settings && perYear && (
        <ProtectedDaysForm
          type={type}
          settings={settings}
          inherited={above && countsInHours(above.settings) ? "hours" : "days"}
          protectedBy={perYear.carryOver.protectedBy}
          types={types}
          note={note}
          close={close}
        />
      )}
    </FormDialog>
  );
}

function ProtectedDaysForm({
  type,
  settings,
  inherited,
  protectedBy,
  types,
  note,
  close,
}: {
  type: Type;
  settings: TypeSettings;
  /** The unit the layers above come to, which its amounts are in if it leaves its own to them. */
  inherited: DayUnit;
  protectedBy: readonly Protector[];
  types: Type[];
  note: string | undefined;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors, values } = useDialogForm(close);
  const [expiries, setExpiries] = useState<Record<string, string>>(() =>
    values
      ? Object.fromEntries(
          Object.entries(sentProtectors(values)).map(([field, value]) => [
            field.slice(protectorField("").length),
            value,
          ]),
        )
      : Object.fromEntries(
          protectedBy.map(({ typeId, expiryMonths }) => [
            typeId,
            expiryMonths === null ? "never" : String(expiryMonths),
          ]),
        ),
  );
  const offered = types.filter(
    (other) =>
      other.id !== type.id && (!other.archived || other.id in expiries),
  );
  // The Type's other settings, sent whole as they are.
  const rest = Object.entries(settingsValues(settings, inherited)).filter(
    ([field]) => !field.startsWith(protectorField("")),
  );
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown by each field.
      noValidate
      aria-label={`${type.name}’s Protected days`}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="intent" value="set-type" />
      <input type="hidden" name="typeId" value={type.id} />
      {rest.map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <div className="-mx-1 flex max-h-[60vh] flex-col gap-1 overflow-y-auto px-1">
        {offered.map((other) => {
          const expiry = expiries[other.id];
          const ticked = expiry !== undefined;
          return (
            <div
              key={other.id}
              className="flex min-h-9 flex-wrap items-center gap-2 text-sm"
            >
              <label className="flex w-52 items-center gap-2">
                <input
                  type="checkbox"
                  className={tickClass}
                  checked={ticked}
                  onChange={() =>
                    setExpiries(
                      ticked
                        ? Object.fromEntries(
                            Object.entries(expiries).filter(
                              ([typeId]) => typeId !== other.id,
                            ),
                          )
                        : { ...expiries, [other.id]: "12" },
                    )
                  }
                />
                {other.name}
              </label>
              {ticked && (
                <>
                  <input
                    type="hidden"
                    name={protectorField(other.id)}
                    value={expiry}
                  />
                  <Select
                    value={expiry}
                    onValueChange={(value) =>
                      setExpiries({ ...expiries, [other.id]: value })
                    }
                  >
                    <SelectTrigger
                      id={`${id}-${other.id}`}
                      aria-label={`${other.name} keeps them`}
                      className="w-40"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="never">For good</SelectItem>
                      {protectedExpiryMonths.map((months) => (
                        <SelectItem key={months} value={String(months)}>
                          For {monthsText(months)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              )}
            </div>
          );
        })}
      </div>
      {errors.protectedBy && (
        <p className="text-xs font-medium text-destructive">
          {errors.protectedBy}
        </p>
      )}
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}
