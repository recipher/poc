import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId } from "react";

import { deadlineKinds } from "../../lib/deadlines";
import { tickClass } from "../../lib/dialog-form";
import {
  mostBlocksLimit,
  mostWindowClose,
  type WindowCloseUnit,
  windowCloseUnits,
} from "../../lib/policies";
import type { TypedDeadline } from "./deadline-values";

const deadlineNames = {
  none: "No Deadline",
  start: "Start within",
  finish: "Finish within",
} as const satisfies Record<TypedDeadline["by"], string>;

/**
 * An Occasion's Deadline (ADR 0103), none, to start by or to finish by, and
 * optionally the most Blocks it's usually taken in. Neither refuses leave.
 */
export function DeadlineFields({
  typed,
  onChange,
  errors,
}: {
  typed: TypedDeadline;
  onChange: (typed: TypedDeadline) => void;
  errors: Partial<Record<string, string>>;
}) {
  const id = useId();
  const { by, count, unit, blocksLimited, blocks } = typed;
  const wrong =
    errors.deadlineBy ?? errors.deadlineCount ?? errors.deadlineUnit;
  return (
    <>
      <fieldset
        aria-describedby={wrong ? `${id}-wrong` : undefined}
        className="flex flex-col gap-1.5"
      >
        <legend className="mb-1.5 text-sm font-medium">Deadline</legend>
        <div className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="deadlineBy" value={by} />
          <Select
            value={by}
            onValueChange={(next) =>
              onChange({ ...typed, by: next as TypedDeadline["by"] })
            }
          >
            <SelectTrigger aria-label="Deadline" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["none", ...deadlineKinds] as const).map((value) => (
                <SelectItem key={value} value={value}>
                  {deadlineNames[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {by !== "none" && (
            <>
              <Input
                name="deadlineCount"
                type="number"
                aria-label="Deadline’s length"
                aria-invalid={errors.deadlineCount ? true : undefined}
                min={1}
                max={mostWindowClose[unit]}
                className="w-18"
                value={count}
                onChange={(event) =>
                  onChange({ ...typed, count: event.target.value })
                }
              />
              <input type="hidden" name="deadlineUnit" value={unit} />
              <Select
                value={unit}
                onValueChange={(next) =>
                  onChange({ ...typed, unit: next as WindowCloseUnit })
                }
              >
                <SelectTrigger aria-label="Deadline in" className="w-26">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {windowCloseUnits.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
        </div>
        {wrong && (
          <p
            id={`${id}-wrong`}
            className="text-xs font-medium text-destructive"
          >
            {wrong}
          </p>
        )}
        {by !== "none" && (
          <p className="text-xs text-muted-foreground">
            The Occasion’s date is the first day. Later is shown, never refused.
          </p>
        )}
      </fieldset>
      <div className="flex flex-wrap items-start gap-3">
        <label className="flex h-9 items-center gap-2">
          <input
            type="checkbox"
            name="blocksLimited"
            className={tickClass}
            checked={blocksLimited}
            onChange={(event) =>
              onChange({ ...typed, blocksLimited: event.target.checked })
            }
          />
          Warn past a number of Blocks
        </label>
        {blocksLimited && (
          <div className="flex flex-col gap-1">
            <Input
              name="mostBlocks"
              type="number"
              aria-label="Most Blocks"
              aria-invalid={errors.mostBlocks ? true : undefined}
              min={1}
              max={mostBlocksLimit}
              className="w-24"
              value={blocks}
              onChange={(event) =>
                onChange({ ...typed, blocks: event.target.value })
              }
            />
            {errors.mostBlocks && (
              <p className="text-xs font-medium text-destructive">
                {errors.mostBlocks}
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}
