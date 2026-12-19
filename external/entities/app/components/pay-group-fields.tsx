import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { DatePicker } from "@poc/ui/components/date-picker";
import { Input } from "@poc/ui/components/input";
import { formatDate } from "@poc/ui/lib/date";
import type { Country } from "@poc/ui/lib/countries";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  oneOf,
  wholeNumberUpTo,
  type PayGroupField as Field,
} from "../lib/pay-group-checks";
import {
  isCounted,
  isCountedInMonths,
  monthPlacements,
  payDateRuleKinds,
  payFrequencies,
  payFrequencyNames,
  payPeriodDays,
  takesDayOfMonth,
  weekdayPlacements,
  weekdays,
  type MonthPlacement,
  type PayDateRuleKind,
  type PayFrequency,
  type PayGroup,
  type PayGroupStructure,
  type Weekday,
  fixedHint as payGroupFixedHint,
  type WeekdayPlacement,
} from "../lib/pay-groups";
import type { MilestoneSetKind } from "../lib/milestone-sets";
import type { MilestoneSetOption } from "../lib/pay-group-milestone-sets";
import type { PayrollProvider } from "../lib/payroll-providers";
import { MilestoneSetSelect } from "./milestone-set-select";
import { noSuggestions } from "./no-suggestions";
import { PayrollProviderPicker } from "./payroll-provider-picker";

/** What a `useInlineChecks` gives each of the Pay group's fields. */
type FieldOf = (name: Field) => { name: string; id: string; error?: string };

type PayGroupFieldsProps = {
  /** The form's `useInlineChecks(...).field`, whose fields include the Pay group's. */
  field: FieldOf;
  /**
   * The Pay group, or Supplementary cycle, to edit, its fields filled in;
   * none to add one.
   */
  payGroup?: Editable;
  /** What the last submission sent, if it didn't validate, by field. */
  values?: Record<string, string>;
  /**
   * Whether the name follows the Pay frequency ("Monthly") until the
   * Administrator types their own: by default, only to add one.
   */
  prefillName?: boolean;
  /**
   * The Payroll providers it may name as its own: the open ones, and, to
   * edit one, its own, if that's Archived. None, for a Supplementary
   * cycle's fields, which take its Pay group's Parties, leaves the field
   * out.
   */
  payrollProviders?: readonly PayrollProvider[];
  /** The line of help under the name: by default, a Pay group's. */
  nameHint?: string;
  /**
   * Its Legal Entity's Country, whose Payroll providers come first: the
   * form's field of this name, as Add a legal entity's is chosen, or else
   * `country`.
   */
  countryField?: string;
  country?: Country;
  /**
   * The Milestone sets it may name: the open ones, and, to edit one, its
   * own, if that's Archived. It offers those of its Pay frequency and
   * `milestoneSetKind`.
   */
  milestoneSets: readonly MilestoneSetOption[];
  /**
   * The kind of set its Legal Entity's Pay groups use: Internal for an
   * Internal Legal Entity, External for an Account's. None until Add a
   * legal entity's Belongs to is chosen.
   */
  milestoneSetKind: MilestoneSetKind | undefined;
  /**
   * To edit one, what its Schedules make of the form: its Pay frequency
   * and Period start read-only once it has Live Schedules, and otherwise
   * a warning of the Drafts changing them discards (ADR 0060).
   */
  structure?: PayGroupStructure;
  /** Beneath fields `structure` fixes: by default, a Pay group's. */
  fixedHint?: string;
};

/**
 * What the fields fill in from: a Pay group, or a Supplementary cycle,
 * which has no Payroll provider of its own.
 */
type Editable = Pick<
  PayGroup,
  "name" | "frequency" | "periodStart" | "rule" | "milestoneSetId"
> &
  Partial<Pick<PayGroup, "payrollProviderId">>;

/** Each kind of Pay date rule, as the form offers it. */
const ruleKindLabels = {
  "last-day": "On the last day of the period",
  "days-before-end": "Days before the period ends",
  "days-after-end": "Days after the period ends",
  weekday: "On a weekday",
  "day-of-month": "On a day of the month",
} as const satisfies Record<PayDateRuleKind, string>;

