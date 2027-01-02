import { useId } from "react";

import { pauserField, pauserValues, type Type } from "../../lib/policies";
import { Tick } from "../tick";

export function PausedByFields({
  type,
  types,
  monthly,
  pausers,
  onPausers,
}: {
  type: Type;
  types: readonly Type[];
  monthly: boolean;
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
      {/* Read down each column, as they’re in order of name. */}
      <div className="-mb-1.5 gap-4 sm:columns-2">
        {pausing.map((other) => (
          <div key={other.id} className="break-inside-avoid pb-1.5">
            <Tick
              name={pauserField(other.id)}
              checked={pausers.includes(other.id)}
              onTick={(ticked) =>
                onPausers(
                  ticked
                    ? [...pausers, other.id]
                    : pausers.filter((id) => id !== other.id),
                )
              }
            >
              {other.name}
            </Tick>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
