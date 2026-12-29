import { useOutletContext } from "react-router";

import {
  fieldLabels,
  fieldText,
  syncedDifferences,
  type Field,
} from "../lib/synced";
import type { HolidayOutletContext } from "./holiday";

export default function HolidayDetails() {
  const { holiday, regionNames } = useOutletContext<HolidayOutletContext>();
  const synced = holiday.corrected ? holiday.synced : null;
  const differences = new Map(
    synced
      ? syncedDifferences(holiday, synced, regionNames).map(
          ({ field, text }) => [field, text],
        )
      : [],
  );

  const shown = (field: Field) =>
    field !== "observed" || holiday.observed !== null || differences.has(field);

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        {(Object.keys(fieldLabels) as Field[]).filter(shown).map((field) => (
          <div key={field} className="contents">
            <dt className="text-muted-foreground">{fieldLabels[field]}</dt>
            <dd>
              {fieldText(holiday, field, regionNames)}
              {differences.has(field) && (
                <span className="block text-xs text-muted-foreground">
                  HolidayAPI: {differences.get(field)}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {synced && !synced.listed && (
        <p className="text-sm text-muted-foreground">
          HolidayAPI no longer lists this holiday
        </p>
      )}
    </div>
  );
}
