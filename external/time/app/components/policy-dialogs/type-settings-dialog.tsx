import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { useId, useState } from "react";

import { conversionText, convertedAmount } from "../../lib/conversions";
import { casesOf, oneAmountOf, saysAnAmount } from "../../lib/cases";
import type { Resolved } from "../../lib/effective-policy";
import { standardDayMinutes } from "../../lib/working-days";
import {
  amountText,
  type ArrivalSetting,
  type ArrivalUnit,
  type CountingPer,
  countsEveryDay,
  dayUnitOf,
  entrySummary,
  familyDefaults,
  familyNames,
  type FullTimeWeek,
  inheritUnit,
  type LeaveYearUnit,
  noCarryOver,
  occasionAmountText,
  type OccasionSetting,
  type OccasionUnit,
  pauserField,
  perYearOf,
  type PolicyEntry,
  rollingAmountText,
  setsOwnUnit,
  takesYearlyParts,
  tiersFrom,
  type Type,
  type TypeSettings,
  type Unit,
  unitNames,
  unitOf,
  unlimited,
  withCaps,
  workingUnitOf,
} from "../../lib/policies";
import { type LeaveYear } from "../../lib/leave-year-setting";
import type { RollingRuns, RollingSetting } from "../../lib/rolling-setting";
import { allowanceHintText } from "../../lib/steps-text";
import { ownDialogParts, partFields } from "../../lib/type-settings/parts";
import { waitingPeriodNoteOf } from "../../lib/waiting-period-note";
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
  HiddenFields,
  Suggestion,
} from "./dialog-parts";
import {
  amountOf,
  arrivalUnitOf,
  countsPerYear,
  handBackLabel,
  type Listing,
  lowerFirst,
  perArrivalOf,
  perOccasionOf,
  perRollingOf,
  titleName,
  typedOf,
  type NamedPolicy,
  type Typed,
} from "./dialog-values";
import { ArrivalFields } from "./arrival-fields";
import { BackdatingFields } from "./backdating-fields";
import { CarryOverFields } from "./carry-over-fields";
import { CountingEffectsNote } from "./counting-effects-note";
import { casesDescription, casesTitle } from "./case-values";
import { CasesForm } from "./cases-dialog";
import { CountingFields } from "./counting-fields";
import { AccrualField } from "./accrual-field";
import { ProRateField } from "./pro-rate-field";
import { useProRating } from "./use-pro-rating";
import { WholeFirstYearField } from "./whole-first-year-field";
import { DroppedNote } from "./dropped-note";
import { freshArrival, freshOccasion, freshRolling } from "./fresh-settings";
import { OccasionFields } from "./occasion-fields";
import { PausedByFields } from "./paused-by-fields";
import { RollingFields } from "./rolling-fields";
import { WaitingPeriodFields } from "./waiting-period-fields";

