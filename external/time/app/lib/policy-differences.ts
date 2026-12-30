/**
 * How two Policies differ, setting by setting and Type by Type, as their
 * Workers would have them: a Policy and its Country's template, or two
 * versions of one (ADR 0120). Compared by what the pages say of each, so an
 * id, an order or a unit said twice over is no difference. Pure and
 * client-safe.
 */
import { caseAmountText, listsCases } from "./cases.ts";
import { blocksText, deadlineText } from "./deadlines.ts";
import {
  type PolicyLayer,
  resolveFullTimeWeek,
  resolveHolidays,
  resolveLeaveYear,
  resolveStandardDay,
  resolveTimesheet,
  resolveType,
} from "./effective-policy.ts";
import { leaveYearText } from "./leave-year-setting.ts";
import {
  allowanceText,
  approvalText,
  backdatingText,
  byCounting,
  carryOverText,
  type Counting,
  type CountingPer,
  countsDaysText,
  dayCountSetBy,
  fullTimeWeekText,
  firstYearByMonthText,
  givesFirstYearByMonth,
  givesWholeFirstYear,
  givesWholeLastYearFrom,
  holidaysText,
  canBeTakenText,
  isScaledUp,
  isTakenNextYear,
  proRateText,
  protectorText,
  scaledUpText,
  sentenceCase,
  timesheetText,
  type Type,
  type TypeSettings,
  unitNames,
  unitOf,
  waitingPeriodIn,
  waitingPeriodText,
  wholeFirstYearText,
  wholeLastYearText,
  windowText,
} from "./policies.ts";
import {
  isNotice,
  isRequirement,
  ruleText,
  type SchedulingRule,
} from "./scheduling.ts";
import { countsFromText, stepText } from "./steps-text.ts";
import { durationText } from "./timesheet.ts";
import { countsEveryDay } from "./unit-facts.ts";
import { perArrivalApprovalAndBackdating } from "./type-settings/approval-and-backdating.ts";

/**
 * What one side makes of the other's: each has it, but not the same; only
 * the first has it; or only the second does, so the first leaves it out.
 */
export type DifferenceKind = "different" | "added" | "leftOut";

/** A part of a Type's settings that differs, as each side that has it says it. */
export interface PartDifference {
  part: Part;
  kind: DifferenceKind;
  own?: string;
  other?: string;
}

/** One of the Policy's own settings that differs, as each side says it. */
export interface SettingDifference {
  /** The setting, as the grid heads its row. */
  what: string;
  kind: "different";
  own: string;
  other: string;
}

/** A Type that differs, by the parts that do. */
export interface TypeDifference {
  typeId: string;
  /** The Type's name. */
  what: string;
  kind: DifferenceKind;
  /** What the side without the Type says of it, where one is. */
  absent?: "Withdrawn" | "Not offered";
  /** Every part that differs: all the Type has, where only one side offers it. */
  parts: PartDifference[];
}

export type PolicyDifference = SettingDifference | TypeDifference;

/** The parts of a Type's settings, in the order they're said. */
const partsInOrder = [
  "Allowance",
  "Cases",
  "Steps",
  "Counts in",
  "Pro-rating",
  "Above full-time",
  "Accrual",
  "Can be taken",
  "Paused by",
  "First Leave year",
  "Last Leave year",
  "Waiting period",
  "Window",
  "Deadline",
  "Blocks",
  "Carry-over",
  "Protected days",
  "Scheduling rules",
  "Approval",
  "Backdating",
] as const;
type Part = (typeof partsInOrder)[number];

/** One line of what a Type's settings say. */
interface Line {
  part: Part;
  text: string;
  /** Which of its part's lines it is, matched with the other side's: the only one where missing. */
  key?: string;
  /** Where it comes among its part's lines, by their key. */
  at?: number;
}

type NameOf = (typeId: string) => string | undefined;

/** What each setting of one way of counting says: a new one fails the typecheck until it's here. */
type SaysOf<P extends CountingPer> = {
  [Key in keyof Required<Omit<Extract<Counting, { per: P }>, "per">>]: (
    counting: Extract<Counting, { per: P }>,
    typeName: NameOf,
  ) => Line[];
};

/** A line of `part`, or none where there's no `text`. */
const line = (part: Part, text: string | undefined | null | false): Line[] =>
  text ? [{ part, text }] : [];

const allowanceLine = (counting: Counting) =>
  line("Allowance", allowanceText({ counting }));

/** What it counts in, and in calendar days, which of them. */
const unitLine = (counting: Counting) => {
  const unit = unitOf({ counting });
  const dayCount = dayCountSetBy({ counting });
  return line(
    "Counts in",
    [unitNames[unit], countsDaysText({ unit, dayCount })]
      .filter(Boolean)
      .join(", "),
  );
};

const blocksLine = (setting: { mostBlocks: number | null }) =>
  line("Blocks", setting.mostBlocks !== null && blocksText(setting));

/** Said by another setting's line. */
const saidElsewhere = () => [];

