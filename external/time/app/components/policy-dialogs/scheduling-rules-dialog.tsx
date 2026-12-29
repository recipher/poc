import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { type ReactNode, useId, useRef, useState } from "react";

import {
  dayCountOf,
  dayCountText,
  daysCountedAWeek,
} from "../../lib/day-counts";
import type { Resolved } from "../../lib/effective-policy";
import {
  byCounting,
  type FullTimeWeek,
  leaveYearUnitOf,
  type PolicyEntry,
  type Type,
  workingUnitOf,
} from "../../lib/policies";
import { type LeaveYear, monthNames } from "../../lib/leave-year-setting";
import {
  contradictionsOf,
  type GivenAllowance,
  hasRuleLength,
  isBlockRequirement,
  isNotice,
  isRequirement,
  type LimitRule,
  limitKinds,
  type Requirement,
  requirementKinds,
  ruleKindNames,
  ruleText,
  schedulingRuleOf,
  type SchedulingRule,
  type SchedulingRuleKind,
  type SchedulingRuleUnit,
  totalOverAllowanceOf,
} from "../../lib/scheduling";
import {
  type DayMonth,
  daysInMonth,
  isSeason,
  type Season,
  seasonExampleText,
} from "../../lib/seasons";
import { tickClass, useDialogForm } from "../../lib/dialog-form";
import { Buttons, FormDialog, FormError } from "./dialog-parts";
import { titleName, type NamedPolicy } from "./dialog-values";
import { inText, possessive } from "../../lib/place-names";

/**
 * Where a new rule of each kind starts: France's and Belgium's 2 weeks in
 * one go, Denmark's 4 weeks in the Leave year, France's 4 weeks at most,
 * Denmark's 1 week at least, and
 * Denmark's month's notice.
 */
const freshLength = {
  requirement: { amount: 2, unit: "weeks" },
  total: { amount: 4, unit: "weeks" },
  mostInOneBlock: { amount: 4, unit: "weeks" },
  shortestBlock: { amount: 1, unit: "weeks" },
  notice: { amount: 1, unit: "months" },
} as const satisfies Record<SchedulingRuleKind, SchedulingRule["length"]>;

/** What the "Kind of Requirement" select calls each. */
const requirementKindNames = {
  requirement: "In one go",
  total: "In total",
} as const satisfies Record<Requirement["kind"], string>;

/** The units each kind's length may be in, as its select offers them. */
const unitsOf = (kind: SchedulingRuleKind): [SchedulingRuleUnit, string][] =>
  kind === "notice"
    ? [
        ["days", "Days"],
        ["weeks", "Weeks"],
        ["months", "Months"],
      ]
    : [
        ["days", "Days"],
        ["weeks", "Weeks"],
      ];

/** Where a Season starts when "Between" is ticked: France's summer. */
const freshSeason: Season = {
  from: { day: 1, month: 5 },
  to: { day: 31, month: 10 },
};

/**
 * A rule as the dialog edits it: its kind, a Requirement's id and Season,
 * the Requirement a notice is tied to, its length as typed, and a key.
 */
interface Editing {
  key: number;
  kind: SchedulingRuleKind;
  id: string;
  amount: string;
  unit: SchedulingRuleUnit;
  season?: Season;
  tiedTo?: string;
}

/** What an edited rule comes to, its amount `NaN` while it isn't a number. */
// The select offers months for notice alone.
const ruleOf = ({
  kind,
  id,
  amount,
  unit,
  season,
  tiedTo,
}: Editing): SchedulingRule =>
  schedulingRuleOf(
    kind,
    {
      amount: amount.trim() === "" ? Number.NaN : Number(amount),
      unit,
    } as SchedulingRule["length"],
    id,
    season,
    tiedTo,
  );

/**
 * The column every row's button sits in, Add and Remove alike, so their
 * edges line up; a row without one pads past it, and each row's selects
 * end 12px (`gap-3`) short of it.
 */
const buttonColumn = "w-20 shrink-0";
const pastButtonColumn = "pr-23";

