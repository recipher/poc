import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState } from "react";

import type { Resolved } from "../../lib/effective-policy";
import { standardDayMinutes } from "../../lib/working-days";
import {
  byCounting,
  entrySummary,
  familyDefaults,
  familyNames,
  mostBackdatingDays,
  noCarryOver,
  type ArrivalSetting,
  pauserField,
  pauserValues,
  protectorValues,
  type CountingPer,
  type PolicyEntry,
  type TypeSettings,
  type Type,
  amountText,
  conversionText,
  convertedAmount,
  proRateExample,
  type FullTimeWeek,
  unitHints,
  unitNames,
  unitOf,
  countsInHours,
  inheritUnit,
  type DayUnit,
  type Unit,
  tiersFrom,
  unlimited,
  withCaps,
} from "../../lib/policies";
import { cn } from "@poc/ui/lib/utils";
import {
  tickClass,
  useDialogForm,
  type FormCheck,
} from "../../lib/dialog-form";
import {
  AmountInput,
  Buttons,
  FormDialog,
  FormError,
  Suggestion,
} from "./dialog-parts";
import {
  amountOf,
  sentProtectors,
  titleName,
  typedOf,
  type NamedPolicy,
  type Typed,
} from "./dialog-values";
import { ArrivalFields } from "./arrival-fields";
import { CarryOverFields } from "./carry-over-fields";
import { WaitingPeriodFields } from "./waiting-period-fields";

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
  types = [],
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
  /** Every Type, which may pause its Accrual. */
  types?: readonly Type[];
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
      : "Setting it replaces all of its settings."
    : `${
        above
          ? `${above.from.name} gives: ${gives!.charAt(0).toLowerCase()}${gives!.slice(1)}.`
          : "Not offered by the layers above: setting it here adds it."
      } Setting it here replaces all of its settings.`;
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
          types={types}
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
  types,
  close,
  check,
  standardDay,
  fullTimeWeek,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  types: readonly Type[];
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
  /** The Tiers a rule in another unit starts from, each cap stated afresh. */
  const tiersAfresh = (perYear ?? abovePerYear)?.carryOver.tiers;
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
  /** What the Policy itself sets per Leave year, if it sets the Type. */
  const ownPerYear = entry && entry !== "withdrawn" ? perYear : undefined;
  const [accrual, setAccrual] = useState(
    values?.accrual ??
      ownPerYear?.accrual ??
      (policy.country === null ? "upfront" : "inherit"),
  );
  // Only a lower layer needs to state upfront to override monthly.
  const setsAccrual =
    accrual !== "inherit" && (policy.country !== null || accrual !== "upfront");
  const monthly =
    accrual === "monthly" ||
    (accrual === "inherit" && abovePerYear?.accrual === "monthly");
  // Kept while upfront, where they mean nothing, so going back keeps them.
  const [pausers, setPausers] = useState<readonly string[]>(() =>
    values
      ? Object.keys(values).flatMap((field) =>
          field.startsWith(pauserField(""))
            ? [field.slice(pauserField("").length)]
            : [],
        )
      : (perYear?.pausedBy ?? []),
  );
  const pausing = types.filter(
    (other) =>
      other.id !== type.id && (!other.archived || pausers.includes(other.id)),
  );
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
                      referencePerYear.carryOver.tiers[0].cap === null
                        ? "carrying nothing over"
                        : referencePerYear.carryOver.tiers[0].cap === unlimited
                          ? "carrying over all that’s left"
                          : `carrying over up to ${amountText(referencePerYear.carryOver.tiers[0].cap, aboveUnit)}`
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
                <FormField
                  name="accrual"
                  id={`${id}-accrual`}
                  label="Accrual"
                  hint="Earn the Allowance upfront or at the end of each month. Changes apply to the whole open Leave year."
                  error={errors.accrual}
                >
                  {(control) => (
                    <>
                      {setsAccrual && (
                        <input type="hidden" name="accrual" value={accrual} />
                      )}
                      <Select value={accrual} onValueChange={setAccrual}>
                        <SelectTrigger
                          id={control.id}
                          aria-describedby={control["aria-describedby"]}
                          aria-invalid={control["aria-invalid"]}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {policy.country !== null && (
                            <SelectItem value="inherit">
                              As above ({abovePerYear?.accrual ?? "upfront"})
                            </SelectItem>
                          )}
                          <SelectItem value="upfront">Upfront</SelectItem>
                          <SelectItem value="monthly">Monthly</SelectItem>
                        </SelectContent>
                      </Select>
                    </>
                  )}
                </FormField>
                {monthly ? (
                  <fieldset
                    aria-labelledby={`${id}-paused-by`}
                    className="flex flex-col gap-1.5"
                  >
                    <legend
                      id={`${id}-paused-by`}
                      className="mb-1 text-sm font-medium"
                    >
                      Paused by
                    </legend>
                    <p className="text-xs text-muted-foreground">
                      Each whole day of Approved or Recorded Time off of a Type
                      ticked earns nothing and cuts the Leave year’s
                      Entitlement.
                    </p>
                    {pausing.map((other) => (
                      <label key={other.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          name={pauserField(other.id)}
                          className={tickClass}
                          checked={pausers.includes(other.id)}
                          onChange={(event) =>
                            setPausers(
                              event.target.checked
                                ? [...pausers, other.id]
                                : pausers.filter((id) => id !== other.id),
                            )
                          }
                        />
                        {other.name}
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  Object.entries(pauserValues(pausers)).map(
                    ([field, value]) => (
                      <input
                        key={field}
                        type="hidden"
                        name={field}
                        value={value}
                      />
                    ),
                  )
                )}
                <WaitingPeriodFields
                  isDefault={policy.country === null}
                  own={ownPerYear?.waitingPeriod}
                  above={abovePerYear?.waitingPeriod}
                  values={values}
                  errors={errors}
                />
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
                      // No limit is the same in any unit.
                      tiers: withCaps(
                        tiersFrom(
                          {
                            ...(perYear?.carryOver ?? noCarryOver).tiers[0],
                            cap: tiersAfresh?.[0].cap ?? null,
                          },
                          tiersAfresh?.[1],
                        ),
                        ({ cap }) => (cap === unlimited ? unlimited : null),
                      ),
                    }
                  }
                  blankCap={
                    perYearIn(unit) === undefined &&
                    typeof tiersAfresh?.[0].cap === "number"
                  }
                  values={values}
                  errors={errors}
                  allowance={amountOf(allowance, unit)}
                  unit={unit === "hours" ? "hours" : "days"}
                  suggestion={suggest(
                    typeof referencePerYear?.carryOver.tiers[0].cap === "number"
                      ? referencePerYear.carryOver.tiers[0].cap
                      : undefined,
                  )}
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