const weekdayLabels = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
} as const satisfies Record<Weekday, string>;

const weekdayPlacementLabels = {
  "last-of-period": "The last in the period",
  "first-after-end": "The first after the period ends",
} as const satisfies Record<WeekdayPlacement, string>;

const monthPlacementLabels = {
  "period-month": "The period’s month",
  "following-month": "The following month",
} as const satisfies Record<MonthPlacement, string>;

/** The same, for a period of several months: its last, or the one after (ADR 0090). */
const lastMonthPlacementLabels = {
  "period-month": "The period’s last month",
  "following-month": "The month after it",
} as const satisfies Record<MonthPlacement, string>;

/** A line of help under each field, which an error replaces. */
const hints: Partial<Record<Field, string>> = {
  payGroupName: "Unique within its legal entity",
  periodStart: "The first day of any of its pay periods",
  ruleDay: "Past a short month’s end, its last day",
};

/** Beneath the Period start of a frequency counted in months (ADR 0090). */
const firstOfMonthHint = "The 1st of a month one of its pay periods starts on";

/** Beneath the fields that feed a Pay group's Live Schedules' dates. */
const keepTheirDates =
  "Live schedules keep their dates: generate again to apply a change";

/** Beneath a Pay frequency and Period start whose change discards Drafts. */
const discardsDrafts = (drafts: number) =>
  `Changing this discards ${drafts} draft schedule${drafts === 1 ? "" : "s"}`;

/**
 * A field Live Schedules fix, read-only, showing `shown`, submitting
 * `value` as `name`.
 */
function Fixed({
  control,
  name,
  value,
  shown,
}: {
  control: FieldControl;
  name: string;
  value: string;
  shown: string;
}) {
  return (
    <>
      <Input {...control} readOnly value={shown} />
      <input type="hidden" name={name} value={value} />
    </>
  );
}

/** A Pay group's fields as its form holds them. */
function valuesOf(payGroup: Editable): Partial<Record<Field, string>> {
  const { name, frequency, periodStart, rule, payrollProviderId } = payGroup;
  return {
    payGroupPayrollProviderId: payrollProviderId ?? "",
    milestoneSetId: payGroup.milestoneSetId ?? "",
    payGroupName: name,
    frequency,
    periodStart: periodStart ?? "",
    ruleKind: rule.kind,
    ...("days" in rule && { ruleDays: String(rule.days) }),
    ...(rule.kind === "weekday" && {
      ruleWeekday: rule.weekday,
      ruleWeekdayPlacement: rule.placement,
    }),
    ...(rule.kind === "day-of-month" && {
      ruleDay: String(rule.day),
      ruleMonth: rule.month,
    }),
  };
}

/** Whether a rule of `kind` takes N days. */
const takesDays = (kind: string) =>
  kind === "days-before-end" || kind === "days-after-end";

/**
 * A choice of `options`, submitted as `name`: the value chosen, or nothing
 * chosen, `placeholder`, for `""`.
 */