/** Whether a rule of `kind` is a Requirement, not a Limit. */
const isRequirementKind = (
  kind: SchedulingRuleKind,
): kind is Requirement["kind"] =>
  (requirementKinds as readonly string[]).includes(kind);

/** The "For" select's value for notice held for any Time off. */
const anyTimeOff = "any";

/**
 * Sets `type`'s Scheduling rules in `policy` (ADR 0099): its Requirements,
 * any number in one go and one total at most, and its Limits, each a kind
 * chosen from a select, a Requirement's or a Limit on a Block's length in
 * days (whole and half)
 * or whole weeks, notice's in whole days, weeks or months, edited in
 * place, removable, its card sentence shown under it as it's typed. A new
 * Requirement gets its id here, kept from then on, and "Between" gives it
 * one in one go a Season, from a day and month to another, the days
 * following the
 * month, shown in dates for the Leave year open `today` on `leaveYear`.
 * Contradictions, and a total more than the Allowance, draw an amber note
 * and still save. For a Type in calendar days it says what a day and a week
 * of a rule are. Where `policy` sets none of the Type's settings, saving
 * copies the rest from the layer above, which it says. An empty list saves, overriding the layer
 * above.
 */
export function SchedulingRulesDialog({
  type,
  policy,
  entry,
  above,
  leaveYear,
  standardDay,
  fullTimeWeek,
  today,
  open,
  onOpenChange,
  notReached,
}: {
  type: Type;
  policy: NamedPolicy;
  /** Where the Policy's stack starts a Leave year. */
  leaveYear: LeaveYear;
  /** What a day and a week come to there, to weigh a total by. */
  standardDay: number;
  fullTimeWeek: FullTimeWeek | null;
  today: string;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give, and which Policy that comes from. */
  above: Resolved<NamedPolicy> | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The Accounts, by name, whose Workers a Region Policy won't reach for it. */
  notReached?: readonly string[];
}) {
  const close = () => onOpenChange(false);
  const settings = entry && entry !== "withdrawn" ? entry : above?.settings;
  const perYear =
    settings &&
    byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (counting) => counting,
      rolling: () => undefined,
      occasion: () => undefined,
      arrival: () => undefined,
    });
  const note =
    above &&
    (entry === undefined
      ? `Saving sets all of ${type.name}’s settings in ${titleName(policy)}, copied from ${inText(above.from.name)}: later changes there won’t reach it.`
      : `${type.name} is set in ${titleName(policy)}. To use ${possessive(above.from.name)} Scheduling rules again, hand back all of its settings from its own cell.`);
  const inherited = above ? workingUnitOf(above.settings) : "days";
  return (
    <FormDialog
      notReached={notReached}
      open={open}
      onOpenChange={onOpenChange}
      title={`${type.name}’s Scheduling rules in ${titleName(policy)}`}
      description={`When and in what shape ${type.name} is taken. None is ever refused: each is shown to the Worker and their Approvers.`}
    >
      {open && perYear && (
        <SchedulingRulesForm
          type={type}
          rules={perYear.schedulingRules ?? []}
          given={{
            allowance: perYear.allowance,
            steps: perYear.steps,
            unit: leaveYearUnitOf(perYear.unit ?? inherited),
            dayCount: perYear.dayCount,
            standardDay,
            fullTimeWeek,
          }}
          example={(season) => seasonExampleText(season, leaveYear, today)}
          note={note}
          close={close}
        />
      )}
    </FormDialog>
  );
}

