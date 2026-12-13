/**
 * A Worker's Effective Policy (ADR 0070, #681): the Default Policy, their
 * own Country's Policy and their Account's Policy in that Country, taken
 * together Type by Type. Pure and client-safe: the Policy pages draw each
 * column of a stack with it, and later pages resolve a Worker's with it on
 * every read, as nothing stores it.
 */
import type { LeaveYear, PolicyEntry, Type, TypeSettings } from "./policies.ts";

/** One layer of a stack: a Policy, by what it sets. */
export interface PolicyLayer {
  id: string;
  /** Its Country, or `null` for the Default. */
  country: string | null;
  /** Its Account, for an Account Policy, or `null`. */
  accountId: string | null;
  /** When its Leave year starts, or `null` to leave it to the layer above. */
  leaveYear: LeaveYear | null;
  /** What it sets or withdraws, by Type id: a Type it doesn't list is left to the layer above. */
  entries: Record<string, PolicyEntry>;
}

/** What a stack comes to for one Type: its settings and the layer that set them. */
export interface Resolved<L extends PolicyLayer = PolicyLayer> {
  settings: TypeSettings;
  from: L;
}

/**
 * What `stack`, top layer first, comes to for the Type with `typeId`: each
 * layer that lists it replaces all its settings, or withdraws it. Nothing
 * when no layer offers it, or the last that lists it withdraws it.
 */
export function resolveType<L extends PolicyLayer>(
  stack: readonly L[],
  typeId: string,
): Resolved<L> | undefined {
  let resolved: Resolved<L> | undefined;
  for (const layer of stack) {
    const entry = layer.entries[typeId];
    if (entry === undefined) continue;
    resolved =
      entry === "withdrawn" ? undefined : { settings: entry, from: layer };
  }
  return resolved;
}

/**
 * When `stack`'s Leave year starts: the nearest layer to the bottom that
 * sets it, and that layer. The Default always does, so a stack that starts
 * with it always has one.
 */
export function resolveLeaveYear<L extends PolicyLayer>(
  stack: readonly L[],
): { leaveYear: LeaveYear; from: L } {
  for (const layer of [...stack].reverse()) {
    if (layer.leaveYear) return { leaveYear: layer.leaveYear, from: layer };
  }
  throw new Error("A stack without the Default has no Leave year");
}

/**
 * The stack that applies to a Worker in `country` with the Account
 * `accountId` (`null` when Unallocated): the Default, the Country's Policy
 * if there is one, and the Account's in that Country, unless the Account
 * is Archived. `policies` are those in use, the Default among them.
 */
export function stackOf<L extends PolicyLayer>(
  policies: readonly L[],
  {
    country,
    accountId,
    accountArchived = false,
  }: { country: string; accountId: string | null; accountArchived?: boolean },
): L[] {
  const layer = (wanted: string | null, account: string | null) =>
    policies.find(
      (policy) => policy.country === wanted && policy.accountId === account,
    );
  return [
    layer(null, null),
    layer(country, null),
    accountId === null || accountArchived
      ? undefined
      : layer(country, accountId),
  ].filter((policy): policy is L => policy !== undefined);
}

/** A Worker's Effective Policy. */
export interface EffectivePolicy<L extends PolicyLayer = PolicyLayer> {
  /** The Policies it's made of, the Default first. */
  stack: L[];
  /** When their Leave year starts, the same for every Type. */
  leaveYear: LeaveYear;
  /**
   * The Types they may take, in `types`' order, with each one's settings
   * and the layer that set them. No Archived Type is offered.
   */
  types: (Resolved<L> & { type: Type })[];
}

/**
 * The Effective Policy of a Worker in their own `country` with the Account
 * `accountId` (`null` when Unallocated), from the `policies` in use and
 * every Type. Their Account's Policy plays no part while `accountArchived`.
 */
export function effectivePolicy<L extends PolicyLayer>({
  policies,
  types,
  worker,
  accountArchived,
}: {
  policies: readonly L[];
  types: readonly Type[];
  worker: { country: string; accountId: string | null };
  accountArchived: boolean;
}): EffectivePolicy<L> {
  const stack = stackOf(policies, { ...worker, accountArchived });
  return {
    stack,
    leaveYear: resolveLeaveYear(stack).leaveYear,
    types: types
      .filter((type) => !type.archived)
      .flatMap((type) => {
        const resolved = resolveType(stack, type.id);
        return resolved ? [{ type, ...resolved }] : [];
      }),
  };
}
