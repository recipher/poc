import { useEffect } from "react";
import { useFetcher } from "react-router";

import {
  type CountingEffects,
  countingEffectLines,
  countingMayAffect,
} from "../../lib/counting-change";
import type { Resolved } from "../../lib/effective-policy";
import type { CountingPer, PolicyEntry, Type, Unit } from "../../lib/policies";
import type { PolicyFormResult } from "../../lib/policy-forms";
import { handBackLabel, type NamedPolicy } from "./dialog-values";

/** One thing the dialog may do, and how the note says it. */
interface Doing {
  how: keyof CountingEffects;
  /** "If you save", "If you choose “Withdraw in Spain”". */
  when: string;
}

/**
 * What saving, and taking the Type off the Policy, would each do to what's
 * already there of `type` (ADR 0103), with the Workers it reaches counted,
 * and only the lines that apply. A note, never a refusal. The Policy page's
 * action works it out afresh for each way chosen (`preview-type`), and it's
 * asked only where per Occasion is on either side.
 */
export function CountingEffectsNote({
  type,
  policy,
  entry,
  above,
  counts,
  unit,
  withdraws,
  action,
}: {
  type: Type;
  policy: NamedPolicy;
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give. */
  above: Resolved<NamedPolicy> | undefined;
  /** How the dialog would have it count, and in what. */
  counts: CountingPer;
  unit: Unit;
  /** Whether the dialog offers to withdraw it. */
  withdraws: boolean;
  /** Where to ask, for a Policy set up in one go: the page's own unless given. */
  action?: string | undefined;
}) {
  const settingUp = action !== undefined;
  const aboveCounts = above?.settings.counting.per;
  // A Policy set up in one go says nothing of its Workers yet.
  const now =
    entry === undefined || settingUp
      ? aboveCounts
      : entry === "withdrawn"
        ? undefined
        : entry.counting.per;
  const doing: Doing[] = [
    {
      how: "set",
      when: settingUp ? "Once this Policy is added" : "If you save",
    },
  ];
  if (!settingUp && entry !== undefined) {
    const label = handBackLabel(policy, entry, above);
    doing.push({ how: "clear", when: `If you choose “${label}”` });
  }
  if (!settingUp && withdraws) {
    doing.push({
      how: "withdraw",
      when: `If you choose “Withdraw in ${policy.name}”`,
    });
  }
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  const asked = countingMayAffect(type, now, [counts, aboveCounts]);
  const typeId = type.id;
  useEffect(() => {
    if (!asked) return;
    void submit(
      { intent: "preview-type", typeId, counts, unit },
      { method: "post", ...(action && { action }) },
    );
  }, [asked, submit, typeId, counts, unit, action]);
  if (!asked) return null;
  if (state !== "idle") {
    return (
      <p className="text-xs text-muted-foreground">
        Working out what this does to what’s already here…
      </p>
    );
  }
  const effects = data && "ok" in data ? data.effects : undefined;
  if (!effects) return null;
  return doing.map(({ how, when }) => {
    const lines = countingEffectLines(effects[how], type.family);
    return lines.length === 0 ? null : (
      <div
        key={how}
        role="note"
        aria-label={when}
        className="flex flex-col gap-1 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs dark:bg-amber-950/30"
      >
        <p className="font-medium">{when}:</p>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    );
  });
}
