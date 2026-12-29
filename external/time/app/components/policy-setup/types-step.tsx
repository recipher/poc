import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";

import { inOwnUnit, resolveType, unitIn } from "../../lib/effective-policy";
import { entrySummary, type PolicyEntry, type Type } from "../../lib/policies";
import type { GridLayer } from "../policy-grid";
import { saysTheSame, stepsText } from "../../lib/steps-text";
import type { SetupDraft } from "./copied-policy";
import { TypeNotReachedNote } from "../policy-dialogs/dialog-parts";
import { SettingRow } from "./setting-row";
import { stepsPart } from "./use-policy-setup";
import { atStart, inText } from "../../lib/place-names";

/**
 * A wizard step listing one Family's `types`: each as the new Policy
 * inherits it from `parentStack`, or as `setup` changes or withdraws it. One
 * that counts per Leave year has its Steps on a line under it.
 */
export function TypesStep({
  types,
  twoColumns,
  setup,
  parentStack,
  typeName,
  nameAbove,
  unitNote,
  notReached,
  account,
  edit,
  keepEntry,
  setEntry,
}: {
  types: Type[];
  /** Whether they show in two columns. */
  twoColumns: boolean;
  setup: SetupDraft;
  parentStack: GridLayer[];
  typeName: (typeId: string) => string | undefined;
  /** Whose what a Policy above gives is said to be, by that Policy, if any. */
  nameAbove: (from: GridLayer | undefined) => string;
  /** Says a Type's copy set its own unit, by the Type's id, if it did. */
  unitNote: (typeId: string) => string | undefined;
  /** The Accounts, by name, whose Workers a Region Policy won't reach for the Type with that id. */
  notReached: (typeId: string) => readonly string[];
  /** Whether the new Policy is an Account Policy, which can't withdraw. */
  account: boolean;
  edit: (part: string) => () => void;
  keepEntry: (typeId: string) => void;
  setEntry: (typeId: string, entry: PolicyEntry) => void;
}) {
  return (
    <ul className={cn("grid gap-2", twoColumns && "sm:grid-cols-2")}>
      {types.map((type) => {
        const set = setup.entries[type.id];
        // Its amounts said in the unit they're in, its own or not.
        const entry = set && inOwnUnit(set, unitIn(parentStack, type.id));
        const note = unitNote(type.id);
        const above = resolveType(parentStack, type.id);
        const settings = entry ?? above?.settings;
        return (
          <SettingRow
            key={type.id}
            label={type.name}
            inherited={entrySummary(above?.settings, typeName)}
            changed={
              entry === undefined
                ? undefined
                : entry === "withdrawn"
                  ? "Withdrawn here"
                  : entrySummary(entry, typeName)
            }
            same={
              entry !== undefined &&
              saysTheSame(entry, above?.settings, typeName)
            }
            parentName={nameAbove(above?.from)}
            onEdit={edit(type.id)}
            onKeep={() => keepEntry(type.id)}
            withdrawn={entry === "withdrawn"}
            onWithdraw={() => setEntry(type.id, "withdrawn")}
            withdrawRefusal={
              account
                ? "Only a Country’s or a Region’s Policy can withdraw a Type"
                : !above
                  ? `${atStart(inText(nameAbove(undefined)))} doesn’t offer it: there’s nothing to withdraw`
                  : undefined
            }
          >
            {note && <p className="text-xs text-muted-foreground">{note}</p>}
            <TypeNotReachedNote accounts={notReached(type.id)} />
            {settings &&
              settings !== "withdrawn" &&
              settings.counting.per === "leaveYear" && (
                <div
                  role="group"
                  aria-label={`${type.name}’s Steps`}
                  className="flex items-start justify-between gap-3 border-t pt-2 text-xs"
                >
                  <span className="shrink-0 py-1 font-medium">Steps</span>
                  <span className="min-w-0 flex-1 py-1">
                    {stepsText(
                      settings.counting.steps,
                      settings.counting.unit ?? "days",
                    )}
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    aria-label={`Change ${type.name}’s Steps`}
                    onClick={edit(stepsPart(type.id))}
                  >
                    Change
                  </Button>
                </div>
              )}
          </SettingRow>
        );
      })}
    </ul>
  );
}
