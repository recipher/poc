import type { DayUnit, FullTimeWeek } from "../../lib/policies";
import { proRateExample, scaledUpExample } from "../../lib/pro-rating";
import { Tick } from "../tick";
import type { useProRating } from "./use-pro-rating";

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
      <Tick
        name="proRate"
        checked={proRate}
        onTick={onProRate}
        hint={proRateExample({ proRate, ...example })}
      >
        Pro-rate by Working pattern
      </Tick>
      {proRate && (
        <div className="mt-1 flex flex-col gap-1 pl-6">
          {sendsScalesUp && (
            <input type="hidden" name="scalesUpShown" value="on" />
          )}
          <Tick
            name="scalesUp"
            checked={scalesUp}
            onTick={onScalesUp}
            hint={scaledUpExample({ scalesUp, ...example })}
          >
            Give more than the Allowance above full-time
          </Tick>
        </div>
      )}
    </div>
  );
}