/**
 * Sets `type`'s settings in `policy` but for those with dialogs of their
 * own, which it keeps: approval in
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
  leaveYear,
  open,
  onOpenChange,
  check,
  standardDay = standardDayMinutes,
  fullTimeWeek = null,
  yearsScaleUp = false,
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
  /** When the Policy's stack starts a Leave year, to say how it waits. */
  leaveYear: LeaveYear;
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
  /** Whether any Type of the Policy's stack scales up per Leave year. */
  yearsScaleUp?: boolean;
}) {
  const close = () => {
    setListing(undefined);
    onOpenChange(false);
  };
  // Its Cases, listed for the first time, with what's typed of the rest.
  const [listing, setListing] = useState<Listing & { shown: boolean }>();
  const lists = listing?.shown === true;
  const isDefault = policy.country === null;
  const gives = above && entrySummary(above.settings, typeName);
  const description = isDefault
    ? entry === undefined
      ? `Not offered yet: it starts from ${familyNames[type.family]}’s settings. Saving offers it to every Worker no other Policy withdraws it from.`
      : "Setting it replaces all of its settings."
    : `${
        above
          ? `${above.from.name} gives: ${lowerFirst(gives!)}.`
          : "Not offered by the layers above: setting it here adds it."
      } Setting it here replaces all of its settings.`;
  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={
        lists
          ? casesTitle(type, policy)
          : `${type.name} in ${titleName(policy)}`
      }
      description={
        lists
          ? `${casesDescription} Nothing is saved until this is.`
          : description
      }
    >
      {open && listing && (
        <div hidden={!lists}>
          <CasesForm
            key={listing.unit}
            type={type}
            {...listing}
            above={above}
            close={close}
            check={check}
            onBack={() => setListing({ ...listing, shown: false })}
          />
        </div>
      )}
      {open && (
        // Kept while its Cases are listed, to come back to as it was.
        <div hidden={lists}>
          <TypeSettingsForm
            type={type}
            policy={policy}
            entry={entry}
            above={above}
            types={types}
            leaveYear={leaveYear}
            close={close}
            check={check}
            standardDay={standardDay}
            fullTimeWeek={fullTimeWeek}
            yearsScaleUp={yearsScaleUp}
            onList={(next) => setListing({ ...next, shown: true })}
          />
        </div>
      )}
    </FormDialog>
  );
}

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
  leaveYear,
  close,
  check,
  standardDay,
  fullTimeWeek,
  yearsScaleUp,
  onList,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  types: readonly Type[];
  leaveYear: LeaveYear;
  /** Goes on to list its Cases, saving nothing yet. */
  onList: (listing: Listing) => void;
  close: () => void;
  check?: FormCheck<TypeSettings>;
  standardDay: number;
  fullTimeWeek: FullTimeWeek | null;
  yearsScaleUp: boolean;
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
  const perYear = perYearOf(initial);
  const perRolling = perRollingOf(initial);
  const perOccasion = perOccasionOf(initial);
  const perArrival = perArrivalOf(initial);
  // Kept across units, and said of the change before it's saved.
  const [runs, setRuns] = useState<RollingRuns>(
    (values?.rollingRuns as RollingRuns | undefined) ??
      (perRolling ?? (above && perRollingOf(above.settings)) ?? freshRolling)
        .runs,
  );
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
  const inherited: LeaveYearUnit = above
    ? workingUnitOf(above.settings)
    : "days";
  const ownInherits =
    entry !== undefined && entry !== "withdrawn" && entry.counting.unit == null;
  /** The unit the Policy's own amounts, or the layer above's, are in. */
  const ownUnit = ownInherits ? inherited : unitOf(initial);
  const [inherits, setInherits] = useState(
    values
      ? values.unit === inheritUnit
      : inheritable &&
          !setsOwnUnit(initial.counting.per) &&
          (ownInherits || entry === undefined || entry === "withdrawn"),
  );
  const [unit, setUnit] = useState<Unit>(
    values?.unit === inheritUnit
      ? ((values.inheritedUnit as LeaveYearUnit | undefined) ?? inherited)
      : ((values?.unit as Unit | undefined) ?? ownUnit),
  );
  const dayUnit = dayUnitOf(unit);
  /** Whether it may be earned monthly, carry over and the like. */
  const takesParts = takesYearlyParts(unit);
  const arrivalUnit = arrivalUnitOf(unit);
  const abovePerYear = above && perYearOf(above.settings);
  const aboveRolling = above && perRollingOf(above.settings);
  const aboveOccasion = above && perOccasionOf(above.settings);
  const aboveArrival = above && perArrivalOf(above.settings);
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
  const standing = {
    settings: entry && entry !== "withdrawn" ? entry : above?.settings,
    above: above?.settings,
    inherited,
  };
  /** As `perYearIn`, for a Type counted per Arrival, and whether it's blank. */
  const arrivalIn = (
    inUnit: ArrivalUnit,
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
  /**
   * As `arrivalIn`, for a Type counted per Rolling period, whose length
   * carries across units.
   */
  const rollingIn = (
    inUnit: LeaveYearUnit,
  ): { setting: RollingSetting; blank: boolean } => {
    const from =
      perRolling && ownUnit === inUnit
        ? perRolling
        : aboveRolling && unitOf(above!.settings) === inUnit
          ? aboveRolling
          : undefined;
    return {
      setting: from ?? perRolling ?? aboveRolling ?? freshRolling,
      blank: from === undefined,
    };
  };
  /** As `arrivalIn`, for a Type counted per Occasion. */
  const occasionIn = (
    inUnit: OccasionUnit,
  ): { setting: OccasionSetting; blank: boolean } => {
    const from = [perOccasion, aboveOccasion].find(
      (setting) => setting?.unit === inUnit,
    );
    if (from) return { setting: from, blank: false };
    const other = perOccasion ?? aboveOccasion ?? freshOccasion;
    return {
      setting: { ...other, unit: inUnit },
      // No fixed amount is the same in any unit.
      blank: other === freshOccasion || saysAnAmount(other.gives),
    };
  };
  const occasion = occasionIn(unit);
  const [byCase, setByCase] = useState(
    values
      ? values.occasionGives === "cases"
      : casesOf((perOccasion ?? aboveOccasion ?? freshOccasion).gives) !==
          undefined,
  );
  const cases = casesOf(occasion.setting.gives);
  /** What's set in dialogs of their own, as saving this would leave it. */
  const kept = ownDialogParts(standing, { counts, unit, byCase });
  // Listed next, where there's no list yet, or not in this unit; and for a
  // Policy set up in one go, which has no Cases row, always.
  const listsNext =
    counts === "occasion" &&
    byCase &&
    (check !== undefined || !cases || occasion.blank);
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
    if (next === counts) return;
    if (next === "arrival") {
      setInherits(false);
      setUnit((perArrival ?? aboveArrival ?? freshArrival).unit);
    } else if (next === "occasion") {
      setInherits(false);
      setUnit((perOccasion ?? aboveOccasion ?? freshOccasion).unit);
    } else if (setsOwnUnit(counts) || next !== "leaveYear") {
      // Only per Leave year may it keep to every day.
      if (setsOwnUnit(counts) || countsEveryDay(unit)) {
        changeUnit(countsEveryDay(unit) ? "days" : unit);
      }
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
  const referencePerYear = reference && perYearOf(reference.settings);
  const referenceArrival = reference && perArrivalOf(reference.settings);
  const referenceRolling = reference && perRollingOf(reference.settings);
  const referenceOccasion = reference && perOccasionOf(reference.settings);
  const aboveAllowance = {
    none: undefined,
    leaveYear: referencePerYear?.allowance,
    rolling: referenceRolling?.allowance,
    occasion: oneAmountOf(referenceOccasion)?.gives.allowance,
    arrival: referenceArrival?.allowance,
  }[counts];
  const aboveUnit = reference?.unit;
  const restating =
    aboveAllowance !== undefined &&
    aboveUnit !== undefined &&
    aboveUnit !== unit;
  const suggest = (amount: number | null | undefined) =>
    restating && amount !== null && amount !== undefined
      ? {
          amount: convertedAmount(amount, aboveUnit, unit, standardDay),
          note: conversionText(amount, aboveUnit, unit, standardDay),
        }
      : undefined;
  const allowanceSuggestion = suggest(aboveAllowance);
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
  const proRating = useProRating(values, perYear, ownPerYear, abovePerYear);
  const [wholeFirstYear, setWholeFirstYear] = useState(
    values
      ? values.wholeFirstYear !== undefined
      : (ownPerYear?.wholeFirstYear ?? abovePerYear?.wholeFirstYear) === true,
  );
  const upfront = !(takesParts && monthly);

  return (
    <fetcher.Form
      method="post"
      action={check?.action}
      // The action is the authority, its errors shown by each field.
      noValidate
      onSubmit={(event) => {
        if (!listsNext) return;
        event.preventDefault();
        const sends = Object.fromEntries(
          [...new FormData(event.currentTarget)].filter(
            (field): field is [string, string] => typeof field[1] === "string",
          ),
        );
        onList({
          sends,
          unit,
          cases: cases ?? [],
          blank: occasion.blank && cases !== undefined,
        });
      }}
      aria-label={`${type.name}’s settings`}
      className="flex flex-col gap-4"
    >
      <HiddenFields
        fields={{
          intent: check ? "check-type" : "set-type",
          typeId: type.id,
          ...partFields("settings", { setup: check && { entry, inherited } }),
          drops: kept.drops.join(),
          takes: kept.takes.join(),
        }}
      />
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
        <CountingFields
          counts={counts}
          onCounts={changeCounts}
          unit={unit}
          onUnit={changeUnit}
          inherits={inherits}
          inherited={inheritable ? inherited : undefined}
          dayCount={(perYear ?? abovePerYear)?.dayCount}
          values={values}
          errors={errors}
        />
        {counts !== "arrival" && (
          <BackdatingFields
            backdating={backdating}
            onBackdating={setBackdating}
            days={days}
            errors={errors}
          />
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
            {restating && (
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
                  : referenceRolling && counts === "rolling"
                    ? rollingAmountText({
                        ...referenceRolling,
                        unit: dayUnitOf(aboveUnit),
                      })
                    : referenceOccasion && counts === "occasion"
                      ? lowerFirst(occasionAmountText(referenceOccasion))
                      : referenceArrival!.allowance === null
                        ? "no limit but the Window"
                        : `${amountText(referenceArrival!.allowance, aboveUnit)} an Arrival`}
                . Counted in {unitNames[unit].toLowerCase()},{" "}
                {above ? "this Policy says its own " : "it says its "}
                {counts === "leaveYear" && takesParts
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
                    label={
                      kept.steps
                        ? "Allowance before the first Step"
                        : "Allowance"
                    }
                    hint={allowanceHintText(kept.steps, unit)}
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
                {takesParts && (
                  <>
                    <AccrualField
                      id={`${id}-accrual`}
                      above={
                        policy.country === null
                          ? undefined
                          : (abovePerYear?.accrual ?? "upfront")
                      }
                      accrual={accrual}
                      onAccrual={setAccrual}
                      sent={setsAccrual}
                      error={errors.accrual}
                    />
                    <PausedByFields
                      type={type}
                      types={types}
                      monthly={monthly}
                      pausers={pausers}
                      onPausers={setPausers}
                    />
                  </>
                )}
                <WaitingPeriodFields
                  isDefault={policy.country === null}
                  own={ownPerYear?.waitingPeriod}
                  above={abovePerYear?.waitingPeriod}
                  values={values}
                  errors={errors}
                  noteOf={(waitingPeriod) =>
                    waitingPeriodNoteOf(type.name, leaveYear, {
                      allowance: amountOf(allowance, unit),
                      steps: kept.steps,
                      waitingPeriod,
                      wholeFirstYear: upfront && wholeFirstYear,
                    })
                  }
                />
                {upfront && (
                  <WholeFirstYearField
                    own={ownPerYear?.wholeFirstYear}
                    above={abovePerYear?.wholeFirstYear}
                    checked={wholeFirstYear}
                    onChecked={setWholeFirstYear}
                    allowance={amountOf(allowance, unit)}
                    unit={unit}
                    error={errors.wholeFirstYear}
                  />
                )}
                {takesParts && (
                  <>
                    <ProRateField
                      {...proRating}
                      allowance={amountOf(allowance, unit)}
                      unit={dayUnit}
                      fullTimeWeek={fullTimeWeek}
                      standardDay={standardDay}
                    />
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
                      unit={dayUnit}
                      suggestion={suggest(
                        typeof referencePerYear?.carryOver.tiers[0].cap ===
                          "number"
                          ? referencePerYear.carryOver.tiers[0].cap
                          : undefined,
                      )}
                    />
                  </>
                )}
                {!takesParts && (
                  <p className="text-xs text-muted-foreground">
                    Given upfront, whatever a Worker’s Working pattern, with
                    nothing carried over.
                  </p>
                )}
              </>
            )}
            {counts === "rolling" && (
              <RollingFields
                key={unit}
                unit={dayUnit}
                initial={rollingIn(dayUnit).setting}
                blank={rollingIn(dayUnit).blank}
                runs={runs}
                onRuns={setRuns}
                values={values}
                errors={errors}
                suggestion={allowanceSuggestion}
                above={
                  aboveRolling && above && !restating
                    ? { name: above.from.name, setting: aboveRolling }
                    : undefined
                }
                fullTimeWeek={fullTimeWeek}
                standardDay={standardDay}
                yearsScaleUp={yearsScaleUp}
              />
            )}
            {counts === "occasion" && (
              <OccasionFields
                key={unit}
                unit={unit}
                byCase={byCase}
                onByCase={setByCase}
                listed={listsNext ? undefined : cases}
                initial={occasion.setting}
                blank={occasion.blank}
                values={values}
                errors={errors}
                suggestion={allowanceSuggestion}
                above={
                  aboveOccasion && above
                    ? { name: above.from.name, setting: aboveOccasion }
                    : undefined
                }
                fullTimeWeek={fullTimeWeek}
                standardDay={standardDay}
                yearsScaleUp={yearsScaleUp}
              />
            )}
            {counts === "arrival" && (
              <ArrivalFields
                key={arrivalUnit}
                unit={arrivalUnit}
                initial={arrivalIn(arrivalUnit).setting}
                blank={arrivalIn(arrivalUnit).blank}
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
      {perYear && (
        <DroppedNote
          type={type}
          perYear={perYear}
          counts={counts}
          unit={unit}
          keepsSteps={kept.steps !== undefined}
          takesFrom={
            kept.steps && ownUnit !== unit ? above?.from.name : undefined
          }
        />
      )}
      {!check && entry !== undefined && countsPerYear(entry) && (
        <p className="text-xs text-muted-foreground">
          “{handBackLabel(policy, entry, above)}” drops all of {type.name}’s
          settings here, its {perYear?.steps && "Steps, "}Protected days and
          Scheduling rules too.
        </p>
      )}
      <CountingEffectsNote
        type={type}
        policy={policy}
        entry={entry}
        above={above}
        counts={counts}
        unit={unit}
        runs={runs}
        withdraws={withdraws}
        action={check?.action}
      />
      <FormError>{errors.form}</FormError>
      <Buttons
        saving={saving}
        label={listsNext ? "Next: list the Cases" : check ? "Done" : "Save"}
        onCancel={close}
      >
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
