/**
 * How a Type counts per Occasion (ADR 0103): one amount for each, or a list
 * of Cases, each sent, stored and recorded as one amount is, with a name.
 */
import {
  type CaseValues,
  caseField,
  casesValues,
  isSameCase,
  listsCases,
  occasionAmountValues,
  type OccasionCase,
} from "../cases.ts";
import {
  type Deadline,
  deadlineFrom,
  type DeadlineKind,
  deadlineKinds,
} from "../deadlines.ts";
import {
  countsEveryDay,
  type Counting,
  mostBlocksLimit,
  mostCaseNameCharacters,
  mostCases,
  mostWindowClose,
  type OccasionAmount,
  type OccasionGives,
  type OccasionUnit,
  occasionUnits,
  policyMessages as messages,
  type Unit,
  type WindowCloseUnit,
  windowCloseUnits,
} from "../policies.ts";
import {
  amountMessage,
  amountStored,
  isAmount,
  storedAmount,
  wholeIn,
} from "./amounts.ts";
import { chosen, ticked, typedAmount, typedNumber } from "./sent.ts";
import type { Fields, Issue, Setting } from "./setting.ts";

export type PerOccasion = Extract<Counting, { per: "occasion" }>;

/** A Case's `policy_type_cases` row, but for whose it is. */
export interface CaseColumns {
  position: number;
  name: string;
  unit: OccasionUnit;
  allowance: string | null;
  allowanceMinutes: number | null;
  deadlineBy: DeadlineKind | null;
  deadlineCount: number | null;
  deadlineUnit: WindowCloseUnit | null;
  mostBlocks: number | null;
}

/** Its `policy_types` columns, and its Cases' rows, none unless it's by Case. */
export interface OccasionRow {
  occasionByCase: boolean;
  occasionGives: OccasionGives | null;
  occasionAllowance: string | null;
  occasionAllowanceMinutes: number | null;
  occasionDeadlineBy: DeadlineKind | null;
  occasionDeadlineCount: number | null;
  occasionDeadlineUnit: WindowCloseUnit | null;
  occasionMostBlocks: number | null;
  proRate: boolean | null;
  cases: readonly CaseColumns[];
}

/** A number a Change holds, or `null`. */
export const numberOrNull = (value: unknown) =>
  value === null ? null : Number(value);

/**
 * The most Blocks sent, `null` for any number, those that aren't a whole
 * number of them said to `issue`.
 */
export function blocksSent(sent: Fields, issue: Issue) {
  if (!ticked(sent, "blocksLimited")) return null;
  const mostBlocks = typedNumber(sent, "mostBlocks");
  if (!wholeIn(mostBlocks, 1, mostBlocksLimit)) {
    issue("mostBlocks", messages.mostBlocks);
  }
  return mostBlocks!;
}

const amountFields = new Set([
  "noFixedAmount",
  "occasionAllowance",
  "occasionAllowanceMinutes",
  "deadlineBy",
  "deadlineCount",
  "deadlineUnit",
  "blocksLimited",
  "mostBlocks",
]);

/** The Deadline sent, `null` where none is, what's wrong with it said to `issue`. */
function deadlineSent(sent: Fields, issue: Issue): Deadline | null {
  const by = chosen(
    sent,
    "deadlineBy",
    ["none", ...deadlineKinds],
    messages.deadlineBy,
    issue,
  );
  const unit = chosen(
    sent,
    "deadlineUnit",
    windowCloseUnits,
    messages.deadlineUnit,
    issue,
  );
  if (by === undefined || by === "none") return null;
  const count = typedNumber(sent, "deadlineCount");
  if (unit === undefined) issue("deadlineUnit", messages.deadlineUnit);
  else if (!wholeIn(count, 1, mostWindowClose[unit])) {
    issue("deadlineCount", messages.deadlineCount);
  }
  return { by, count: count!, unit: unit! };
}

/** What an Occasion, or a Case of it, is sent as given, in `unit`. */
function amountSent(
  sent: Fields,
  unit: Unit | undefined,
  issue: Issue,
): OccasionAmount {
  const allowance = ticked(sent, "noFixedAmount")
    ? null
    : typedAmount(sent, "occasionAllowance", unit);
  if (allowance !== null && !isAmount(allowance, unit)) {
    issue("occasionAllowance", amountMessage(unit));
  }
  return {
    allowance: allowance!,
    deadline: deadlineSent(sent, issue),
    mostBlocks: blocksSent(sent, issue),
  };
}

