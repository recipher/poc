import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";

import type { PolicySetup } from "../../data/policies-data";
import { resolveType } from "../../lib/effective-policy";
import { countsInHours, entrySummary, type Type } from "../../lib/policies";
import type { GridLayer } from "../policy-grid";
import { stepsText } from "../../lib/steps-text";
import { SettingRow } from "./setting-row";
import { stepsPart } from "./use-policy-setup";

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
  parentName,
  account,
  edit,
  keepEntry,
  setEntry,
}: {
  types: Type[];
  /** Whether they show in two columns. */
  twoColumns: boolean;
  setup: PolicySetup;
  parentStack: GridLayer[];
  typeName: (typeId: string) => string | undefined;
  parentName: string;
  /** Whether the new Policy is an Account Policy, which can't withdraw. */
  account: boolean;
  edit: (part: string) => () => void;
  keepEntry: (typeId: string) => void;
  setEntry: (typeId: string, entry: PolicySetup["entries"][string]) => void;
}) {
  return (
    <ul className={cn("grid gap-2", twoColumns && "sm:grid-cols-2")}>
      {types.map((type) => {
        const entry = setup.entries[type.id];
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
            parentName={parentName}
            onEdit={edit(type.id)}
            onKeep={() => keepEntry(type.id)}
            withdrawn={entry === "withdrawn"}
            onWithdraw={() => setEntry(type.id, "withdrawn")}
            withdrawRefusal={
              account
                ? "Only a Country Policy can withdraw a Type"
                : !above
                  ? `${parentName} doesn’t offer it: there’s nothing to withdraw`
                  : undefined
            }
          >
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
                      settings.counting.unit ??
                        (above && countsInHours(above.settings)
                          ? "hours"
                          : "days"),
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
