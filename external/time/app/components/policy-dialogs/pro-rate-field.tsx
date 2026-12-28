import { tickClass } from "../../lib/dialog-form";
import type { DayUnit, FullTimeWeek } from "../../lib/policies";
import { proRateExample } from "../../lib/pro-rating";

/**
 * Whether a Type counted per Leave year is pro-rated by Working pattern, as
 * the Type dialog asks it, with what that gives a part-timer of `allowance`
 * in `unit`.
 */
export function ProRateField({
  proRate,
  onProRate,
  allowance,
  unit,
  fullTimeWeek,
  standardDay,
}: {
  proRate: boolean;
  onProRate: (proRate: boolean) => void;
  /** `NaN` until one's typed. */
  allowance: number;
  unit: DayUnit;
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
}) {
  return (
    <div className="flex flex-col gap-1">
      <input type="hidden" name="proRateShown" value="on" />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          name="proRate"
          className={tickClass}
          checked={proRate}
          onChange={(event) => onProRate(event.target.checked)}
        />
        Pro-rate by Working pattern
      </label>
      <p className="pl-6 text-xs text-muted-foreground">
        {proRateExample({
          proRate,
          allowance: Number.isFinite(allowance) ? allowance : undefined,
          unit,
          fullTimeWeek,
          standardDay,
        })}
      </p>
    </div>
  );
}
