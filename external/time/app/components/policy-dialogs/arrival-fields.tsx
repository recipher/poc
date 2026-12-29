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

import type { DayCount } from "../../lib/day-counts";
import { arrivalLessThan, windowExampleText } from "../../lib/arrivals";
import {
  type ArrivalUnit,
  mostBlocksLimit,
  mostWindowOpensWeeks,
  windowCloseUnits,
  type ArrivalSetting,
  type WindowCloseUnit,
  type WindowSetting,
} from "../../lib/policies";
import { tickClass } from "../../lib/dialog-form";
import { AmountInput, LessThanNote, Suggestion } from "./dialog-parts";
import { amountOf, typedOf, type Typed } from "./dialog-values";

const windowCloseUnitNames = {
  weeks: "weeks",
  months: "months",
  years: "years",
} as const satisfies Record<WindowCloseUnit, string>;

const typed = (value: string) =>
  value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : null;

export function ArrivalFields({
  unit,
  dayCount,
  initial,
  values,
  errors,
  above,
  suggestion,
  blank = false,
}: {
  unit: ArrivalUnit;
  dayCount: DayCount;
  blank?: boolean;
  initial: ArrivalSetting;
  values: Record<string, string> | undefined;
  errors: Partial<Record<string, string>>;
  above: { name: string; setting: ArrivalSetting } | undefined;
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
  const fresh = { weeks: 12, days: 12, hours: null, calendarDays: 12 }[unit];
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
            dayCount,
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
                {
                  weeks: "Whole weeks; 0 for none",
                  days: "In half days; 0 for none",
                  hours: "Hours and minutes; 0 for none",
                  calendarDays: "Whole calendar days; 0 for none",
                }[unit]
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
      {above && <LessThanNote name={above.name} less={less} />}
    </>
  );
}
