import type { FieldControl } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

import type { MilestoneSetKind } from "../lib/milestone-sets";
import {
  milestoneSetOptionsFor,
  type MilestoneSetOption,
} from "../lib/pay-group-milestone-sets";
import type { PayFrequency } from "../lib/pay-groups";

/** The select's value for Default: a Select's item can't be "". */
const defaultKey = "default";

type MilestoneSetSelectProps = {
  control: FieldControl;
  name: string;
  milestoneSets: readonly MilestoneSetOption[];
  frequency: PayFrequency | undefined;
  kind: MilestoneSetKind | undefined;
  own?: string | null;
  value: string;
  onValueChange: (value: string) => void;
};

export function MilestoneSetSelect({
  control,
  name,
  milestoneSets,
  frequency,
  kind,
  own,
  value,
  onValueChange,
}: MilestoneSetSelectProps) {
  const { defaultName, options } = milestoneSetOptionsFor(
    milestoneSets,
    frequency,
    kind,
    own,
  );
  // Only ever one of the options, so it never submits what it doesn't show.
  const chosen = options.some((set) => set.id === value) ? value : "";
  return (
    <>
      <input type="hidden" name={name} value={chosen} />
      <Select
        value={chosen || defaultKey}
        onValueChange={(next) => onValueChange(next === defaultKey ? "" : next)}
      >
        <SelectTrigger {...control} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={defaultKey}>
            {defaultName ? `Default (${defaultName})` : "Default"}
          </SelectItem>
          {options.map((set) => (
            <SelectItem key={set.id} value={set.id}>
              {set.archived ? `${set.name} (Archived)` : set.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