/** A rule's key among a Type's, by what it says, as a Requirement's id is its own Policy's. */
const ruleKey = (rule: SchedulingRule, rules: readonly SchedulingRule[]) => {
  if (rule.kind === "requirement") return ruleText(rule);
  const tied =
    isNotice(rule) &&
    rules.find((one) => isRequirement(one) && one.id === rule.tiedTo);
  return tied ? `${rule.kind}: ${ruleText(tied)}` : rule.kind;
};

const notCounting: SaysOf<"none"> = {
  unit: (counting) => [...allowanceLine(counting), ...unitLine(counting)],
  dayCount: saidElsewhere,
};

const perLeaveYear: SaysOf<"leaveYear"> = {
  // Its Steps have lines of their own.
  allowance: ({ per, allowance, unit, carryOver }) =>
    allowanceLine({ per, allowance, carryOver, ...(unit && { unit }) }),
  steps: ({ steps, unit = "days" }) =>
    steps
      ? [
          ...steps.list.map((step) => ({
            part: "Steps" as const,
            text: stepText(step, unit),
            key: String(step.months),
            at: step.months,
          })),
          {
            part: "Steps",
            text: countsFromText[steps.countFrom],
            key: "countFrom",
            at: Infinity,
          },
        ]
      : [],
  unit: unitLine,
  dayCount: saidElsewhere,
  proRate: ({ proRate, unit }) =>
    line("Pro-rating", !countsEveryDay(unit) && proRateText(proRate)),
  scalesUp: (counting) =>
    line("Above full-time", isScaledUp(counting) && scaledUpText(true)),
  accrual: ({ accrual }) =>
    line("Accrual", accrual === "monthly" ? "Earned monthly" : "Upfront"),
  canBeTaken: (counting) =>
    line(
      "Can be taken",
      isTakenNextYear(counting) && canBeTakenText("nextYear"),
    ),
  // Ignored while it's given upfront.
  pausedBy: ({ accrual, pausedBy = [] }, typeName) =>
    accrual === "monthly"
      ? pausedBy.map((typeId) => ({
          part: "Paused by",
          text: typeName(typeId) ?? typeId,
          key: typeId,
        }))
      : [],
  wholeFirstYear: (counting) => {
    const byMonth = givesFirstYearByMonth(counting);
    return line(
      "First Leave year",
      byMonth
        ? firstYearByMonthText(byMonth, counting.unit ?? "days")
        : givesWholeFirstYear(counting) && wholeFirstYearText(true),
    );
  },
  firstYearByMonth: saidElsewhere,
  wholeLastYearFrom: (counting) => {
    const from = givesWholeLastYearFrom(counting);
    return line("Last Leave year", from && wholeLastYearText(from));
  },
  waitingPeriod: ({ waitingPeriod }) => {
    const set = waitingPeriodIn(waitingPeriod);
    return line(
      "Waiting period",
      set && waitingPeriodText(set).replace("a Waiting period of ", ""),
    );
  },
  carryOver: ({ carryOver, unit = "days" }, typeName) => [
    ...line("Carry-over", carryOverText(carryOver, ", ", unit)),
    ...carryOver.protectedBy.map((protector) => ({
      part: "Protected days" as const,
      text: protectorText(protector, typeName),
      key: protector.typeId,
    })),
  ],
  schedulingRules: ({ schedulingRules = [], unit }) =>
    schedulingRules.map((rule) => ({
      part: "Scheduling rules",
      text: ruleText(rule, schedulingRules, unit === "calendarDays"),
      key: ruleKey(rule, schedulingRules),
    })),
};

const perRollingPeriod: SaysOf<"rolling"> = {
  allowance: allowanceLine,
  length: saidElsewhere,
  runs: saidElsewhere,
  unit: unitLine,
  dayCount: saidElsewhere,
  proRate: ({ proRate, unit }) =>
    line("Pro-rating", !countsEveryDay(unit) && proRateText(proRate)),
};

const perOccasion: SaysOf<"occasion"> = {
  gives: (counting) => {
    const { gives, unit } = counting;
    return [
      ...allowanceLine(counting),
      ...(listsCases(gives)
        ? gives.cases.map((one) => ({
            part: "Cases" as const,
            text: `${one.name}: ${caseAmountText(one, unit)}`,
            key: one.name.trim().toLowerCase(),
          }))
        : [
            ...line(
              "Deadline",
              gives.deadline && sentenceCase(deadlineText(gives.deadline)),
            ),
            ...blocksLine(gives),
          ]),
    ];
  },
  unit: unitLine,
  dayCount: saidElsewhere,
  proRate: ({ proRate, unit }) =>
    line("Pro-rating", !countsEveryDay(unit) && proRateText(proRate)),
};

const perArrival: SaysOf<"arrival"> = {
  allowance: allowanceLine,
  allowanceForSeveral: saidElsewhere,
  unit: unitLine,
  dayCount: saidElsewhere,
  window: ({ window }) => line("Window", windowText(window)),
  mostBlocks: blocksLine,
};

