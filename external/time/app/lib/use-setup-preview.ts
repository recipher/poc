import { useEffect } from "react";
import { useFetcher } from "react-router";

import type { PolicySetup } from "../data/policies-data.ts";
import { type SetupEffect, switchMayAffect } from "./counting-change.ts";
import { type LeaversEffect, wholeLastYearIn } from "./leavers-effect.ts";
import { type PolicyLayer, resolveType } from "./effective-policy.ts";
import { type Type, unitOf } from "./policies.ts";
import type { PolicyFormResult } from "./policy-forms.ts";
import { type TakenEffect, takingIn, takingMayAffect } from "./taken-effect.ts";

/** What adding a Policy would do to Time off and Entitlements, as far as it's known. */
export interface SetupPreview {
  /** Whether it's still being worked out: adding waits, so that it's seen first. */
  working: boolean;
  /** What it would count again: nothing where no Type switches, or it couldn't be worked out. */
  effect?: SetupEffect | undefined;
  /** Whose Entitlements it changes among leavers, by Type: none where nobody's. */
  leavers?: readonly LeaversEffect[] | undefined;
  /** Whose Balances change with when leave can be taken, by Type: none where nobody's. */
  taken?: readonly TakenEffect[] | undefined;
}

/**
 * Works out what adding the Policy `setup` says, under `parentStack`, would
 * count again as its Types come into or out of calendar days, or count others
 * of them (ADR 0119), whose Entitlements it would change by giving leavers the
 * whole last Leave year or no longer, and whose Balances by when leave can be
 * taken (ADR 0125), as the Types' own dialogs say of one.
 * The page's action at `action` does (`preview-setup`), writing nothing, and
 * it's asked only once `reviewing`, where calendar days are on either side of
 * one of `types`, what it gives leavers or when it's taken changes, or it
 * `replaces` what a
 * Region Policy says of one, in whatever unit that is.
 */
export function useSetupPreview({
  setup,
  parentStack,
  types,
  replaces,
  reviewing,
  action,
}: {
  setup: PolicySetup;
  parentStack: readonly PolicyLayer[];
  types: readonly Type[];
  /** The ids of the Types it hides what a Region Policy says of (ADR 0121). */
  replaces: readonly string[];
  reviewing: boolean;
  action: string;
}): SetupPreview {
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  const asked =
    reviewing &&
    types.some((type) => {
      const entry = setup.entries[type.id];
      if (entry === undefined) return false;
      if (replaces.includes(type.id)) return true;
      const now = resolveType(parentStack, type.id)?.settings;
      if (
        entry !== "withdrawn" &&
        wholeLastYearIn(entry, now) !== wholeLastYearIn(now)
      ) {
        return true;
      }
      const next = entry === "withdrawn" ? undefined : entry;
      if (
        !type.archived &&
        takingMayAffect(takingIn(now), takingIn(next, now))
      ) {
        return true;
      }
      return switchMayAffect(type, now && unitOf(now), [next && unitOf(next)]);
    });
  const sent = JSON.stringify(setup);
  useEffect(() => {
    if (!asked) return;
    void submit(
      { intent: "preview-setup", setup: sent },
      { method: "post", action },
    );
  }, [asked, submit, sent, action]);
  if (!asked) return { working: false };
  // Before it's first asked too, as that's only once this has been drawn.
  if (state !== "idle" || !data) return { working: true };
  if (!("ok" in data)) return { working: false };
  return {
    working: false,
    effect: data.setupSwitching,
    leavers: data.setupLeavers,
    taken: data.setupTaken,
  };
}
