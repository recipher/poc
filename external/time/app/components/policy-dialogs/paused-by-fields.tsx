import { useId } from "react";

import { tickClass } from "../../lib/dialog-form";
import { pauserField, pauserValues, type Type } from "../../lib/policies";

/**
 * Which other Types pause `type`'s Accrual, as the Type dialog asks where
 * it's `monthly`. Kept while it's upfront, where they mean nothing, so going
 * back keeps them.
 */
export function PausedByFields({
  type,
  types,
  monthly,
  pausers,
  onPausers,
}: {
  type: Type;
  /** Every Type, which may pause it. */
  types: readonly Type[];
  monthly: boolean;
  /** The ids of those ticked. */
  pausers: readonly string[];
  onPausers: (pausers: readonly string[]) => void;
}) {
  const id = useId();
  if (!monthly) {
    return Object.entries(pauserValues(pausers)).map(([field, value]) => (
      <input key={field} type="hidden" name={field} value={value} />
    ));
  }
  const pausing = types.filter(
    (other) =>
      other.id !== type.id && (!other.archived || pausers.includes(other.id)),
  );
  return (
    <fieldset
      aria-labelledby={`${id}-paused-by`}
      className="flex flex-col gap-1.5"
    >
      <legend id={`${id}-paused-by`} className="mb-1 text-sm font-medium">
        Paused by
      </legend>
      <p className="text-xs text-muted-foreground">
        Each whole day of Approved or Recorded Time off of a Type ticked earns
        nothing and cuts the Leave year’s Entitlement.
      </p>
      {pausing.map((other) => (
        <label key={other.id} className="flex items-center gap-2">
          <input
            type="checkbox"
            name={pauserField(other.id)}
            className={tickClass}
            checked={pausers.includes(other.id)}
            onChange={(event) =>
              onPausers(
                event.target.checked
                  ? [...pausers, other.id]
                  : pausers.filter((id) => id !== other.id),
              )
            }
          />
          {other.name}
        </label>
      ))}
    </fieldset>
  );
}
