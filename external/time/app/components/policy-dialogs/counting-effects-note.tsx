import type { ReactNode } from "react";

import {
  countingEffectLines,
  switchEffectLines,
} from "../../lib/counting-change";
import { entitlementEffectLines } from "../../lib/entitlement-effects";
import { listed } from "../../lib/listed";
import type { Type } from "../../lib/policies";
import type { SetupPreview } from "../../lib/use-setup-preview";
import { AmberNote } from "./dialog-parts";
import type { Doing, TypeEffects } from "./use-type-effects";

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

const WorkingNote = ({ children }: { children: ReactNode }) => (
  <p className="text-xs text-muted-foreground">{children}</p>
);

/** Said while a change is worked out, before it's saved. */
const workingOut = "Working out whose Time off or Entitlement this changes…";

export function SetupPreviewNote({
  working,
  effect,
  changing = { leavers: [], taken: [] },
  typeName,
}: SetupPreview & { typeName: (typeId: string) => string | undefined }) {
  if (working) {
    return <WorkingNote>{workingOut}</WorkingNote>;
  }
  const names = effect?.typeIds.flatMap((id) => typeName(id) ?? []) ?? [];
  // One warning, whichever of the two it changes.
  const lines = entitlementEffectLines(changing, typeName);
  const change = `${onceAdded}, ${changing.taken.length > 0 ? "Balances" : "leavers’ Entitlements"} change`;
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
      {lines.length > 0 && (
        <AmberNote label={change} className="flex flex-col gap-1">
          <p className="font-medium">{change}:</p>
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </AmberNote>
      )}
    </>
  );
}

export function EffectsNotes({
  type,
  effects: { settingUp, doing, counting, switching },
}: {
  type: Type;
  effects: TypeEffects;
}) {
  const effects = counting.found?.effects;
  const { switching: switched, changing } = switching.found ?? {};
  return (
    <>
      {counting.working ? (
        <WorkingNote>
          Working out what this does to what’s already here…
        </WorkingNote>
      ) : (
        effects &&
        doingNotes(doing, settingUp, (how) =>
          countingEffectLines(effects[how], type.family),
        )
      )}
      {switching.working ? (
        <WorkingNote>{workingOut}</WorkingNote>
      ) : (
        doingNotes(doing, settingUp, (how) => [
          ...(switched?.[how] ? switchEffectLines(switched[how]) : []),
          ...(changing?.[how]
            ? entitlementEffectLines(changing[how], () => type.name)
            : []),
        ])
      )}
    </>
  );
}