/** Everything `settings`, resolved, say, naming Types by `typeName`. */
function linesOf(settings: TypeSettings, typeName: NameOf): Line[] {
  const said = <P extends CountingPer>(
    says: SaysOf<P>,
    counting: Extract<Counting, { per: P }>,
  ) =>
    Object.values<(of: typeof counting, name: NameOf) => Line[]>(says).flatMap(
      (say) => say(counting, typeName),
    );
  // Fixed for a Type counted per Arrival, whatever's stored.
  const approved =
    settings.counting.per === "arrival"
      ? { ...settings, ...perArrivalApprovalAndBackdating }
      : settings;
  return [
    ...byCounting(settings.counting, {
      none: (counting) => said(notCounting, counting),
      leaveYear: (counting) => said(perLeaveYear, counting),
      rolling: (counting) => said(perRollingPeriod, counting),
      occasion: (counting) => said(perOccasion, counting),
      arrival: (counting) => said(perArrival, counting),
    }),
    ...line("Approval", approvalText(approved)),
    ...line("Backdating", backdatingText(approved)),
  ];
}

/** Where the lines of two sides differ, matched by part and key, in order. */
function partDifferences(
  own: readonly Line[],
  other: readonly Line[],
): PartDifference[] {
  const idOf = ({ part, key = "" }: Line) => `${part} ${key}`;
  const [here, there] = [own, other].map(
    (lines) => new Map(lines.map((one) => [idOf(one), one])),
  ) as [Map<string, Line>, Map<string, Line>];
  return (
    [...new Map([...there, ...here]).keys()]
      .map((id) => ({ own: here.get(id), other: there.get(id) }))
      // A name is the same whatever its capitals.
      .filter(
        ({ own, other }) =>
          own?.text.toLowerCase() !== other?.text.toLowerCase(),
      )
      .map((pair) => ({ ...pair, line: (pair.own ?? pair.other)! }))
      .sort(
        (a, b) =>
          partsInOrder.indexOf(a.line.part) -
            partsInOrder.indexOf(b.line.part) ||
          (a.line.at === b.line.at ? 0 : (a.line.at ?? 0) - (b.line.at ?? 0)),
      )
      .map(({ own, other, line: { part } }) => ({
        part,
        kind: own ? (other ? "different" : "added") : "leftOut",
        ...(own && { own: own.text }),
        ...(other && { other: other.text }),
      }))
  );
}

/** What `stack` comes to for each of a Policy's own settings, as the grid says it. */
function settingsOf(stack: readonly PolicyLayer[], typeName: NameOf) {
  const { minutes } = resolveStandardDay(stack);
  const { fullTimeWeek } = resolveFullTimeWeek(stack);
  return {
    "Leave year starts": leaveYearText(resolveLeaveYear(stack).leaveYear),
    "Standard day": durationText(minutes),
    // By the Standard day where none is set, which its own row says.
    "Full-time week": fullTimeWeek
      ? fullTimeWeekText(fullTimeWeek, minutes)
      : "Working week × Standard day",
    Holidays: holidaysText(resolveHolidays(stack).holidays, typeName),
    Timesheet: timesheetText(resolveTimesheet(stack).timesheet),
  };
}

/** What a stack without the Type with `typeId` says of it. */
const absentFrom = (stack: readonly PolicyLayer[], typeId: string) =>
  stack.some(({ entries }) => entries[typeId] === "withdrawn")
    ? ("Withdrawn" as const)
    : ("Not offered" as const);

/**
 * How `own` differs from `other`: the settings of the Policies themselves,
 * then each of `types` in order, those neither offers and Archived ones
 * aside. Each side is a stack, the Default first and what's compared last,
 * so what either leaves to the layers above is compared as they come to it.
 */
export function policyDifferences(
  own: readonly PolicyLayer[],
  other: readonly PolicyLayer[],
  types: readonly Type[],
): PolicyDifference[] {
  const typeName: NameOf = (typeId) =>
    types.find(({ id }) => id === typeId)?.name;
  const [here, there] = [
    settingsOf(own, typeName),
    settingsOf(other, typeName),
  ];
  const settings = (Object.keys(here) as (keyof typeof here)[])
    .filter((what) => here[what] !== there[what])
    .map((what): SettingDifference => ({
      what,
      kind: "different",
      own: here[what],
      other: there[what],
    }));
  const ofTypes = types
    .filter(({ archived }) => !archived)
    .flatMap(({ id, name }): TypeDifference[] => {
      const mine = resolveType(own, id)?.settings;
      const theirs = resolveType(other, id)?.settings;
      const parts = partDifferences(
        mine ? linesOf(mine, typeName) : [],
        theirs ? linesOf(theirs, typeName) : [],
      );
      if (parts.length === 0) return [];
      return [
        {
          typeId: id,
          what: name,
          kind: mine ? (theirs ? "different" : "added") : "leftOut",
          ...(!(mine && theirs) && {
            absent: absentFrom(mine ? other : own, id),
          }),
          parts,
        },
      ];
    });
  return [...settings, ...ofTypes];
}
