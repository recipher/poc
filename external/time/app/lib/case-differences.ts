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

export interface TypedAmount extends Omit<OccasionAmount, "allowance"> {
  allowance: number | null | undefined;
}

export interface TypedCase extends TypedAmount {
  name: string;
}

interface CaseList<C extends TypedCase = OccasionCase> {
  cases: readonly C[];
  unit: OccasionUnit;
}

export interface CaseDifference<C extends TypedCase = OccasionCase> {
  one: C;
  added: boolean;
  was: string[];
}

export const differs = ({ added, was }: CaseDifference<TypedCase>) =>
  added || was.length > 0;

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

interface Given<A extends TypedAmount, C extends TypedCase> {
  unit: OccasionUnit;
  dayCount?: DayCount | undefined;
  gives: A | { cases: readonly C[] };
}

const casesNamed = 3;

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
