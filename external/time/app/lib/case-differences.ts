/**
 * How a Policy's Cases (ADR 0103) differ from the layer above's, for the
 * marks in the grid and the Cases dialog, and where a per-Occasion setting
 * gives less than the layer above's, either by Case. Notes, never
 * refusals. Pure and client-safe.
 */
import {
  caseAmountText,
  casesOf,
  isSameCase,
  type OccasionCase,
} from "./cases.ts";
import { comparesWith, type DayCount } from "./day-counts.ts";
import { blocksText, deadlineText } from "./deadlines.ts";
import { occasionLessThan } from "./occasions.ts";
import type { OccasionAmount, OccasionUnit } from "./policies.ts";

/** What's given, as a dialog has it: its Allowance missing until it's said. */
export interface TypedAmount extends Omit<OccasionAmount, "allowance"> {
  allowance: number | null | undefined;
}

/** A Case as a dialog has it. */
export interface TypedCase extends TypedAmount {
  name: string;
}

/** A list of Cases and the unit they're in. */
interface CaseList<C extends TypedCase = OccasionCase> {
  cases: readonly C[];
  unit: OccasionUnit;
}

/** One of a Policy's Cases against the layer above's list. */
export interface CaseDifference<C extends TypedCase = OccasionCase> {
  one: C;
  /** Whether the layer above lists none of its name. */
  added: boolean;
  /** What the layer above gives, for each part that differs: "3 days". */
  was: string[];
}

/** Whether `difference` is one at all. */
export const differs = ({ added, was }: CaseDifference<TypedCase>) =>
  added || was.length > 0;

/**
 * Each Case of `own` against the one of its name in `above`, in `own`'s
 * order, and those of `above` it leaves out. Names alone match them, so a
 * renamed Case is one added and one left out; another order is no
 * difference.
 */
export function caseDifferences<C extends TypedCase>(
  own: CaseList<C>,
  above: CaseList,
): { cases: CaseDifference<C>[]; leftOut: OccasionCase[] } {
  return {
    cases: own.cases.map((one) => {
      const same = above.cases.find(({ name }) => isSameCase(name, one.name));
      return {
        one,
        added: same === undefined,
        was: same ? partsThatDiffer(one, own.unit, same, above.unit) : [],
      };
    }),
    leftOut: above.cases.filter(
      ({ name }) => !own.cases.some((one) => isSameCase(one.name, name)),
    ),
  };
}

/** What `above` gives, for each part `own` gives differently. */
function partsThatDiffer(
  own: TypedAmount,
  unit: OccasionUnit,
  above: OccasionAmount,
  aboveUnit: OccasionUnit,
): string[] {
  const deadline = above.deadline ? deadlineText(above.deadline) : undefined;
  return [
    // No fixed amount is the same in any unit.
    ...(own.allowance === undefined ||
    (own.allowance === above.allowance &&
      (unit === aboveUnit || own.allowance === null))
      ? []
      : [
          caseAmountText(
            { allowance: above.allowance, deadline: null, mostBlocks: null },
            aboveUnit,
          ),
        ]),
    ...((own.deadline ? deadlineText(own.deadline) : undefined) === deadline
      ? []
      : [deadline ?? "no Deadline"]),
    ...(own.mostBlocks === above.mostBlocks ? [] : [blocksText(above)]),
  ];
}

/** A per-Occasion setting to compare: one amount, or a list of Cases. */
interface Given<A extends TypedAmount, C extends TypedCase> {
  unit: OccasionUnit;
  /** Which days it counts, in calendar days: every day where missing. */
  dayCount?: DayCount | undefined;
  gives: A | { cases: readonly C[] };
}

/** How many Cases a note names before "4 more Cases". */
const casesNamed = 3;

/**
 * Where `own` gives less than `above`, a phrase for each. Two amounts are
 * compared as `occasionLessThan` does. Two lists are compared Case by Case,
 * by name, those left out counted. Where only one of them lists Cases, each
 * is held against the other's one amount, which is for every Occasion, so
 * nothing is left out. An Allowance in another unit or by another Day count, or
 * not said yet, isn't compared.
 */
export function givesLess(
  own: Given<TypedAmount, TypedCase>,
  above: Given<OccasionAmount, OccasionCase>,
): string[] {
  const compares = comparesWith(own, above);
  const less = (gives: TypedAmount, than: OccasionAmount) =>
    occasionLessThan(
      {
        ...gives,
        allowance: compares ? (gives.allowance ?? null) : null,
      },
      than,
      own.unit,
    );
  const ownCases = casesOf(own.gives);
  const aboveCases = casesOf(above.gives);
  if (!ownCases && !aboveCases) {
    return less(own.gives as TypedAmount, above.gives as OccasionAmount);
  }
  const pairs = ownCases
    ? ownCases.map((gives) => ({
        name: gives.name,
        gives,
        than: aboveCases
          ? aboveCases.find(({ name }) => isSameCase(name, gives.name))
          : (above.gives as OccasionAmount),
      }))
    : aboveCases!.map((than) => ({
        name: than.name,
        gives: own.gives as TypedAmount,
        than,
      }));
  const compared = pairs.flatMap(({ name, gives, than }) => {
    const phrases = than ? less(gives, than) : [];
    return phrases.length > 0 ? [`${name}: ${phrases.join(", and ")}`] : [];
  });
  const more = compared.length - casesNamed;
  const leftOut =
    ownCases && aboveCases
      ? caseDifferences(
          { unit: own.unit, cases: ownCases },
          { unit: above.unit, cases: aboveCases },
        ).leftOut.length
      : 0;
  return [
    ...compared.slice(0, casesNamed),
    ...(more > 0 ? [`${more} more ${more === 1 ? "Case" : "Cases"}`] : []),
    ...(leftOut > 0 ? [`${leftOut} of its Cases left out`] : []),
  ];
}
