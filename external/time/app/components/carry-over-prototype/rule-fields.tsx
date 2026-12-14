/** PROTOTYPE (#704), throwaway. */
import { Input } from "@poc/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";

import { tickClass } from "../../lib/dialog-form";
import { daysText } from "../../lib/policies";
import { months, type Rule } from "./model";

/** The three settings, as controls. Shared: the variants differ in where they sit. */
export function RuleFields({
  rule,
  onChange,
  allowance,
  disabled = false,
  inline = false,
}: {
  rule: Rule;
  onChange: (rule: Rule) => void;
  allowance: number;
  disabled?: boolean;
  inline?: boolean;
}) {
  const carries = rule.cap !== null;
  return (
    <div
      className={
        inline
          ? "flex flex-wrap items-center gap-x-4 gap-y-2"
          : "flex flex-col gap-3"
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className={tickClass}
            disabled={disabled}
            checked={carries}
            onChange={(event) =>
              onChange({
                ...rule,
                cap: event.target.checked ? 5 : null,
                expiry: event.target.checked ? rule.expiry : null,
              })
            }
          />
          Unused days carry over{carries && ", up to"}
        </label>
        {carries && (
          <>
            <Input
              type="number"
              aria-label="Most days carried over"
              min={0.5}
              step={0.5}
              className="w-20"
              disabled={disabled}
              value={rule.cap ?? ""}
              onChange={(event) =>
                onChange({
                  ...rule,
                  cap: Math.max(0.5, Number(event.target.value) || 0.5),
                })
              }
            />
            <span>days</span>
            <Select
              disabled={disabled}
              value={rule.expiry === null ? "never" : String(rule.expiry)}
              onValueChange={(value) =>
                onChange({
                  ...rule,
                  expiry: value === "never" ? null : Number(value),
                })
              }
            >
              <SelectTrigger aria-label="Carried days expire" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="never">and never expire</SelectItem>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    to use within {months(n)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
      </div>
      {carries && rule.cap! > allowance && (
        <p className="text-xs font-medium text-amber-700">
          More than the Allowance of {daysText(allowance)}: allowed, but is it
          meant?
        </p>
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className={tickClass}
          disabled={disabled}
          checked={rule.deficit}
          onChange={(event) =>
            onChange({ ...rule, deficit: event.target.checked })
          }
        />
        A deficit carries over too
      </label>
    </div>
  );
}
