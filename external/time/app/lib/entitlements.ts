/**
 * A Worker's Entitlements as Policies shows them (ADR 0069): for each Type
 * that counts against one in their Effective Policy, what it comes to in
 * the Leave year today falls in and the next, Adjustments and Carry-overs
 * included, from their Leave-year figures. Pure and client-safe; today is
 * always an argument.
 */
import type { WorkerFigures } from "../data/leave-year-figures.server.ts";
import type { Entitlement } from "./balances.ts";
import type { NoneYet } from "./none-yet.ts";
import {
  forecastOf,
  forecastsFrom,
  makesCarryOver,
  ruleEnding,
  type YearEnd,
} from "./carry-overs.ts";
import { noCarryOverText } from "./carry-overs-explained.ts";
import {
  leaveYearAfter,
  type LeaveYearBounds,
  leaveYearHolding,
  type WorkerLeaveYear,
} from "./leave-year.ts";
import type { CarryOverRule, LeaveYearUnit, Type } from "./policies.ts";

export interface TypeEntitlement {
  type: Pick<Type, "id" | "name">;
  /**
   * What its figures are in, the Type's unit: days, or in hours, minutes.
   * Adjustments and Carry-overs in the other are converted into it.
   */
  unit: LeaveYearUnit;
  current: Entitlement;
  noneYet?: NoneYet;
  next: Entitlement;
  rule: CarryOverRule;
  protectorNames?: Record<string, string>;
  /**
   * Whether each Leave year has a Carry-over out of it, so takes no
   * Adjustments (ADR 0073): one whose first day a closed year holds.
   */
  closed: { current: boolean; next: boolean };
  none?: string;
  forecast?: YearEnd;
  endsCarryingNothing?: true;
}

export interface WorkerEntitlements {
  year: number;
  current: LeaveYearBounds;
  next: LeaveYearBounds;
  entitlements: TypeEntitlement[];
}

export const thisYearAndNext =
  (today: string) =>
  ({ leaveYears }: Pick<WorkerFigures, "leaveYears">): WorkerLeaveYear[] => {
    const thisYear = leaveYearHolding(leaveYears, today);
    return [thisYear, leaveYearAfter(leaveYears, thisYear.bounds)];
  };

export function workerEntitlements(
  { worker, policy, adjustments, carryOvers, years }: WorkerFigures,
  {
    types,
    goLive,
    today,
  }: { types: readonly Type[]; goLive: string; today: string },
): WorkerEntitlements {
  const [thisYear, nextYear] = years as [
    WorkerFigures["years"][number],
    WorkerFigures["years"][number],
  ];
  const { year, bounds: current, cutFrom } = thisYear.leaveYear;
  const { bounds: next } = nextYear.leaveYear;
  const rules = new Map(
    policy.types.flatMap(({ type, settings: { counting } }) =>
      counting.per === "leaveYear"
        ? [[type.id, counting.carryOver] as const]
        : [],
    ),
  );
  const forecasting = today >= forecastsFrom(current);
  return {
    year,
    current,
    next,
    entitlements: thisYear.balances.map(
      ({ type: { id, name }, unit, entitlement, noneYet, yearEnd }, index) => {
        const rule = rules.get(id)!;
        const carriesOver = makesCarryOver(worker, id, current, adjustments);
        const closedAt = ({ start }: LeaveYearBounds) =>
          carryOvers.some(
            ({ typeId, yearFirstDay, yearLastDay }) =>
              typeId === id && yearFirstDay <= start && yearLastDay >= start,
          );
        return {
          type: { id, name },
          unit,
          current: entitlement,
          ...(noneYet && { noneYet }),
          // Its Balances are of the same Types, in the same order.
          next: nextYear.balances[index]!.entitlement,
          rule,
          ...(rule.protectedBy.length > 0 && {
            protectorNames: Object.fromEntries(
              rule.protectedBy.map(({ typeId }) => [
                typeId,
                types.find(({ id }) => id === typeId)?.name ?? typeId,
              ]),
            ),
          }),
          ...(!carriesOver && { endsCarryingNothing: true as const }),
          closed: { current: closedAt(current), next: closedAt(next) },
          ...(!entitlement.carryOvers && {
            none: noCarryOverText(current, worker, goLive),
          }),
          // A Balance with nothing left says nothing of its year's end.
          ...(carriesOver &&
            forecasting && {
              forecast:
                yearEnd ??
                forecastOf(0, ruleEnding(rule, cutFrom), thisYear.leaveYear),
            }),
        };
      },
    ),
  };
}
