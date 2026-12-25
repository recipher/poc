import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { useId, useState } from "react";

import {
  type PreviewedType,
  previewedYearsOf,
} from "../../lib/leave-year-preview";
import { type LeaveYear, mostLeaveYearDay } from "../../lib/leave-year-setting";

/**
 * The first Leave years of someone who starts on a day the Administrator
 * can change, `today` at first, by the `leaveYear` chosen: each one's dates,
 * what they'd have of a Type, and why. It's of the first of `types`, those
 * the Policy counts per Leave year, until another is chosen, and of the
 * dates alone where there are none. None of its fields is sent.
 */
export function LeaveYearPreview({
  leaveYear,
  types,
  today,
}: {
  /** The start chosen, or nothing while its day isn't one. */
  leaveYear: LeaveYear | undefined;
  types: readonly PreviewedType[];
  today: string;
}) {
  const id = useId();
  const [startDate, setStartDate] = useState(today);
  const [typeId, setTypeId] = useState(types[0]?.id);
  const type = types.find((one) => one.id === typeId);
  const years = leaveYear
    ? previewedYearsOf({ leaveYear, startDate, counting: type?.counting })
    : [];
  return (
    <section
      aria-label="Preview"
      className="flex flex-col rounded-md bg-muted/50 p-3 text-sm"
    >
      <div className="grid gap-x-3 sm:grid-cols-[max-content_1fr]">
        <FormField
          name="previewedStart"
          id={`${id}-start`}
          label="Someone who starts on"
        >
          {(control) => (
            <Input
              {...control}
              type="date"
              className="w-full bg-background"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          )}
        </FormField>
        {type && (
          <FormField
            name="previewedType"
            id={`${id}-type`}
            label="would have, of"
          >
            {(control) => (
              <Select value={type.id} onValueChange={setTypeId}>
                <SelectTrigger {...control} className="w-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {types.map(({ id, name }) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
        )}
      </div>
      {years.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {leaveYear
            ? "Give the day they start to see their first Leave years."
            : `Give a day from 1 to ${mostLeaveYearDay} to see their first Leave years.`}
        </p>
      ) : (
        <ol aria-label="Their first Leave years" className="divide-y">
          {years.map(({ start, dates, amount, why }) => (
            <li key={start} className="py-1.5">
              <span className="flex justify-between gap-3 tabular-nums">
                {dates}
                {amount && <span className="font-medium">{amount}</span>}
              </span>
              {why && (
                <span className="block text-xs text-muted-foreground">
                  {why}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
