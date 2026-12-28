import { tickClass } from "../../lib/dialog-form";
import type { DayUnit, FullTimeWeek } from "../../lib/policies";
import { proRateExample, scaledUpExample } from "../../lib/pro-rating";
import type { useProRating } from "./use-pro-rating";

/**
 * Whether a Type counted per Leave year is pro-rated by Working pattern, as
 * the Type dialog asks it, with what that gives a part-timer of `allowance`
 * in `unit`; and, where it is, whether it scales up for more than full-time,
 * with what someone on six days a week gets.
 */
export function ProRateField({
  proRate,
  onProRate,
  scalesUp,
  onScalesUp,
  sendsScalesUp,
  allowance,
  unit,
  fullTimeWeek,
  standardDay,
}: ReturnType<typeof useProRating> & {
  /** `NaN` until one's typed. */
  allowance: number;
  unit: DayUnit;
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
}) {
  const example = {
    allowance: Number.isFinite(allowance) ? allowance : undefined,
    unit,
    fullTimeWeek,
    standardDay,
  };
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
        {proRateExample({ proRate, ...example })}
      </p>
      {proRate && (
        <div className="mt-1 flex flex-col gap-1 pl-6">
          {sendsScalesUp && (
            <input type="hidden" name="scalesUpShown" value="on" />
          )}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="scalesUp"
              className={tickClass}
              checked={scalesUp}
              onChange={(event) => onScalesUp(event.target.checked)}
            />
            Give more than the Allowance above full-time
          </label>
          <p className="pl-6 text-xs text-muted-foreground">
            {scaledUpExample({ scalesUp, ...example })}
          </p>
        </div>
      )}
    </div>
  );
}