function SchedulingRulesForm({
  type,
  rules,
  given,
  example,
  note,
  close,
}: {
  type: Type;
  /** A Season in dates, for the Leave year open now. */
  example: (season: Season) => string;
  rules: readonly SchedulingRule[];
  /** What it gives a Leave year, to compare a total with. */
  given: GivenAllowance;
  note: string | undefined;
  close: () => void;
}) {
  const id = useId();
  const { fetcher, saving, errors } = useDialogForm(close);
  const next = useRef(rules.length);
  const [editing, setEditing] = useState<Editing[]>(() =>
    rules.map((rule, key) => ({
      key,
      kind: rule.kind,
      id: isRequirement(rule) ? rule.id : "",
      amount: String(rule.length.amount),
      unit: rule.length.unit,
      ...(isBlockRequirement(rule) && rule.season && { season: rule.season }),
      ...(isNotice(rule) &&
        rule.tiedTo !== undefined && { tiedTo: rule.tiedTo }),
    })),
  );
  const [kind, setKind] = useState<LimitRule["kind"]>("mostInOneBlock");
  const [asks, setAsks] = useState<Requirement["kind"]>("requirement");
  const change = (key: number, to: Partial<Editing>) =>
    setEditing((all) =>
      all.map((rule) => (rule.key === key ? { ...rule, ...to } : rule)),
    );
  const add = (kind: SchedulingRuleKind) =>
    setEditing((all) => [
      ...all,
      {
        key: next.current++,
        kind,
        id: isRequirementKind(kind) ? crypto.randomUUID() : "",
        amount: String(freshLength[kind].amount),
        unit: freshLength[kind].unit,
      },
    ]);
  // A Requirement removed takes the notice tied to it along.
  const remove = (key: number) =>
    setEditing((all) => {
      const removed = all.find((rule) => rule.key === key);
      return all.filter(
        (rule) =>
          rule.key !== key &&
          !(
            removed?.kind === "requirement" &&
            rule.kind === "notice" &&
            rule.tiedTo === removed.id
          ),
      );
    });
  const dayCount = dayCountOf(given);
  const inCalendarDays = dayCount !== undefined;
  const requirements = editing.filter(({ kind }) => isRequirementKind(kind));
  const limits = editing.filter(({ kind }) => !isRequirementKind(kind));
  // A Type has one total at most.
  const hasTotal = requirements.some(({ kind }) => kind === "total");
  const adding = hasTotal ? "requirement" : asks;
  // Requirements first, then Limits, each in its order.
  const sent = [...requirements, ...limits].map(ruleOf);
  // Each Requirement in one go by its sentence, as notice's "For" offers
  // them: notice is never tied to a total.
  const forOptions = requirements
    .filter(({ kind }) => kind === "requirement")
    .map((rule) => {
      const requirement = ruleOf(rule);
      return {
        id: rule.id,
        name: hasRuleLength(requirement)
          ? ruleText(requirement, [], inCalendarDays)
          : ruleKindNames.requirement,
      };
    });
  /** The notice tied to the Requirement `id`, in its sentence, if any. */
  const tiedNotice = (id: string) => {
    const notice = limits.find(
      (rule) => rule.kind === "notice" && rule.tiedTo === id,
    );
    const edited = notice && ruleOf(notice);
    return edited && hasRuleLength(edited)
      ? ruleText(edited, sent, inCalendarDays)
      : undefined;
  };
  const measured = sent.filter(hasRuleLength);
  const notes = [
    ...contradictionsOf(measured, dayCount),
    ...totalOverAllowanceOf(measured, given),
  ];
  return (
    <fetcher.Form
      method="post"
      // The action is the authority, its errors shown under the rules.
      noValidate
      aria-label={`${type.name}’s Scheduling rules`}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="intent" value="set-type" />
      <input type="hidden" name="typeId" value={type.id} />
      <input type="hidden" name="part" value="schedulingRules" />
      <input
        type="hidden"
        name="schedulingRules"
        value={JSON.stringify(sent)}
      />
      {dayCount && (
        <p className="text-xs text-muted-foreground">
          {type.name} is in calendar days, counting {dayCountText(dayCount)}: a
          day here is one it counts, and a week is {daysCountedAWeek(dayCount)}{" "}
          of them. Notice is in ordinary days, weeks and months.
        </p>
      )}
      <section
        aria-labelledby={`${id}-requirements`}
        className="flex flex-col gap-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`${id}-requirements`} className="text-sm font-medium">
            Requirements
          </h3>
          <div className="flex items-center gap-3">
            <Select
              value={adding}
              onValueChange={(value) => setAsks(value as Requirement["kind"])}
            >
              <SelectTrigger aria-label="Kind of Requirement" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {requirementKinds.map((option) => (
                  <SelectItem
                    key={option}
                    value={option}
                    disabled={option === "total" && hasTotal}
                  >
                    {requirementKindNames[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <AddButton label="Add a Requirement" onAdd={() => add(adding)} />
          </div>
        </div>
        {requirements.length === 0 ? (
          <p className="text-xs text-muted-foreground">None.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {requirements.map((rule) => (
              <RuleRow
                key={rule.key}
                rule={rule}
                rules={sent}
                inCalendarDays={inCalendarDays}
                onChange={(to) => change(rule.key, to)}
                onRemove={() => remove(rule.key)}
              >
                {rule.kind === "requirement" && (
                  <SeasonFields
                    season={rule.season}
                    example={example}
                    onChange={(season) => change(rule.key, { season })}
                  />
                )}
                {tiedNotice(rule.id) && (
                  <p className="text-xs font-medium text-amber-700">
                    Removing this Requirement removes {tiedNotice(rule.id)} too.
                  </p>
                )}
              </RuleRow>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby={`${id}-limits`} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id={`${id}-limits`} className="text-sm font-medium">
            Limits
          </h3>
          <div className="flex items-center gap-3">
            <Select
              value={kind}
              onValueChange={(value) => setKind(value as LimitRule["kind"])}
            >
              <SelectTrigger aria-label="Kind of Limit" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {limitKinds.map((option) => (
                  <SelectItem key={option} value={option}>
                    {ruleKindNames[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <AddButton label="Add a Limit" onAdd={() => add(kind)} />
          </div>
        </div>
        {limits.length === 0 ? (
          <p className="text-xs text-muted-foreground">None.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {limits.map((rule) => (
              <RuleRow
                key={rule.key}
                rule={rule}
                rules={sent}
                inCalendarDays={inCalendarDays}
                onChange={(to) => change(rule.key, to)}
                onRemove={() => remove(rule.key)}
              >
                {rule.kind === "notice" && (
                  <NoticeFor
                    tiedTo={rule.tiedTo}
                    options={forOptions}
                    onChange={(tiedTo) => change(rule.key, { tiedTo })}
                  />
                )}
              </RuleRow>
            ))}
          </ul>
        )}
      </section>
      {editing.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Saving with none sets none here, whatever the layer above says.
        </p>
      )}
      {notes.map((line) => (
        <p key={line} className="text-xs font-medium text-amber-700">
          {line}
        </p>
      ))}
      {errors.schedulingRules && (
        <p className="text-xs font-medium text-destructive">
          {errors.schedulingRules}
        </p>
      )}
      {note && <p className="text-xs font-medium text-amber-700">{note}</p>}
      <FormError>{errors.form}</FormError>
      <Buttons saving={saving} onCancel={close} />
    </fetcher.Form>
  );
}

/** A section's Add button, named for what it adds. */
function AddButton({ label, onAdd }: { label: string; onAdd: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={buttonColumn}
      aria-label={label}
      onClick={onAdd}
    >
      <PlusIcon aria-hidden className="size-4" />
      Add
    </Button>
  );
}

/**
 * A Requirement's Season: a "Between" tick that opens a day and a month
 * to start on and a day and a month to end on, each day's choices
 * following its month, never 29 February, and the Season in dates for
 * the Leave year open now.
 */
function SeasonFields({
  season,
  example,
  onChange,
}: {
  season: Season | undefined;
  example: (season: Season) => string;
  onChange: (season: Season | undefined) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className={`flex flex-wrap items-center gap-3 ${pastButtonColumn}`}>
        <label className="mr-auto flex w-36 items-center gap-2">
          <input
            type="checkbox"
            className={tickClass}
            checked={season !== undefined}
            onChange={(event) =>
              onChange(event.target.checked ? freshSeason : undefined)
            }
          />
          Between
        </label>
        {season && (
          <DayMonthPicker
            label="From"
            value={season.from}
            onChange={(from) => onChange({ ...season, from })}
          />
        )}
      </div>
      {season && (
        // "and" under "Between", the end lined up under the start.
        <div
          className={`flex flex-wrap items-center gap-3 ${pastButtonColumn}`}
        >
          <span className="mr-auto w-36 pl-6">and</span>
          <DayMonthPicker
            label="To"
            value={season.to}
            onChange={(to) => onChange({ ...season, to })}
          />
        </div>
      )}
      {season && isSeason(season) && (
        <p className="text-xs text-muted-foreground">{example(season)}</p>
      )}
    </div>
  );
}

/**
 * A day and a month, `label` naming both ("From day", "From month"): the
 * days as many as the month has, never 29 February, a day past the end
 * of a newly chosen month moved to its last.
 */
function DayMonthPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: DayMonth;
  onChange: (value: DayMonth) => void;
}) {
  const days = daysInMonth(value.month);
  return (
    <span className="flex items-center gap-1.5">
      <Select
        value={String(value.day)}
        onValueChange={(day) => onChange({ ...value, day: Number(day) })}
      >
        <SelectTrigger aria-label={`${label} day`} className="w-16">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: days }, (_, index) => (
            <SelectItem key={index} value={String(index + 1)}>
              {index + 1}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={String(value.month)}
        onValueChange={(chosen) => {
          const month = Number(chosen);
          onChange({ month, day: Math.min(value.day, daysInMonth(month)) });
        }}
      >
        <SelectTrigger aria-label={`${label} month`} className="w-32">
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
    </span>
  );
}

/**
 * What notice holds for: "Any Time off", or one of the Type's
 * Requirements, each by its sentence.
 */
function NoticeFor({
  tiedTo,
  options,
  onChange,
}: {
  tiedTo: string | undefined;
  options: readonly { id: string; name: string }[];
  onChange: (tiedTo: string | undefined) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-36">For</span>
      <Select
        value={tiedTo ?? anyTimeOff}
        onValueChange={(value) =>
          onChange(value === anyTimeOff ? undefined : value)
        }
      >
        <SelectTrigger aria-label="Notice for" className="w-80">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={anyTimeOff}>Any Time off</SelectItem>
          {options.map(({ id, name }) => (
            <SelectItem key={id} value={id}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * One rule, edited in place: its kind's name, its length and unit, Remove,
 * what else its kind has (`children`), and its card sentence under it,
 * among `rules`, once its length is one a rule may have.
 */
function RuleRow({
  rule,
  rules,
  inCalendarDays,
  onChange,
  onRemove,
  children,
}: {
  rule: Editing;
  rules: readonly SchedulingRule[];
  /** Whether its Type counts in calendar days, which are whole. */
  inCalendarDays: boolean;
  onChange: (to: Partial<Editing>) => void;
  onRemove: () => void;
  children?: ReactNode;
}) {
  const name = ruleKindNames[rule.kind];
  const edited = ruleOf(rule);
  // Calendar days are whole (ADR 0119), as notice is.
  const halves = rule.kind !== "notice" && !inCalendarDays;
  return (
    <li className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="mr-auto w-36 font-medium">{name}</span>
        <span className="flex items-center gap-1.5">
          <Input
            type="number"
            inputMode="decimal"
            min={halves ? 0.5 : 1}
            step={halves && rule.unit !== "weeks" ? 0.5 : 1}
            aria-label={`${name} length`}
            className="w-20"
            value={rule.amount}
            onChange={(event) => onChange({ amount: event.target.value })}
          />
          <Select
            value={rule.unit}
            onValueChange={(value) =>
              onChange({ unit: value as SchedulingRuleUnit })
            }
          >
            <SelectTrigger aria-label={`${name} in`} className="w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {unitsOf(rule.kind).map(([unit, label]) => (
                <SelectItem key={unit} value={unit}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          // At the row's end, under the section's Add.
          className={buttonColumn}
          aria-label={`Remove ${name}`}
          onClick={onRemove}
        >
          Remove
        </Button>
      </div>
      {children}
      {hasRuleLength(edited) && (
        <p className="text-xs text-muted-foreground">
          {ruleText(edited, rules, inCalendarDays)}
        </p>
      )}
    </li>
  );
}