/** Whether `one` is a Case as a form sends it, whatever's typed in it. */
function isCaseSent(one: unknown): one is CaseValues {
  if (typeof one !== "object" || one === null || Array.isArray(one)) {
    return false;
  }
  const sent = one as Record<string, unknown>;
  if (
    typeof sent.name !== "string" ||
    [...amountFields].some(
      (field) => sent[field] !== undefined && typeof sent[field] !== "string",
    )
  ) {
    return false;
  }
  const among = (value: unknown, choices: readonly unknown[]) =>
    value === undefined || choices.includes(value);
  return (
    among(sent.deadlineBy, ["none", ...deadlineKinds]) &&
    among(sent.deadlineUnit, windowCloseUnits)
  );
}

/** The list in `cases`, JSON, or nothing where it isn't a list of Cases. */
function listSent({ cases }: Fields): CaseValues[] | undefined {
  if (cases === undefined || cases === "") return [];
  try {
    const list = JSON.parse(cases) as unknown;
    return Array.isArray(list) && list.every(isCaseSent) ? list : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The Cases sent, in `unit`: 1 to 50, each with a name of its own, whatever
 * its capitals. What's wrong with one is said of its field, as `caseField`
 * names it.
 */
function casesSent(
  sent: Fields,
  unit: Unit | undefined,
  issue: Issue,
): OccasionCase[] {
  const list = listSent(sent);
  if (!list || list.length < 1 || list.length > mostCases) {
    issue("cases", messages.cases);
    return [];
  }
  const cases: OccasionCase[] = [];
  list.forEach((one, index) => {
    const wrong: Issue = (field, message) =>
      issue(caseField(index, field), message);
    const name = one.name.trim();
    if (name === "") wrong("name", messages.caseName);
    else if (name.length > mostCaseNameCharacters) {
      wrong("name", messages.shorterCaseName);
    } else if (cases.some((other) => isSameCase(other.name, name))) {
      wrong("name", messages.caseNameTaken);
    }
    cases.push({ name, ...amountSent(one, unit, wrong) });
  });
  return cases;
}

/**
 * What a Change holds of what an Occasion is given: its Deadline and most
 * Blocks only where it has them, so a Change of one with neither reads as
 * it did before there were any.
 */
const changedAmount = ({
  allowance,
  deadline,
  mostBlocks,
}: OccasionAmount) => ({
  allowance,
  ...(deadline && {
    deadline: { by: deadline.by, count: deadline.count, unit: deadline.unit },
  }),
  ...(mostBlocks !== null && { mostBlocks }),
});

/** A Deadline as a Change holds it, or `null` for none. */
function deadlineFromChange(value: unknown): Deadline | null {
  if (typeof value !== "object" || value === null) return null;
  const { by, count, unit } = value as Record<string, unknown>;
  const kind = deadlineKinds.find((known) => known === by);
  const countedIn = windowCloseUnits.find((known) => known === unit);
  return kind && countedIn
    ? { by: kind, count: Number(count), unit: countedIn }
    : null;
}

/** What a Change says an Occasion, or one of its Cases, is given. */
function amountFromChange(value: unknown): OccasionAmount {
  const {
    allowance = null,
    deadline = null,
    mostBlocks = null,
  } = (value ?? {}) as Record<string, unknown>;
  return {
    allowance: numberOrNull(allowance),
    deadline: deadlineFromChange(deadline),
    mostBlocks: numberOrNull(mostBlocks),
  };
}

/** No amount and no Cases, as a row that doesn't count per Occasion has. */
const none: OccasionRow = {
  occasionByCase: false,
  occasionGives: null,
  occasionAllowance: null,
  occasionAllowanceMinutes: null,
  occasionDeadlineBy: null,
  occasionDeadlineCount: null,
  occasionDeadlineUnit: null,
  occasionMostBlocks: null,
  proRate: null,
  cases: [],
};

/** Never pro-rated in weeks or calendar days, where every day counts. */
export const occasion: Setting<PerOccasion, OccasionRow> = {
  form: {
    owns: (field) =>
      amountFields.has(field) ||
      field === "occasionGives" ||
      field === "cases" ||
      field.startsWith("cases.") ||
      field === "proRate",
    write: ({ proRate, gives }, unit) => ({
      ...(listsCases(gives)
        ? casesValues(
            gives.cases.map((one) => ({
              name: one.name,
              ...occasionAmountValues(one, unit as OccasionUnit),
            })),
          )
        : occasionAmountValues(gives, unit as OccasionUnit)),
      ...(proRate && { proRate: "on" }),
    }),
    read(sent, { unit }, issue) {
      if (!occasionUnits.some((known) => known === unit)) {
        issue("unit", messages.occasionUnit);
      }
      const gives = chosen(
        sent,
        "occasionGives",
        ["one", "cases"],
        messages.cases,
        issue,
      );
      return {
        per: "occasion",
        unit: unit as OccasionUnit,
        proRate: ticked(sent, "proRate") && !countsEveryDay(unit),
        gives:
          gives === "cases"
            ? { cases: casesSent(sent, unit, issue) }
            : amountSent(sent, unit, issue),
      };
    },
  },
  rows: {
    none,
    write({ proRate, gives }, unit) {
      const held = { ...none, proRate: proRate && !countsEveryDay(unit) };
      if (listsCases(gives)) {
        return {
          ...held,
          occasionByCase: true,
          cases: gives.cases.map(
            ({ name, allowance, deadline, mostBlocks }, position) => {
              const { days, minutes } = storedAmount(unit, allowance);
              return {
                position,
                name,
                unit: unit as OccasionUnit,
                allowance: days,
                allowanceMinutes: minutes,
                deadlineBy: deadline?.by ?? null,
                deadlineCount: deadline?.count ?? null,
                deadlineUnit: deadline?.unit ?? null,
                mostBlocks,
              };
            },
          ),
        };
      }
      const { allowance, deadline, mostBlocks } = gives;
      const { days, minutes } = storedAmount(unit, allowance);
      return {
        ...held,
        occasionGives: allowance === null ? "noFixedAmount" : "amount",
        occasionAllowance: days,
        occasionAllowanceMinutes: minutes,
        occasionDeadlineBy: deadline?.by ?? null,
        occasionDeadlineCount: deadline?.count ?? null,
        occasionDeadlineUnit: deadline?.unit ?? null,
        occasionMostBlocks: mostBlocks,
      };
    },
    // Cases' rows an older server's write left behind, the Type no longer by
    // Case, say nothing.
    read: (row, unit) => ({
      per: "occasion",
      unit: unit as OccasionUnit,
      proRate: row.proRate!,
      gives: row.occasionByCase
        ? {
            cases: [...row.cases]
              .sort((a, b) => a.position - b.position)
              .map((one) => ({
                name: one.name,
                allowance: amountStored(
                  unit,
                  one.allowance,
                  one.allowanceMinutes,
                ),
                deadline: deadlineFrom(
                  one.deadlineBy,
                  one.deadlineCount,
                  one.deadlineUnit,
                ),
                mostBlocks: one.mostBlocks,
              })),
          }
        : {
            allowance: amountStored(
              unit,
              row.occasionAllowance,
              row.occasionAllowanceMinutes,
            ),
            deadline: deadlineFrom(
              row.occasionDeadlineBy,
              row.occasionDeadlineCount,
              row.occasionDeadlineUnit,
            ),
            mostBlocks: row.occasionMostBlocks,
          },
    }),
  },
  change: {
    write: ({ proRate, gives }, unit) => ({
      occasion: {
        unit,
        proRate: proRate && !countsEveryDay(unit),
        gives: listsCases(gives)
          ? {
              cases: gives.cases.map((one) => ({
                name: one.name,
                ...changedAmount(one),
              })),
            }
          : changedAmount(gives),
      },
    }),
    read(change) {
      const { unit, proRate, gives } = (change.occasion ?? {}) as Record<
        string,
        unknown
      >;
      const { cases } = (gives ?? {}) as Record<string, unknown>;
      return {
        per: "occasion",
        unit: occasionUnits.find((known) => known === unit) ?? "days",
        proRate: proRate === true,
        gives: Array.isArray(cases)
          ? {
              cases: cases.map((one: { name?: unknown } | null) => ({
                name: typeof one?.name === "string" ? one.name : "",
                ...amountFromChange(one),
              })),
            }
          : amountFromChange(gives),
      };
    },
  },
};
