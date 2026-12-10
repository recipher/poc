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
  /** The form field it submits the chosen set's id as, "" for Default. */
  name: string;
  /**
   * The sets it may offer: the open ones, and the Pay group's own, if
   * that's Archived. It offers those of `frequency` and `kind`.
   */
  milestoneSets: readonly MilestoneSetOption[];
  frequency: PayFrequency | undefined;
  kind: MilestoneSetKind | undefined;
  /** The Pay group's own set, which it offers even if it's Archived. */
  own?: string | null;
  /** The chosen set's id, "" for Default. */
  value: string;
  onValueChange: (value: string) => void;
};

/**
 * A Pay group's Milestone set: "Default (<name>)" first, naming its Pay
 * frequency and kind's default, then the open sets of that frequency and
 * kind, and the Pay group's own, marked "(archived)" if it's Archived
 * (ADR 0051). Only "Default" until the frequency and kind are known.
 * Submits the chosen set's id as `name`, "" for Default.
 */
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
              {set.archived ? `${set.name} (archived)` : set.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
