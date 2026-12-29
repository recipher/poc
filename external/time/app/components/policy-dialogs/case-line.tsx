import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { FormField } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import { type ReactNode, useId } from "react";

import { tickClass } from "../../lib/dialog-form";
import { mostCaseNameCharacters, type OccasionUnit } from "../../lib/policies";
import { type EditedCase, caseLineText } from "./case-values";
import { DeadlineFields } from "./deadline-fields";
import { AmountInput } from "./dialog-parts";

/**
 * One Case in the Cases dialog: a line with its name and what it gives,
 * which opens, one line at a time, to its name, its amount or none fixed,
 * its Deadline and most Blocks, its place in the order, and "Remove this
 * Case". `marks` go beside its name, and `was`, what the layer above gives
 * where that differs, under what it gives.
 */
export function CaseLine({
  one,
  unit,
  open,
  isFirst,
  isLast,
  errors,
  marks,
  was,
  onToggle,
  onChange,
  onMove,
  onRemove,
}: {
  one: EditedCase;
  unit: OccasionUnit;
  open: boolean;
  isFirst: boolean;
  isLast: boolean;
  /** What the action refused of it, by the fields of a single amount. */
  errors: Partial<Record<string, string>>;
  marks?: ReactNode;
  was?: ReactNode;
  onToggle: () => void;
  onChange: (to: Partial<EditedCase>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const name = one.name.trim() === "" ? "New Case" : one.name;
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  const wrong = Object.values(errors).length > 0;
  return (
    <li className="rounded-md border">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? `${id}-fields` : undefined}
        className="flex w-full items-start gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
        onClick={onToggle}
      >
        <Chevron
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
        <span className="min-w-0 flex-1">
          <span className="block font-medium break-words">
            {name}
            {marks}
          </span>
          <span className="block text-xs text-muted-foreground">
            {caseLineText(one, unit)}
          </span>
          {was}
          {wrong && !open && (
            <span
              data-refusal
              className="block text-xs font-medium text-destructive"
            >
              Something here needs putting right
            </span>
          )}
        </span>
      </button>
      {open && (
        <div
          id={`${id}-fields`}
          className="flex flex-col gap-4 border-t px-3 py-3"
        >
          <FormField
            name="name"
            id={`${id}-name`}
            label="Case’s name"
            hint="The Worker and their Approvers see it"
            error={errors.name}
          >
            {(control) => (
              <Input
                {...control}
                name="name"
                maxLength={mostCaseNameCharacters}
                placeholder="Death of a parent, say"
                value={one.name}
                onChange={(event) => onChange({ name: event.target.value })}
              />
            )}
          </FormField>
          {!one.noFixedAmount && (
            <FormField
              name="occasionAllowance"
              id={`${id}-allowance`}
              label="Allowance"
              hint={
                {
                  days: "Days an Occasion, in half days; 0 for none",
                  hours: "Hours and minutes an Occasion; 0 for none",
                  weeks: "Whole weeks an Occasion; 0 for none",
                  calendarDays: "Whole calendar days an Occasion; 0 for none",
                }[unit]
              }
              error={errors.occasionAllowance}
            >
              {(control) => (
                <AmountInput
                  control={control}
                  name="occasionAllowance"
                  label="Allowance"
                  unit={unit}
                  typed={one.allowance}
                  onChange={(allowance) => onChange({ allowance })}
                />
              )}
            </FormField>
          )}
          <label className="-mt-2 flex h-7 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className={tickClass}
              checked={one.noFixedAmount}
              onChange={(event) =>
                onChange({ noFixedAmount: event.target.checked })
              }
            />
            No fixed amount
          </label>
          <DeadlineFields
            typed={one.deadline}
            onChange={(deadline) => onChange({ deadline })}
            errors={errors}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isFirst}
              onClick={() => onMove(-1)}
            >
              <ArrowUpIcon aria-hidden className="size-4" />
              Move up
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isLast}
              onClick={() => onMove(1)}
            >
              <ArrowDownIcon aria-hidden className="size-4" />
              Move down
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-auto"
              // A list has one at least.
              disabled={isFirst && isLast}
              onClick={onRemove}
            >
              Remove this Case
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
