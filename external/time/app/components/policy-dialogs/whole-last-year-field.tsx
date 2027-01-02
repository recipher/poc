import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

import type { FieldOf } from "./dialog-parts";

import {
  amountText,
  sentenceCase,
  type WholeLastYearFrom,
  wholeLastYearChoices,
} from "../../lib/policies";
import type { Unit } from "../../lib/unit-facts";

const choiceText = (from: WholeLastYearFrom) =>
  from === "off" ? "off" : `from the ${from} Leave year`;

/** What someone who leaves partway through a Leave year gets, where it's `from`. */
const givesText = (from: WholeLastYearFrom, all: string) => {
  const gets = "Someone who leaves partway through a Leave year gets";
  if (from === "off") return `${gets} a share of the Allowance.`;
  return `${gets} ${all}${
    from === "first"
      ? ""
      : `, or a share if they leave before their ${from}. The first is the one holding their Start date`
  }. Only the Leaving date stops cutting it down.`;
};

/** `inherit`, or what the Policy itself sets. */
export type WholeLastYearChoice = WholeLastYearFrom | "inherit";

export function WholeLastYearField({
  field,
  isDefault,
  own,
  above,
  chosen,
  onChosen,
  allowance,
  unit,
}: {
  field: FieldOf;
  isDefault: boolean;
  own: WholeLastYearFrom | null | undefined;
  above: WholeLastYearFrom | null | undefined;
  chosen: WholeLastYearChoice;
  onChosen: (chosen: WholeLastYearChoice) => void;
  allowance: number;
  unit: Unit;
}) {
  const inherited = above ?? "off";
  const from = chosen === "inherit" ? inherited : chosen;
  // The Default Policy's goes unsaid where it's off, as nothing above it says.
  const sent =
    chosen !== "inherit" && !(isDefault && chosen === "off" && own == null);
  const all = Number.isFinite(allowance)
    ? `all ${amountText(allowance, unit)}`
    : "the whole Allowance";
  return (
    <FormField
      {...field("wholeLastYearFrom")}
      label="Give leavers the whole last Leave year"
      hint={givesText(from, all)}
    >
      {(control) => (
        <>
          {sent && (
            <input type="hidden" name="wholeLastYearFrom" value={chosen} />
          )}
          <Select
            value={chosen}
            onValueChange={(value) => onChosen(value as WholeLastYearChoice)}
          >
            <SelectTrigger {...control}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!isDefault && (
                <SelectItem value="inherit">
                  As above ({choiceText(inherited)})
                </SelectItem>
              )}
              {wholeLastYearChoices.map((choice) => (
                <SelectItem key={choice} value={choice}>
                  {sentenceCase(choiceText(choice))}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      )}
    </FormField>
  );
}
