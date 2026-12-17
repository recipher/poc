import { cn } from "@poc/ui/lib/utils";

import type { PolicySetup } from "../../data/policies-data";
import { resolveType } from "../../lib/effective-policy";
import { entrySummary, type Type } from "../../lib/policies";
import type { GridLayer } from "../policy-grid";
import { SettingRow } from "./setting-row";

/**
 * A wizard step listing one Family's `types`: each as the new Policy
 * inherits it from `parentStack`, or as `setup` changes or withdraws it.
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
          />
        );
      })}
    </ul>
  );
}
