import { useEffect, useRef } from "react";
import { useFetcher } from "react-router";

import {
  type CountingEffects,
  countingEffectLines,
  countingMayAffect,
  switchEffectLines,
  switchMayAffect,
} from "../../lib/counting-change";
import type { Resolved } from "../../lib/effective-policy";
import {
  type Counting,
  type CountingPer,
  type PolicyEntry,
  type Type,
  type TypeSettings,
  unitOf,
} from "../../lib/policies";
import type { RollingRuns } from "../../lib/rolling-setting";
import type { Unit } from "../../lib/unit-facts";
import type { SetupSwitching } from "../../lib/use-setup-switching";
import { listed } from "../../lib/listed";
import type { PolicyFormResult } from "../../lib/policy-forms";
import { handBackLabel, type NamedPolicy } from "./dialog-values";
import { AmberNote } from "./dialog-parts";
import { inText } from "../../lib/place-names";

/** One thing the dialog may do, and how the note says it. */
interface Doing {
  how: keyof CountingEffects;
  /** The button that does it, by its name, but for the one that saves. */
  button?: string;
}

/** How `counting` counts, and which way it runs where it does. */
const wayOf = (counting: Counting) => ({
  per: counting.per,
  runs: counting.per === "rolling" ? counting.runs : undefined,
});

/** What the Policy's Workers have now: nothing where it isn't offered. */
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

/** What the dialog's buttons may each do. */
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

/**
 * Each way's lines, under what does it, where it has any: ways that do the
 * same under one heading, so the note stays short above the buttons.
 */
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

/**
 * How many Workers adding a whole Policy would count the Time off of again,
 * and whose Balance would fall below nothing, over all the Types that come
 * into or out of calendar days or count others of them, by name.
 */
export function SetupSwitchingNote({
  working,
  effect,
  typeName,
}: SetupSwitching & { typeName: (typeId: string) => string | undefined }) {
  if (working) {
    return (
      <p className="text-xs text-muted-foreground">
        Working out whose Time off this counts again…
      </p>
    );
  }
  if (!effect) return null;
  const names = effect.typeIds.flatMap((id) => typeName(id) ?? []);
  return (
    <AmberNote label={onceAdded} className="flex flex-col gap-1">
      <p className="font-medium">
        {onceAdded}, {listed(names)} {names.length === 1 ? "counts" : "count"}{" "}
        other days:
      </p>
      {switchEffectLines(effect).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </AmberNote>
  );
}

/** How long the dialog's fields stay as they are before it asks, in ms. */
const settled = 400;

/**
 * How many Workers saving, and taking the Type off the Policy, would each
 * count the Time off of `type` again for, and whose Balance would fall below
 * nothing, where it comes into or out of calendar days or counts others of
 * them (ADR 0119). The page's action works it out from the whole form it's in,
 * as saving would (`preview-switch`), once its fields have settled, and it's
 * asked only where calendar days are on either side, or it hides what a Region
 * Policy says of the Type.
 */
function SwitchEffectsNote({
  type,
  policy,
  entry,
  above,
  unit,
  withdraws,
  replaces = false,
  action,
}: {
  type: Type;
  policy: NamedPolicy;
  entry: PolicyEntry | undefined;
  above: Resolved<NamedPolicy> | undefined;
  /** What the dialog would have it count in. */
  unit: Unit;
  withdraws: boolean;
  /** Whether setting it hides what a Region's Policy says of it (ADR 0121). */
  replaces?: boolean;
  action?: string | undefined;
}) {
  const settingUp = action !== undefined;
  const now = standingNow({ entry, above, settingUp });
  const doing = doingsOf({ policy, entry, above, withdraws, settingUp });
  const asked =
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
  const switching = data && "ok" in data ? data.switching : undefined;
  return (
    <div ref={place} className="flex flex-col gap-4 empty:hidden">
      {state !== "idle" ? (
        <p className="text-xs text-muted-foreground">
          Working out whose Time off this counts again…
        </p>
      ) : (
        doingNotes(doing, settingUp, (how) => {
          const effect = switching?.[how];
          return effect ? switchEffectLines(effect) : [];
        })
      )}
    </div>
  );
}

/**
 * What saving, and taking the Type off the Policy, would each do to what's
 * already there of `type` (ADR 0103), with the Workers it reaches counted,
 * and only the lines that apply. A note, never a refusal. The Policy page's
 * action works it out afresh for each way chosen (`preview-type`), and it's
 * asked only where per Occasion is on either side, or Rolling periods
 * start, stop or turn the other way.
 */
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
  /** What the Policy says of it now, if anything. */
  entry: PolicyEntry | undefined;
  /** What the layers above give. */
  above: Resolved<NamedPolicy> | undefined;
  /** How the dialog would have it count, and in what. */
  counts: CountingPer;
  unit: Unit;
  /** Which way a Rolling period would run, whatever is chosen. */
  runs: RollingRuns;
  /** Whether the dialog offers to withdraw it. */
  withdraws: boolean;
  /** Where to ask, for a Policy set up in one go: the page's own unless given. */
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

/**
 * What the dialog's buttons would each do to what's already there of `type`:
 * as it counts another way, and as it comes into or out of calendar days.
 */
export const EffectsNotes = (
  props: React.ComponentProps<typeof CountingEffectsNote> &
    Pick<React.ComponentProps<typeof SwitchEffectsNote>, "replaces">,
) => (
  <>
    <CountingEffectsNote {...props} />
    <SwitchEffectsNote {...props} />
  </>
);
