import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

import { deadlineKinds } from "../../lib/deadlines";
import {
  mostBlocksLimit,
  mostWindowClose,
  type WindowCloseUnit,
  windowCloseUnits,
} from "../../lib/policies";
import type { TypedDeadline } from "./deadline-values";
import type { FieldOf } from "./dialog-parts";
import { Tick } from "../tick";

const deadlineNames = {
  none: "No Deadline",
  start: "Start within",
  finish: "Finish within",
} as const satisfies Record<TypedDeadline["by"], string>;

export function DeadlineFields({
  typed,
  onChange,
  field,
}: {
  typed: TypedDeadline;
  onChange: (typed: TypedDeadline) => void;
  field: FieldOf;
}) {
  const { by, count, unit, blocksLimited, blocks } = typed;
  const length = field("deadlineCount");
  return (
    <>
      <FormField
        {...length}
        group
        label="Deadline"
        hint={
          by === "none"
            ? undefined
            : "The Occasion’s date is the first day. Later is shown, never refused."
        }
        error={
          length.error ??
          field("deadlineBy").error ??
          field("deadlineUnit").error
        }
      >
        {({ "aria-labelledby": label, ...control }) => (
          <div
            role="group"
            aria-labelledby={label}
            className="flex flex-wrap items-center gap-2"
          >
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
                  {...control}
                  name="deadlineCount"
                  type="number"
                  aria-label="Deadline’s length"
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
        )}
      </FormField>
      <MostBlocksField
        limited={blocksLimited}
        onLimited={(blocksLimited) => onChange({ ...typed, blocksLimited })}
        blocks={blocks}
        onBlocks={(blocks) => onChange({ ...typed, blocks })}
        field={field}
      />
    </>
  );
}

/** Whether a Worker is warned past a number of Blocks, and how many. */
export function MostBlocksField({
  limited,
  onLimited,
  blocks,
  onBlocks,
  field,
}: {
  limited: boolean;
  onLimited: (limited: boolean) => void;
  blocks: string;
  onBlocks: (blocks: string) => void;
  field: FieldOf;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Tick name="blocksLimited" checked={limited} onTick={onLimited}>
        Warn past a number of Blocks
      </Tick>
      {limited && (
        <div className="pl-6">
          <FormField
            {...field("mostBlocks")}
            label="Most Blocks"
            hint={`1 to ${mostBlocksLimit}`}
          >
            {(control) => (
              <Input
                {...control}
                name="mostBlocks"
                type="number"
                min={1}
                max={mostBlocksLimit}
                className="w-24"
                value={blocks}
                onChange={(event) => onBlocks(event.target.value)}
              />
            )}
          </FormField>
        </div>
      )}
    </div>
  );
}
