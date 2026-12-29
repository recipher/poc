import { useState } from "react";

import { type DayCount, everyDayCounts } from "../../lib/day-counts";
import { dayCountSetBy, type TypeSettings } from "../../lib/policies";
import { dayCountSetting } from "../../lib/type-settings/day-count";
import type { Fields } from "../../lib/type-settings/setting";

/**
 * Which days the Type dialog has a Type in calendar days count, and how it's
 * changed: starting from what the form's fields last sent say, `values`, if
 * refused, or else from `initial`, every day where nothing is.
 */
export function useDayCount(values: Fields | undefined, initial: TypeSettings) {
  const [dayCount, onDayCount] = useState<DayCount>(
    (values
      ? dayCountSetting.form.read(
          values,
          { unit: "calendarDays", newId: () => "" },
          () => undefined,
        ).dayCount
      : dayCountSetBy(initial)) ?? everyDayCounts,
  );
  return { dayCount, onDayCount };
}
