import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";

import {
  type CountingEffects,
  countingEffectLines,
  countingMayAffect,
  switchEffectLines,
  switchMayAffect,
} from "../../lib/counting-change";
import { leaversEffectLines, wholeLastYearIn } from "../../lib/leavers-effect";
import {
  takenEffectLines,
  type Taking,
  takingIn,
  takingMayAffect,
} from "../../lib/taken-effect";
import type { Resolved } from "../../lib/effective-policy";
import {
  type Counting,
  type CountingPer,
  type PolicyEntry,
  type Type,
  type TypeSettings,
  unitOf,
} from "../../lib/policies";
import type { NthLeaveYear } from "../../lib/leave-year-setting";
import type { RollingRuns } from "../../lib/rolling-setting";
import type { Unit } from "../../lib/unit-facts";
import type { SetupPreview } from "../../lib/use-setup-preview";
import { listed } from "../../lib/listed";
import type { PolicyFormResult } from "../../lib/policy-forms";
import { handBackLabel, type NamedPolicy } from "./dialog-values";
import { AmberNote } from "./dialog-parts";
import { inText } from "../../lib/place-names";

interface Doing {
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

/** What a Policy set up in one go says of what adding it would do. */
const onceAdded = "Once this Policy is added";

/**
 * What does it, of ways that do the same: "If you save", "If you save, or
 * choose “Use Default” or “Withdraw in Spain”".
 */
function whenText(doing: readonly Doing[], settingUp: boolean) {
  if (settingUp) return onceAdded;
  const buttons = doing
    .flatMap(({ button }) => (button === undefined ? [] : [`“${button}”`]))
    .join(" or ");
  if (doing.every(({ button }) => button !== undefined)) {
    return `If you choose ${buttons}`;
  }
  return `If you save${buttons && `, or choose ${buttons}`}`;
}

function doingNotes(
  doing: readonly Doing[],
  settingUp: boolean,
  linesOf: (how: Doing["how"]) => readonly string[],
) {
  const alike = new Map<string, { ways: Doing[]; lines: readonly string[] }>();
  for (const way of doing) {
    const lines = linesOf(way.how);
    if (lines.length === 0) continue;
    const key = lines.join("\n");
    alike.set(key, { ways: [...(alike.get(key)?.ways ?? []), way], lines });
  }
  return [...alike].map(([key, { ways, lines }]) => {
    const when = whenText(ways, settingUp);
    return (
      <AmberNote key={key} label={when} className="flex flex-col gap-1">
        <p className="font-medium">{when}:</p>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </AmberNote>
    );
  });
}

/** Said while a change is worked out, before it's saved. */
const workingOut = "Working out whose Time off or Entitlement this changes…";

export function SetupPreviewNote({
  working,
  effect,
  leavers = [],
  taken = [],
  typeName,
}: SetupPreview & { typeName: (typeId: string) => string | undefined }) {
  if (working) {
    return <p className="text-xs text-muted-foreground">{workingOut}</p>;
  }
  const names = effect?.typeIds.flatMap((id) => typeName(id) ?? []) ?? [];
  // One warning, whichever of the two it changes.
  const change = `${onceAdded}, ${taken.length > 0 ? "Balances" : "leavers’ Entitlements"} change`;
  return (
    <>
      {effect && (
        <AmberNote label={onceAdded} className="flex flex-col gap-1">
          <p className="font-medium">
            {onceAdded}, {listed(names)}{" "}
            {names.length === 1 ? "counts" : "count"} other days:
          </p>
          {switchEffectLines(effect).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </AmberNote>
      )}
      {leavers.length + taken.length > 0 && (
        <AmberNote label={change} className="flex flex-col gap-1">
          <p className="font-medium">{change}:</p>
          {[
            ...new Set(
              leavers.flatMap((one) =>
                leaversEffectLines(one, typeName(one.typeId) ?? "a Type"),
              ),
            ),
            ...takenEffectLines(taken, typeName),
          ].map((line) => (
            <p key={line}>{line}</p>
          ))}
        </AmberNote>
      )}
    </>
  );
}

/** How long the dialog's fields stay as they are before it asks, in ms. */
const settled = 400;

function SwitchEffectsNote({
  type,
  policy,
  entry,
  above,
  unit,
  wholeLastYearFrom,
  taking,
  withdraws,
  replaces = false,
  action,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  unit: Unit;
  /** From which Leave year it would give leavers the whole last one, as the form stands. */
  wholeLastYearFrom: NthLeaveYear | undefined;
  /** When its leave could be taken, as the form stands. */
  taking: Taking | undefined;
  withdraws: boolean;
  replaces?: boolean;
  action?: string | undefined;
}) {
  const settingUp = action !== undefined;
  const now = standingNow({ entry, above, settingUp });
  const doing = doingsOf({ policy, entry, above, withdraws, settingUp });
  const givenNow = wholeLastYearIn(now, above?.settings);
  const changesLeavers =
    !type.archived &&
    (wholeLastYearFrom !== givenNow ||
      (doing.some(({ how }) => how === "clear") &&
        wholeLastYearIn(above?.settings) !== givenNow));
  const takenAs = {
    set: taking,
    clear: takingIn(above?.settings),
    withdraw: undefined,
  };
  const changesTaking =
    !type.archived &&
    doing.some(({ how }) =>
      takingMayAffect(takingIn(now, above?.settings), takenAs[how]),
    );
  const asked =
    changesLeavers ||
    changesTaking ||
    switchMayAffect(type, now && unitOf(now), [
      unit,
      above && unitOf(above.settings),
    ]) ||
    // In whatever unit the Region's is.
    (replaces && !type.archived);
  const ways = doing.map(({ how }) => how).join();
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  const place = useRef<HTMLDivElement>(null);
  // What was last asked, so that only another form is asked about.
  const last = useRef<string>(undefined);
  useEffect(() => {
    const form = place.current?.closest("form");
    if (!asked || !form) return;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      clearTimeout(waiting);
      waiting = setTimeout(() => {
        const sent = Object.fromEntries(
          [...new FormData(form)].filter(
            (field): field is [string, string] => typeof field[1] === "string",
          ),
        );
        const values = { ...sent, intent: "preview-switch", ways };
        const said = JSON.stringify(values);
        if (said === last.current) return;
        last.current = said;
        void submit(values, { method: "post", ...(action && { action }) });
      }, settled);
    };
    ask();
    // Whatever changes a field, typed, ticked or put in by the dialog.
    form.addEventListener("input", ask);
    form.addEventListener("click", ask);
    return () => {
      clearTimeout(waiting);
      form.removeEventListener("input", ask);
      form.removeEventListener("click", ask);
    };
    // After every render, as the dialog changes some fields itself.
  });
  if (!asked) return null;
  const found = data && "ok" in data ? data : undefined;
  return (
    <div ref={place} className="flex flex-col gap-4 empty:hidden">
      {state !== "idle" ? (
        <p className="text-xs text-muted-foreground">{workingOut}</p>
      ) : (
        doingNotes(doing, settingUp, (how) => {
          const effect = found?.switching?.[how];
          const leavers = found?.leavers?.[how];
          const taken = found?.taken?.[how];
          return [
            ...(effect ? switchEffectLines(effect) : []),
            ...(leavers ? leaversEffectLines(leavers, type.name) : []),
            ...takenEffectLines(taken ? [taken] : [], () => type.name),
          ];
        })
      )}
    </div>
  );
}

function CountingEffectsNote({
  type,
  policy,
  entry,
  above,
  counts,
  unit,
  runs,
  withdraws,
  action,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  counts: CountingPer;
  unit: Unit;
  runs: RollingRuns;
  withdraws: boolean;
  action?: string | undefined;
}) {
  const settingUp = action !== undefined;
  const aboveCounts = above && wayOf(above.settings.counting);
  const standing = standingNow({ entry, above, settingUp });
  const now = standing && wayOf(standing.counting);
  const doing = doingsOf({ policy, entry, above, withdraws, settingUp });
  const { submit, state, data } = useFetcher<PolicyFormResult>();
  const asked = countingMayAffect(type, now, [
    { per: counts, runs },
    aboveCounts,
  ]);
  const typeId = type.id;
  useEffect(() => {
    if (!asked) return;
    void submit(
      { intent: "preview-type", typeId, counts, unit, runs },
      { method: "post", ...(action && { action }) },
    );
  }, [asked, submit, typeId, counts, unit, runs, action]);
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
  return doingNotes(doing, settingUp, (how) =>
    countingEffectLines(effects[how], type.family),
  );
}

export const EffectsNotes = (
  props: React.ComponentProps<typeof CountingEffectsNote> &
    Pick<
      React.ComponentProps<typeof SwitchEffectsNote>,
      "replaces" | "wholeLastYearFrom" | "taking"
    >,
) => (
  <>
    <CountingEffectsNote {...props} />
    <SwitchEffectsNote {...props} />
  </>
);
