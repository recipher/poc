import { tickClass } from "../../lib/dialog-form";
import { amountText } from "../../lib/policies";
import { FieldError } from "./dialog-parts";
import type { Unit } from "../../lib/unit-facts";

/**
 * Whether a Type counted per Leave year gives joiners the whole of their
 * first, as the Type dialog asks it, with what that comes to of `allowance`
 * in `unit`: only where the Allowance is given upfront.
 */
export function WholeFirstYearField({
  own,
  above,
  checked,
  onChecked,
  allowance,
  unit,
  error,
}: {
  /** What the Policy itself says, if it does. */
  own: boolean | null | undefined;
  /** What the layers above come to. */
  above: boolean | null | undefined;
  checked: boolean;
  onChecked: (checked: boolean) => void;
  /** `NaN` until one's typed. */
  allowance: number;
  unit: Unit;
  error: string | undefined;
}) {
  // Left off, it goes unsaid unless there's something it turns off.
  const sent = checked || above === true || own != null;
  const all = Number.isFinite(allowance)
    ? `all ${amountText(allowance, unit)}`
    : "the whole Allowance";
  return (
    <div className="flex flex-col gap-1">
      {sent && <input type="hidden" name="wholeFirstYearShown" value="on" />}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="wholeFirstYear"
          className={tickClass}
          checked={checked}
          onChange={(event) => onChecked(event.target.checked)}
        />
        Give joiners the whole first Leave year
      </label>
      <p className="pl-6 text-xs text-muted-foreground">
        {checked
          ? `Someone who starts partway through a Leave year gets ${all}. Only the Start date stops cutting it down: a Leaving date, a Waiting period that earns nothing and pro-rating still do.`
          : "Someone who starts partway through a Leave year gets a share of the Allowance."}
      </p>
      {error && <FieldError className="pl-6">{error}</FieldError>}
    </div>
  );
}