function Choice<V extends string>({
  control,
  name,
  placeholder,
  labels,
  options,
  value,
  defaultValue,
  onValueChange,
}: {
  control: FieldControl;
  name: string;
  placeholder: string;
  labels: Record<V, string>;
  options: readonly V[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: V) => void;
}) {
  return (
    <Select
      name={name}
      value={value}
      defaultValue={defaultValue || undefined}
      onValueChange={(chosen) => onValueChange?.(chosen as V)}
    >
      <SelectTrigger {...control} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {labels[option]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * A Pay group's fields, for Add a legal entity's First pay group and the
 * Pay group form: its Name; its Pay frequency; its Period start, only for
 * Weekly, Fortnightly and Four-weekly; its Pay date rule, its kind, then
 * that kind's parameters; its Milestone set, Default first and by default
 * (`MilestoneSetSelect`); and, last, its Payroll provider, "Same as legal
 * entity" first and by default, then any of `payrollProviders`, its Legal
 * Entity's Country's first (ADR 0050). A day of the month is offered only
 * for Monthly, and N days says how many it may be. The name follows the
 * Pay frequency until the Administrator types their own, if `prefillName`.
 *
 * Choosing another Pay frequency clears a rule, or N days, it rules out,
 * and resets the Milestone set to Default, as a set is of one frequency,
 * and flags each: the form's `useInlineChecks` checks it as if it was
 * left, so its error shows, and Save counts it once tried. A change of
 * kind resets a set of the other kind to Default too. The form, with its
 * `useInlineChecks`, checks the fields with `checkPayGroup`; the server's
 * `payGroupInput` is the authority.
 *
 * Once its `structure` is fixed, the Pay frequency and Period start are
 * read-only, saying why, the fields that feed its dates hint that Live
 * Schedules keep them, and it submits `structure` `fixed`, so a refusal
 * can tell a form shown fixed from one an approval overtook.
 */
export function PayGroupFields({
  field,
  payGroup,
  values,
  prefillName = !payGroup,
  payrollProviders,
  nameHint = hints.payGroupName,
  countryField,
  country,
  milestoneSets,
  milestoneSetKind,
  structure,
  fixedHint = payGroupFixedHint,
}: PayGroupFieldsProps) {
  const fixed = structure?.fixed ?? false;
  const structureHint = fixed
    ? fixedHint
    : structure?.drafts
      ? discardsDrafts(structure.drafts)
      : undefined;
  const feedsDates = fixed ? keepTheirDates : undefined;
  const initial = values ?? (payGroup ? valuesOf(payGroup) : {});
  const [frequency, setFrequency] = useState(
    oneOf(payFrequencies, initial.frequency),
  );
  const [name, setName] = useState(initial.payGroupName ?? "");
  const [followsFrequency, setFollowsFrequency] = useState(
    prefillName &&
      (name === "" || (frequency && name === payFrequencyNames[frequency])),
  );
  const [periodStart, setPeriodStart] = useState(initial.periodStart ?? "");
  const [ruleKind, setRuleKind] = useState<string>(initial.ruleKind ?? "");
  const [ruleDays, setRuleDays] = useState(initial.ruleDays ?? "");
  const [milestoneSetId, setMilestoneSetId] = useState(
    initial.milestoneSetId ?? "",
  );
  /** The set the Pay group names already, offered even if it's Archived. */
  const ownMilestoneSet = payGroup?.milestoneSetId;

  /**
   * The fields a change of Pay frequency just cleared, to flag once
   * they've rendered cleared: a `focusout` on each has the form's
   * `useInlineChecks` check it, as leaving it would.
   */
  const toFlag = useRef<Field[]>([]);
  useEffect(() => {
    for (const cleared of toFlag.current.splice(0)) {
      document
        .getElementById(field(cleared).id)
        ?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    }
  });

  function changeFrequency(next: PayFrequency) {
    const cleared: Field[] = [];
    if (ruleKind === "day-of-month" && !takesDayOfMonth(next)) {
      setRuleKind("");
      cleared.push("ruleKind");
    }
    if (
      takesDays(ruleKind) &&
      ruleDays.trim() !== "" &&
      !wholeNumberUpTo(ruleDays, payPeriodDays[next])
    ) {
      setRuleDays("");
      cleared.push("ruleDays");
    }
    if (!isCounted(next)) setPeriodStart("");
    if (next !== frequency) {
      setMilestoneSetId("");
      cleared.push("milestoneSetId");
    }
    if (followsFrequency) setName(payFrequencyNames[next]);
    setFrequency(next);
    toFlag.current = cleared;
  }

  const row = (
    name: Field,
    label: string,
    control: (control: FieldControl) => ReactNode,
    hint = hints[name],
  ) => (
    <FormField
      key={name}
      {...field(name)}
      label={label}
      hint={hint}
      children={control}
    />
  );
  const number = (name: Field) => (control: FieldControl) => (
    <Input
      {...control}
      name={name}
      inputMode="numeric"
      defaultValue={initial[name] ?? ""}
      {...noSuggestions}
    />
  );

  return (
    <>
      {row(
        "payGroupName",
        "Name",
        (control) => (
          <Input
            {...control}
            name="payGroupName"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setFollowsFrequency(prefillName && event.target.value === "");
            }}
            {...noSuggestions}
          />
        ),
        nameHint,
      )}
      {fixed && <input type="hidden" name="structure" value="fixed" />}
      {row(
        "frequency",
        "Pay frequency",
        (control) =>
          fixed && frequency ? (
            <Fixed
              control={control}
              name="frequency"
              value={frequency}
              shown={payFrequencyNames[frequency]}
            />
          ) : (
            <Choice
              control={control}
              name="frequency"
              placeholder="Choose a pay frequency"
              labels={payFrequencyNames}
              options={payFrequencies}
              value={frequency ?? ""}
              onValueChange={changeFrequency}
            />
          ),
        structureHint,
      )}
      {frequency &&
        isCounted(frequency) &&
        row(
          "periodStart",
          "Period start",
          (control) =>
            fixed && periodStart ? (
              <Fixed
                control={control}
                name="periodStart"
                value={periodStart}
                shown={formatDate(periodStart)}
              />
            ) : (
              <DatePicker
                {...control}
                name="periodStart"
                value={periodStart}
                onValueChange={setPeriodStart}
                required
                className="w-full"
              />
            ),
          structureHint ??
            (isCountedInMonths(frequency)
              ? firstOfMonthHint
              : hints.periodStart),
        )}
      {row(
        "ruleKind",
        "Pay date rule",
        (control) => (
          <Choice
            control={control}
            name="ruleKind"
            placeholder="Choose a pay date rule"
            labels={ruleKindLabels}
            // A day of the month only for a period of whole months.
            options={payDateRuleKinds.filter(
              (kind) =>
                kind !== "day-of-month" ||
                (frequency !== undefined && takesDayOfMonth(frequency)),
            )}
            value={ruleKind}
            onValueChange={setRuleKind}
          />
        ),
        feedsDates,
      )}
      {takesDays(ruleKind) &&
        row(
          "ruleDays",
          "Days",
          (control) => (
            <Input
              {...control}
              name="ruleDays"
              inputMode="numeric"
              value={ruleDays}
              onChange={(event) => setRuleDays(event.target.value)}
              {...noSuggestions}
            />
          ),
          frequency && `1 to ${payPeriodDays[frequency]}`,
        )}
      {ruleKind === "weekday" && (
        <>
          {row("ruleWeekday", "Weekday", (control) => (
            <Choice
              control={control}
              name="ruleWeekday"
              placeholder="Choose a weekday"
              labels={weekdayLabels}
              options={weekdays}
              defaultValue={initial.ruleWeekday}
            />
          ))}
          {row("ruleWeekdayPlacement", "Which one", (control) => (
            <Choice
              control={control}
              name="ruleWeekdayPlacement"
              placeholder="Choose which one"
              labels={weekdayPlacementLabels}
              options={weekdayPlacements}
              defaultValue={initial.ruleWeekdayPlacement}
            />
          ))}
        </>
      )}
      {ruleKind === "day-of-month" && (
        <>
          {row("ruleDay", "Day of the month", number("ruleDay"))}
          {row("ruleMonth", "Month", (control) => (
            <Choice
              control={control}
              name="ruleMonth"
              placeholder="Choose which month"
              labels={
                frequency && isCountedInMonths(frequency)
                  ? lastMonthPlacementLabels
                  : monthPlacementLabels
              }
              options={monthPlacements}
              defaultValue={initial.ruleMonth}
            />
          ))}
        </>
      )}
      {row(
        "milestoneSetId",
        "Milestone set",
        (control) => (
          <MilestoneSetSelect
            control={control}
            name="milestoneSetId"
            milestoneSets={milestoneSets}
            frequency={frequency}
            kind={milestoneSetKind}
            own={ownMilestoneSet}
            value={milestoneSetId}
            onValueChange={setMilestoneSetId}
          />
        ),
        feedsDates,
      )}
      {payrollProviders &&
        row(
          "payGroupPayrollProviderId",
          "Payroll provider",
          (control) => (
            <PayrollProviderPicker
              {...control}
              name="payGroupPayrollProviderId"
              none="Same as legal entity"
              payrollProviders={payrollProviders}
              countryField={countryField}
              country={country}
              defaultValue={initial.payGroupPayrollProviderId}
              className="w-full"
            />
          ),
          feedsDates,
        )}
    </>
  );
}
