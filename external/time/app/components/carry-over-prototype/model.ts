/**
 * PROTOTYPE (#704), throwaway: carry-over rules kept in memory, on top of
 * the real Policies. Nothing here is saved; a reload forgets it.
 */
import { useSyncExternalStore } from "react";

import { resolveType } from "../../lib/effective-policy";
import { daysText } from "../../lib/policies";
import type { GridLayer } from "../policy-grid";

/** What a Policy says of one Type's carry-over. */
export interface Rule {
  /** The most days carried, or `null`: everything lapses. */
  cap: number | null;
  /** Months into the new Leave year carried days last, or `null`: for good. */
  expiry: number | null;
  /** Whether a Balance below nothing carries over too. */
  deficit: boolean;
}

export const nothing: Rule = { cap: null, expiry: null, deficit: false };
/** What the Default Policy starts with here, so there's something to see. */
const seeded: Rule = { cap: 5, expiry: 3, deficit: false };

const store = new Map<string, Rule | null>();
let version = 0;
const listeners = new Set<() => void>();
const key = (layer: GridLayer, typeId: string) => `${layer.id}:${typeId}`;

/** What `layer` itself sets for the Type, if anything. */
export function ruleAt(layer: GridLayer, typeId: string): Rule | undefined {
  const k = key(layer, typeId);
  if (store.has(k)) return store.get(k) ?? undefined;
  return layer.country === null ? seeded : undefined;
}

/** Sets what `layer` says, or hands it back with `null`. */
export function setRule(layer: GridLayer, typeId: string, rule: Rule | null) {
  store.set(key(layer, typeId), rule);
  version++;
  listeners.forEach((listener) => listener());
}

/** Re-renders when a rule changes. */
export function useRules() {
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
    () => 0,
  );
}

export interface ResolvedRule {
  rule: Rule;
  from: GridLayer;
  /** The Allowance the Type comes to in this stack. */
  allowance: number;
}

/**
 * Carry-over as ONE OF THE TYPE'S SETTINGS, the whole set stacking
 * together as today: it comes from the lowest layer that sets the Type at
 * all (or, here, that the prototype was told a rule for).
 */
export function resolveWhole(
  stack: GridLayer[],
  typeId: string,
): ResolvedRule | undefined {
  const type = resolveType(stack, typeId);
  if (!type || type.settings.allowance === null) return undefined;
  const from =
    [...stack]
      .reverse()
      .find(
        (layer) =>
          layer.entries[typeId] !== undefined ||
          ruleAt(layer, typeId) !== undefined,
      ) ?? stack[0]!;
  return {
    rule: ruleAt(from, typeId) ?? nothing,
    from,
    allowance: type.settings.allowance,
  };
}

/**
 * Carry-over STACKING ON ITS OWN: the lowest layer that sets a rule,
 * whoever sets the Type's other settings.
 */
export function resolveAlone(
  stack: GridLayer[],
  typeId: string,
): ResolvedRule | undefined {
  const type = resolveType(stack, typeId);
  if (!type || type.settings.allowance === null) return undefined;
  const from =
    [...stack].reverse().find((layer) => ruleAt(layer, typeId)) ?? stack[0]!;
  return {
    rule: ruleAt(from, typeId) ?? nothing,
    from,
    allowance: type.settings.allowance,
  };
}

export const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;

/** A rule as a cell says it. */
export function ruleText({ cap, expiry, deficit }: Rule) {
  const carried =
    cap === null
      ? "Nothing carries over"
      : `Up to ${daysText(cap)} carry over${
          expiry === null ? "" : `, for ${months(expiry)}`
        }`;
  return deficit ? `${carried} · a deficit carries` : carried;
}

/** What a rule does to two made-up Workers, in a sentence each. */
export function example({ cap, expiry, deficit }: Rule) {
  const left = 7;
  const carried = Math.min(left, cap ?? 0);
  const lapse = left - carried;
  const unused =
    cap === null
      ? `A Worker with ${left} days left when the Leave year ends loses them all.`
      : `A Worker with ${left} days left when the Leave year ends takes ${carried} into the next${
          expiry === null ? "" : `, to use in its first ${months(expiry)}`
        }${lapse > 0 ? `; ${daysText(lapse)} lapse` : ""}.`;
  return `${unused} One who is 2 days over starts the next year ${
    deficit ? "2 days down" : "afresh"
  }.`;
}
