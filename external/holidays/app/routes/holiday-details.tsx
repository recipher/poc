import { DetailList } from "@poc/ui/components/detail-list";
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
      <DetailList
        details={(Object.keys(fieldLabels) as Field[])
          .filter(shown)
          .map((field) => ({
            label: fieldLabels[field],
            value: (
              <>
                {fieldText(holiday, field, regionNames)}
                {differences.has(field) && (
                  <span className="block text-xs text-muted-foreground">
                    HolidayAPI: {differences.get(field)}
                  </span>
                )}
              </>
            ),
          }))}
      />
      {synced && !synced.listed && (
        <p className="text-sm text-muted-foreground">
          HolidayAPI no longer lists this Holiday.
        </p>
      )}
    </div>
  );
}
