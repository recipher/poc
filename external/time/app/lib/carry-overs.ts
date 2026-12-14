/**
 * Carry-overs (ADR 0073): what a Worker's Leave year carries into the next
 * when it ends, fixed by the rule and Allowance of their Effective Policy
 * the day it's made. Pure and client-safe; today is always an argument.
 */
import type { CarryOverRule } from "./policies.ts";

/**
 * A Carry-over: what one Worker's Leave year carried of one Type into the
 * next, with the rule and Allowance it was fixed by, as stored. It counts
 * in whichever Leave year contains its `anchor`, as an Adjustment does.
 */
export interface CarryOver {
  id: string;
  typeId: string;
  /** The first day of the Leave year that ended. */
  yearFirstDay: string;
  /** The last day of the Leave year that ended. */
  yearLastDay: string;
  /** The first day of the next Leave year, which it counts in. */
  anchor: string;
  /** The rule it was fixed by. */
  rule: CarryOverRule;
  /** The Allowance it was fixed by, a Leave year, not pro-rated. */
  allowance: number;
  /** The Balance the year ended with, below nothing when over. */
  leftOver: number;
  /** The days carried, below nothing for a deficit carried. */
  days: number;
}

/**
 * The carry sum: of `left`, what a Leave year ended with, the days that
 * carry over by `rule`. With something left, the lesser of it and the
 * cap, nothing without a cap; when over, the deficit in full where the
 * rule carries one, otherwise nothing, the deficit written off.
 */
export function carriedOf(left: number, rule: CarryOverRule): number {
  if (left < 0) return rule.deficitCarries ? left : 0;
  return rule.cap === null ? 0 : Math.min(left, rule.cap);
}
