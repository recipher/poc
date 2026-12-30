import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { useId, useState } from "react";
import { conversionText, convertedAmount } from "../../lib/conversions";
import { casesOf, oneAmountOf, saysAnAmount } from "../../lib/cases";
import type { Resolved } from "../../lib/effective-policy";
import { countsAlike } from "../../lib/day-counts";
import { countsEveryDay, type Unit } from "../../lib/unit-facts";
import {
  amountText,
  type ArrivalSetting,
  type ArrivalUnit,
  type CountingPer,
  dayCountSetBy,
  dayUnitOf,
  leaveYearUnitOf,
  familyDefaults,
  givesWholeLastYearFrom,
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
  tiersFrom,
  type Type,
  type TypeSettings,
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
import { fieldsOf } from "../../lib/form-fields";
import {
  FieldError,
  AmountInput,
  Buttons,
  FormError,
  StickyFoot,
  HiddenFields,
  Suggestion,
} from "./dialog-parts";
import {
  amountOf,
  countsPerYear,
  handBackLabel,
  type Listing,
  lowerFirst,
  perArrivalOf,
  perOccasionOf,
  perRollingOf,
  typedOf,
  type NamedPolicy,
  type Typed,
} from "./dialog-values";
import { ArrivalFields } from "./arrival-fields";
import { BackdatingFields } from "./backdating-fields";
import { CarryOverFields } from "./carry-over-fields";
import { EffectsNotes } from "./counting-effects-note";
import { CountingFields } from "./counting-fields";
import { AccrualField } from "./accrual-field";
import { ProRateField } from "./pro-rate-field";
import { useDayCount } from "./use-day-count";
import { useTypeEffects } from "./use-type-effects";
import { useProRating } from "./use-pro-rating";
import { WholeFirstYearField } from "./whole-first-year-field";
import {
  type WholeLastYearChoice,
  WholeLastYearField,
} from "./whole-last-year-field";
import { DroppedNote } from "./dropped-note";
import { freshArrival, freshOccasion, freshRolling } from "./fresh-settings";
import { OccasionFields } from "./occasion-fields";
import { CanBeTakenField, type CanBeTakenChoice } from "./can-be-taken-field";
import { PausedByFields } from "./paused-by-fields";
import { RollingFields } from "./rolling-fields";
import { WaitingPeriodFields } from "./waiting-period-fields";
import { atStart, inText } from "../../lib/place-names";
import { useDialogScroll, usePageForm } from "./page-form";

/**
 * The form inside `TypeSettingsDialog`, or, with `check`, checking its
 * fields for a Policy set up in one go, writing nothing, with no hand
 * back or withdraw.
 */
export function TypeSettingsForm({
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
  replaces,
  shown,
  typedBefore,
  onList,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  types: readonly Type[];
  leaveYear: LeaveYear;
  /** Goes on to list its Cases, saving nothing yet. */
  onList: (listing: Listing, typed: boolean) => void;
  /** Whether it shows: it's kept, hidden, while its Cases are listed. */
  shown: boolean;
  /** Whether anything in its Cases has changed, listed before. */
  typedBefore: boolean;
  close: () => void;
  check?: FormCheck<TypeSettings>;
  standardDay: number;
  fullTimeWeek: FullTimeWeek | null;
  yearsScaleUp: boolean;
  replaces: boolean;
}) {
  const id = useId();
  const { fetcher, saving, invalid, errors, values } = useDialogForm(
    close,
    check,
  );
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
  const ownUnit = ownInherits ? inherited : unitOf(initial);
  const inheritsNow =
    inheritable &&
    !setsOwnUnit(initial.counting.per) &&
    (ownInherits || entry === undefined || entry === "withdrawn");
  const [inherits, setInherits] = useState(
    values ? values.unit === inheritUnit : inheritsNow,
  );
  const [unit, setUnit] = useState<Unit>(
    values?.unit === inheritUnit
      ? ((values.inheritedUnit as LeaveYearUnit | undefined) ?? inherited)
      : ((values?.unit as Unit | undefined) ?? ownUnit),
  );
  const { dayCount, onDayCount } = useDayCount(values, initial);
  const dayUnit = dayUnitOf(unit);
  const abovePerYear = above && perYearOf(above.settings);
  const aboveRolling = above && perRollingOf(above.settings);
  const aboveOccasion = above && perOccasionOf(above.settings);
  const aboveArrival = above && perArrivalOf(above.settings);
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
  const kept = ownDialogParts(standing, { counts, unit, byCase });
  // Listed next, where there's no list yet, or not in this unit; and for a
  // Policy set up in one go, which has no Cases row, always.
  const listsNext =
    counts === "occasion" &&
    byCase &&
    (check !== undefined || !cases || occasion.blank);
  const { form, isTyped } = usePageForm({
    saving,
    invalid,
    listsNext,
    hasSteps: counts === "leaveYear",
    shown,
    typedBefore,
  });
  const scroll = useDialogScroll("max-h-[60vh] overflow-y-auto");
  const effectsScroll = useDialogScroll("max-h-[30vh] overflow-y-auto");
  const tiersAfresh = (perYear ?? abovePerYear)?.carryOver.tiers;
  const [allowance, setAllowance] = useState<Typed>(
    values
      ? {
          value: values.allowance ?? "",
          minutes: values.allowanceMinutes ?? "",
        }
      : typedOf(perYear?.allowance ?? 0, unit),
  );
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
    } else if (setsOwnUnit(counts)) {
      changeUnit(countsEveryDay(unit) ? "days" : unit);
    }
  };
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
  const [wholeLastYear, setWholeLastYear] = useState(
    ((values ? values.wholeLastYearFrom : ownPerYear?.wholeLastYearFrom) ??
      (policy.country === null ? "off" : "inherit")) as WholeLastYearChoice,
  );
  const [canBeTaken, setCanBeTaken] = useState(
    ((values ? values.canBeTaken : ownPerYear?.canBeTaken) ??
      (policy.country === null ? "asEarned" : "inherit")) as CanBeTakenChoice,
  );
  const upfront = !monthly;
  const effects = useTypeEffects({
    form,
    type,
    policy,
    entry,
    above,
    counts,
    unit,
    runs,
    wholeLastYearFrom:
      counts === "leaveYear" && upfront
        ? givesWholeLastYearFrom({
            wholeLastYearFrom:
              wholeLastYear === "inherit"
                ? abovePerYear?.wholeLastYearFrom
                : wholeLastYear,
          })
        : undefined,
    taking:
      counts === "leaveYear"
        ? {
            accrual: monthly ? "monthly" : "upfront",
            canBeTaken:
              canBeTaken === "inherit" ? abovePerYear?.canBeTaken : canBeTaken,
          }
        : undefined,
    withdraws,
    replaces,
    countsOtherwise:
      counts !== initial.counting.per ||
      unit !== ownUnit ||
      inherits !== inheritsNow ||
      !countsAlike(
        { unit, dayCount },
        { unit: ownUnit, dayCount: dayCountSetBy(initial) },
      ),
    paused: saving,
    action: check?.action,
  });
  // Checking a Policy's setting saves nothing: adding the Policy waits.
  const waiting = !check && effects.working;

  return (
    <fetcher.Form
      ref={form}
      method="post"
      action={check?.action}
      // The action is the authority, its errors shown by each field.
      noValidate
      onSubmit={(event) => {
        if (!listsNext && !waiting) return;
        event.preventDefault();
        // However it's sent, with Enter too.
        if (waiting) return;
        const sends = fieldsOf(event.currentTarget);
        onList(
          {
            sends,
            unit,
            dayCount,
            cases: cases ?? [],
            blank: occasion.blank && cases !== undefined,
          },
          isTyped(),
        );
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
      <div className={cn("-mx-1 flex flex-col gap-4 px-1", scroll)}>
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
          dayCount={dayCount}
          onDayCount={onDayCount}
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
                {above
                  ? `${atStart(inText(above.from.name))} gives`
                  : "Now it gives"}{" "}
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
                        unit: leaveYearUnitOf(aboveUnit),
                      })
                    : referenceOccasion && counts === "occasion"
                      ? lowerFirst(occasionAmountText(referenceOccasion))
                      : referenceArrival!.allowance === null
                        ? "no limit but the Window"
                        : `${amountText(referenceArrival!.allowance, aboveUnit)} an Arrival`}
                . Counted in {unitNames[unit].toLowerCase()},{" "}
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
                <CanBeTakenField
                  id={`${id}-can-be-taken`}
                  isDefault={policy.country === null}
                  own={ownPerYear?.canBeTaken}
                  above={abovePerYear?.canBeTaken}
                  monthly={monthly}
                  chosen={canBeTaken}
                  onChosen={setCanBeTaken}
                  error={errors.canBeTaken}
                />
                <PausedByFields
                  type={type}
                  types={types}
                  monthly={monthly}
                  pausers={pausers}
                  onPausers={setPausers}
                />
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
                {upfront && (
                  <WholeLastYearField
                    id={`${id}-whole-last-year`}
                    isDefault={policy.country === null}
                    own={ownPerYear?.wholeLastYearFrom}
                    above={abovePerYear?.wholeLastYearFrom}
                    chosen={wholeLastYear}
                    onChosen={setWholeLastYear}
                    allowance={amountOf(allowance, unit)}
                    unit={unit}
                    error={errors.wholeLastYearFrom}
                  />
                )}
                {countsEveryDay(unit) ? (
                  <p className="text-xs text-muted-foreground">
                    The same whatever a Worker’s Working pattern, as their days
                    off count too.
                  </p>
                ) : (
                  <ProRateField
                    {...proRating}
                    allowance={amountOf(allowance, unit)}
                    unit={dayUnit}
                    fullTimeWeek={fullTimeWeek}
                    standardDay={standardDay}
                  />
                )}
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
                  unit={leaveYearUnitOf(unit)}
                  suggestion={suggest(
                    typeof referencePerYear?.carryOver.tiers[0].cap === "number"
                      ? referencePerYear.carryOver.tiers[0].cap
                      : undefined,
                  )}
                />
              </>
            )}
            {counts === "rolling" && (
              <RollingFields
                key={unit}
                unit={leaveYearUnitOf(unit)}
                dayCount={dayCount}
                initial={rollingIn(leaveYearUnitOf(unit)).setting}
                blank={rollingIn(leaveYearUnitOf(unit)).blank}
                runs={runs}
                onRuns={setRuns}
                values={values}
                errors={errors}
                suggestion={allowanceSuggestion}
                above={
                  aboveRolling && above
                    ? {
                        name: above.from.name,
                        setting: {
                          ...aboveRolling,
                          unit: leaveYearUnitOf(unitOf(above.settings)),
                        },
                      }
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
                dayCount={dayCount}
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
                key={unit}
                unit={unit}
                dayCount={dayCount}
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
          <FieldError>{errors.backdating}</FieldError>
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
      <StickyFoot>
        {/* No taller than leaves room for the fields, whatever it says. */}
        <div className={cn("flex flex-col gap-4 empty:hidden", effectsScroll)}>
          <EffectsNotes type={type} effects={effects} />
        </div>
        <FormError>{errors.form}</FormError>
        <Buttons
          saving={saving}
          waiting={waiting}
          label={listsNext ? "Next: list the Cases" : check ? "Done" : "Save"}
          onCancel={close}
        >
          {!check && entry !== undefined && (
            <Button
              type="button"
              variant="outline"
              disabled={saving || waiting}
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
              disabled={saving || waiting}
              onClick={() =>
                void fetcher.submit(
                  { intent: "withdraw-type", typeId: type.id },
                  { method: "post" },
                )
              }
            >
              Withdraw in {inText(policy.name)}
            </Button>
          )}
        </Buttons>
      </StickyFoot>
    </fetcher.Form>
  );
}
