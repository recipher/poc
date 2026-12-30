import { FormField } from "@poc/ui/components/form-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

import { amountText } from "../../lib/policies";
import type { FirstYearSlice } from "../../lib/type-settings/whole-first-year";
import type { Unit } from "../../lib/unit-facts";
import { AmountInput } from "./dialog-parts";
import {
  firstYearChoices,
  type FirstYearChoice,
  type useFirstYear,
} from "./use-first-year";

/** What someone who starts partway through a Leave year gets by `choice`. */
function givesText(
  choice: FirstYearChoice,
  { firstYearByMonth }: FirstYearSlice,
  allowance: number,
  unit: Unit,
) {
  const gets = "Someone who starts partway through a Leave year gets";
  if (choice === "share") return `${gets} a share of the Allowance.`;
  if (choice === "whole") {
    const all = Number.isFinite(allowance)
      ? `all ${amountText(allowance, unit)}`
      : "the whole Allowance";
    return `${gets} ${all}. Only the Start date stops cutting it down: a Leaving date, a Waiting period that earns nothing and pro-rating still do.`;
  }
  const { amount = Number.NaN, most = Number.NaN } = firstYearByMonth ?? {};
  const example =
    Number.isFinite(amount) && Number.isFinite(most)
      ? ` With 6 full months left in it, someone gets ${amountText(Math.min(6 * amount, most), unit)}.`
      : "";
  return `In the Leave year that holds their Start date, even on its first day, a joiner gets this instead of the Allowance. A full month runs to the day before the same date in the next.${example}`;
}

export function FirstYearField({
  id,
  firstYear: { choice, onChoice, typed, onTyped, says, sent },
  allowance,
  unit,
  errors,
}: {
  id: string;
  firstYear: ReturnType<typeof useFirstYear>;
  allowance: number;
  unit: Unit;
  errors: Partial<Record<string, string>>;
}) {
  return (
    <>
      {sent && <input type="hidden" name="wholeFirstYearShown" value="on" />}
      {choice === "whole" && (
        <input type="hidden" name="wholeFirstYear" value="on" />
      )}
      {choice === "byMonth" && (
        <input type="hidden" name="firstYearByMonth" value="on" />
      )}
      <FormField
        name="wholeFirstYear"
        id={id}
        label="Give joiners in their first Leave year"
        hint={givesText(choice, says, allowance, unit)}
        error={errors.wholeFirstYear}
      >
        {(control) => (
          <Select
            value={choice}
            onValueChange={(value) => onChoice(value as FirstYearChoice)}
          >
            <SelectTrigger
              id={control.id}
              aria-describedby={control["aria-describedby"]}
              aria-invalid={control["aria-invalid"]}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(firstYearChoices).map(([value, text]) => (
                <SelectItem key={value} value={value}>
                  {text}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      {choice === "byMonth" && (
        <div className="grid grid-cols-2 gap-4">
          <FormField
            name="firstYearMonthAmount"
            id={`${id}-amount`}
            label="For each full month"
            error={errors.firstYearMonthAmount}
          >
            {(control) => (
              <AmountInput
                control={control}
                name="firstYearMonthAmount"
                label="For each full month"
                unit={unit}
                typed={typed.amount}
                onChange={(amount) => onTyped({ ...typed, amount })}
              />
            )}
          </FormField>
          <FormField
            name="firstYearMost"
            id={`${id}-most`}
            label="Up to"
            error={errors.firstYearMost}
          >
            {(control) => (
              <AmountInput
                control={control}
                name="firstYearMost"
                label="Up to"
                unit={unit}
                typed={typed.most}
                onChange={(most) => onTyped({ ...typed, most })}
              />
            )}
          </FormField>
        </div>
      )}
    </>
  );
}
