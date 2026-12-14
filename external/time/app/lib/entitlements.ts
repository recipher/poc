/**
 * A Worker's Entitlements as Policies shows them (ADR 0069): for each Type
 * that counts against one in their Effective Policy, what it comes to in
 * the Leave year today falls in and the next, Adjustments and Carry-overs
 * included. Nothing stored but the Carry-overs; pure and client-safe; today is always an argument.
 */
import {
  type Adjustment,
  type Entitlement,
  entitlementOf,
} from "./balances.ts";
import type { CarryOver } from "./carry-overs.ts";
import { effectivePolicy, type PolicyLayer } from "./effective-policy.ts";
import {
  leaveYearBounds,
  leaveYearOn,
  type LeaveYearBounds,
} from "./leave-year.ts";
import type { Type } from "./policies.ts";

/** One Type's Entitlement, this Leave year and the next. */
export interface TypeEntitlement {
  type: Pick<Type, "id" | "name">;
  /** In the Leave year today falls in. */
  current: Entitlement;
  /** In the Leave year after it. */
  next: Entitlement;
}

/** A Worker's Entitlements, this Leave year and the next. */
export interface WorkerEntitlements {
  /** The calendar year the Leave year today falls in starts in. */
  year: number;
  current: LeaveYearBounds;
  next: LeaveYearBounds;
  /** One per Type that counts, in the Effective Policy's order. */
  entitlements: TypeEntitlement[];
}

/**
 * The Entitlements of a Worker in `country`, of `accountId` (Archived or
 * not), employed from `startDate` to `leavingDate`, if any, with their
 * `adjustments` and `carryOvers`, under the
 * Policies in use and the Types there are, on `today`.
 */
export function workerEntitlements({
  policies,
  types,
  worker,
  adjustments,
  carryOvers = [],
  today,
}: {
  policies: readonly PolicyLayer[];
  types: readonly Type[];
  worker: {
    country: string;
    accountId: string | null;
    accountArchived: boolean;
    startDate: string;
    leavingDate?: string | null;
  };
  adjustments: readonly Adjustment[];
  carryOvers?: readonly CarryOver[];
  today: string;
}): WorkerEntitlements {
  const policy = effectivePolicy({
    policies,
    types,
    worker,
    accountArchived: worker.accountArchived,
  });
  const year = leaveYearOn(policy.leaveYear, today);
  const current = leaveYearBounds(policy.leaveYear, year);
  const next = leaveYearBounds(policy.leaveYear, year + 1);
  return {
    year,
    current,
    next,
    entitlements: policy.types.flatMap(({ type, settings }) => {
      if (settings.allowance === null) return [];
      const own = adjustments.filter(({ typeId }) => typeId === type.id);
      const carried = carryOvers.filter(({ typeId }) => typeId === type.id);
      const employment = {
        startDate: worker.startDate,
        leavingDate: worker.leavingDate ?? null,
      };
      return [
        {
          type: { id: type.id, name: type.name },
          current: entitlementOf(
            settings.allowance,
            current,
            employment,
            own,
            carried,
          ),
          next: entitlementOf(
            settings.allowance,
            next,
            employment,
            own,
            carried,
          ),
        },
      ];
    }),
  };
}
