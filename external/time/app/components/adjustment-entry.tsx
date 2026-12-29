import { Button } from "@poc/ui/components/button";

import { shortDayText } from "../lib/days";
import type { Unit } from "../lib/unit-facts";
import { countedText } from "../lib/units";
import { Entry } from "./adjustment-dialog";
import { RecordBadge } from "./record-badge";

export function AdjustmentEntry({
  adjustment: { amount, madeAt, madeBy },
  unit,
  text,
  onCounter,
}: {
  adjustment: {
    amount: number | null;
    madeAt: string;
    madeBy: { name: string };
  };
  unit: Unit;
  text: string;
  onCounter?: (() => void) | undefined;
}) {
  return (
    <Entry
      label={
        <>
          <RecordBadge kind="adjustment" />
          <span className="text-xs text-muted-foreground">
            {madeBy.name}, {shortDayText(madeAt.slice(0, 10))}
          </span>
        </>
      }
      days={
        amount === null
          ? "–"
          : `${amount < 0 ? "−" : "+"}${countedText(amount, unit)}`
      }
    >
      {text}
      {onCounter && (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="ml-2 h-auto p-0 text-xs"
          aria-label={`Counter this: ${text}`}
          onClick={onCounter}
        >
          Counter this
        </Button>
      )}
    </Entry>
  );
}
