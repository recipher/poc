import { useState } from "react";

import { tickClass } from "../../lib/dialog-form";
import { amountText, type Unit } from "../../lib/policies";

/**
 * Whether a Type counted per Leave year gives joiners the whole of their
 * first, as the Type dialog asks it, with what that comes to of `allowance`
 * in `unit`: only where the Allowance is given upfront.
 */
export function WholeFirstYearField({
  own,
  above,
  values,
  allowance,
  unit,
  error,
}: {
  /** What the Policy itself says, if it does. */
  own: boolean | null | undefined;
  /** What the layers above come to. */
  above: boolean | null | undefined;
  /** What was last sent, if anything was. */
  values: Record<string, string> | undefined;
  /** `NaN` until one's typed. */
  allowance: number;
  unit: Unit;
  error: string | undefined;
}) {
  const [checked, setChecked] = useState(
    values ? values.wholeFirstYear !== undefined : (own ?? above) === true,
  );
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
          onChange={(event) => setChecked(event.target.checked)}
        />
        Give joiners the whole first Leave year
      </label>
      <p className="pl-6 text-xs text-muted-foreground">
        {checked
          ? `Someone who starts partway through a Leave year gets ${all}. A Leaving date still cuts it down.`
          : "Someone who starts partway through a Leave year gets a share of the Allowance."}
      </p>
      {error && (
        <p className="pl-6 text-xs font-medium text-destructive">{error}</p>
      )}
    </div>
  );
}
