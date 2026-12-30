import type { RefObject } from "react";

import {
  type CountingEffects,
  countingMayAffect,
  switchMayAffect,
} from "../../lib/counting-change";
import { settled } from "../../lib/dialog-form";
import type { Resolved } from "../../lib/effective-policy";
import type { NthLeaveYear } from "../../lib/leave-year-setting";
import { wholeLastYearIn } from "../../lib/leavers-effect";
import { inText } from "../../lib/place-names";
import {
  type Counting,
  type CountingPer,
  type PolicyEntry,
  type Type,
  type TypeSettings,
  unitOf,
} from "../../lib/policies";
import { partFields } from "../../lib/type-settings/parts";
import type { RollingRuns } from "../../lib/rolling-setting";
import { type Taking, takingIn, takingMayAffect } from "../../lib/taken-effect";
import type { Unit } from "../../lib/unit-facts";
import { useFieldsSent, useWarning, type Warning } from "../../lib/use-warning";
import { handBackLabel, type NamedPolicy } from "./dialog-values";

/** A way the dialog changes the Type, and the button that does, if it isn't Save. */
export interface Doing {
  how: keyof CountingEffects;
  button?: string;
}

const wayOf = (counting: Counting) => ({
  per: counting.per,
  runs: counting.per === "rolling" ? counting.runs : undefined,
});

const standingNow = ({
  entry,
  above,
  settingUp,
}: {
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  settingUp: boolean;
}): TypeSettings | undefined =>
  // A Policy set up in one go says nothing of its Workers yet.
  entry === undefined || settingUp
    ? above?.settings
    : entry === "withdrawn"
      ? undefined
      : entry;

function doingsOf({
  policy,
  entry,
  above,
  withdraws,
  settingUp,
}: {
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  withdraws: boolean;
  settingUp: boolean;
}): Doing[] {
  if (settingUp) return [{ how: "set" }];
  return [
    { how: "set" },
    ...(entry === undefined
      ? []
      : [
          {
            how: "clear" as const,
            button: handBackLabel(policy, entry, above),
          },
        ]),
    ...(withdraws
      ? [
          {
            how: "withdraw" as const,
            button: `Withdraw in ${inText(policy.name)}`,
          },
        ]
      : []),
  ];
}

/** What of `fields` a warning may be about: whether leave needs approval never is. */
const asWarnedOf = (fields: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(fields).filter(([name]) => name !== "approval"),
  );

export interface TypeEffects {
  /** Whether either warning is still being worked out, so that nothing's done before it's seen. */
  working: boolean;
  settingUp: boolean;
  doing: readonly Doing[];
  /** What a new way of counting does to leave already entered. */
  counting: Warning;
  /** Which Time off is counted again, and whose Entitlements and Balances change. */
  switching: Warning;
}

/**
 * Works out what saving a Type's dialog as it stands, handing the Type back or
 * withdrawing it would do to leave, Entitlements and Balances.
 */
export function useTypeEffects({
  form,
  type,
  policy,
  entry,
  above,
  counts,
  unit,
  runs,
  wholeLastYearFrom,
  taking,
  withdraws,
  replaces = false,
  countsOtherwise,
  paused,
  action,
}: {
  /** The dialog's form, whose fields are what's asked about. */
  form: RefObject<HTMLFormElement | null>;
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  counts: CountingPer;
  unit: Unit;
  runs: RollingRuns;
  /** From which Leave year it would give leavers the whole last one, as the form stands. */
  wholeLastYearFrom: NthLeaveYear | undefined;
  /** When its leave could be taken, as the form stands. */
  taking: Taking | undefined;
  withdraws: boolean;
  replaces?: boolean;
  /** Whether how it counts days isn't as it's stored, as the form stands. */
  countsOtherwise: boolean;
  /** Asks nothing more, as while it's saved. */
  paused: boolean;
  /** The action to ask, for a Policy set up in one go. */
  action?: string | undefined;
}): TypeEffects {
  const settingUp = action !== undefined;
  const now = standingNow({ entry, above, settingUp });
  const doing = doingsOf({ policy, entry, above, withdraws, settingUp });
  const countingAsked = countingMayAffect(type, now && wayOf(now.counting), [
    { per: counts, runs },
    above && wayOf(above.settings.counting),
  ]);
  const counting = useWarning(
    countingAsked
      ? { intent: "preview-type", typeId: type.id, counts, unit, runs }
      : undefined,
    { action, paused },
  );
  const inUse = !type.archived;
  const givenNow = wholeLastYearIn(now, above?.settings);
  const takenNow = takingIn(now, above?.settings);
  const unitNow = now && unitOf(now);
  // In whatever unit the Region's is.
  const replacing = replaces && inUse;
  // Only where saving it would warn: most edits don't change what's warned of.
  const setAsked =
    replacing ||
    (inUse &&
      (wholeLastYearFrom !== givenNow || takingMayAffect(takenNow, taking))) ||
    ((countsOtherwise || settingUp) && switchMayAffect(type, unitNow, [unit]));
  // Handing back and withdrawing say nothing of the form, so no edit changes what they'd do.
  const handsBack = doing.some(({ how }) => how === "clear");
  const takesOff = doing.some(({ how }) => how === "withdraw");
  const othersAsked =
    (handsBack || takesOff) &&
    (replacing ||
      switchMayAffect(type, unitNow, [above && unitOf(above.settings)]) ||
      (inUse &&
        ((handsBack &&
          (wholeLastYearIn(above?.settings) !== givenNow ||
            takingMayAffect(takenNow, takingIn(above?.settings)))) ||
          (takesOff && takingMayAffect(takenNow, undefined)))));
  const sent = useFieldsSent(form, setAsked);
  const ways = doing
    .map(({ how }) => how)
    .filter((how) => (how === "set" ? setAsked : othersAsked))
    .join();
  const shared = { typeId: type.id, intent: "preview-switch", ways } as const;
  const question = !setAsked
    ? othersAsked
      ? { ...partFields("settings"), ...shared }
      : undefined
    : sent && { ...asWarnedOf(sent), ...shared };
  const asked = useWarning(question, { after: settled, action, paused });
  // Before its fields are first read too, once they're drawn.
  const switching = setAsked && !sent ? { working: true } : asked;
  return {
    working: counting.working || switching.working,
    settingUp,
    doing,
    counting,
    switching,
  };
}
