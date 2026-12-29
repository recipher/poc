import { useState } from "react";

import { type DayCount, everyDayCounts } from "../../lib/day-counts";
import { dayCountSetBy, type TypeSettings } from "../../lib/policies";
import { dayCountSetting } from "../../lib/type-settings/day-count";
import type { Fields } from "../../lib/type-settings/setting";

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
