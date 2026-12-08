import * as React from "react";
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/react/16/solid";
import { cn } from "cn";

import { Button } from "./button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/** One choice: what it submits and the name it shows. */
type MultiComboboxOption = {
  value: string;
  label: string;
};

type MultiComboboxProps = {
  /** The form field it submits each chosen option's value as. */
  name: string;
  options: readonly MultiComboboxOption[];
  /** What the trigger reads when nothing is chosen ("Nationwide"). */
  emptyLabel: string;
  /** What the trigger reads when too many are chosen to name ("3 Regions"). */
  countLabel: (count: number) => string;
  /** The most it names before it counts instead. Two unless given. */
  maxNamed?: number;
  searchPlaceholder?: string;
  defaultValue?: readonly string[];
  id?: string;
  className?: string;
} & Pick<
  React.ComponentProps<"button">,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

/** Matches a search against an item's name only, ignoring case. */
const byLabel = (_value: string, search: string, keywords?: string[]) =>
  (keywords?.[0] ?? "").toLowerCase().includes(search.trim().toLowerCase())
    ? 1
    : 0;

/**
 * Picks any number of many options by name, filtering as the User types, and
 * submits each chosen option's value under `name` (nothing when none is
 * chosen). Its trigger reads `emptyLabel` for none, else the chosen names in
 * the order given, or `countLabel` once there are more than `maxNamed`. The
 * list stays open as the User toggles. A `defaultValue` it doesn't offer is
 * dropped.
 */
function MultiCombobox({
  name,
  options,
  emptyLabel,
  countLabel,
  maxNamed = 2,
  searchPlaceholder,
  defaultValue = [],
  className,
  ...trigger
}: MultiComboboxProps) {
  const [open, setOpen] = React.useState(false);
  // Only ever among the options, so it never submits what it doesn't show.
  const [values, setValues] = React.useState(
    () =>
      new Set(
        defaultValue.filter((value) =>
          options.some((option) => option.value === value),
        ),
      ),
  );
  const chosen = options.filter((option) => values.has(option.value));

  const toggle = (value: string) =>
    setValues((previous) => {
      const next = new Set(previous);
      if (!next.delete(value)) next.add(value);
      return next;
    });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {chosen.map((option) => (
        <input
          key={option.value}
          type="hidden"
          name={name}
          value={option.value}
        />
      ))}
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("justify-between font-normal", className)}
          {...trigger}
        >
          <span
            className={cn(
              "truncate",
              chosen.length === 0 && "text-muted-foreground",
            )}
          >
            {chosen.length === 0
              ? emptyLabel
              : chosen.length > maxNamed
                ? countLabel(chosen.length)
                : chosen.map((option) => option.label).join(", ")}
          </span>
          <ChevronUpDownIcon
            aria-hidden
            className="size-4 text-muted-foreground"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) p-0"
      >
        <Command filter={byLabel}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList aria-multiselectable>
            <CommandEmpty>Nothing matches.</CommandEmpty>
            {options.map((option) => {
              const checked = values.has(option.value);
              return (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  keywords={[option.label]}
                  aria-checked={checked}
                  onSelect={() => toggle(option.value)}
                >
                  <span
                    aria-hidden
                    data-state={checked ? "checked" : "unchecked"}
                    className="flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input shadow-xs data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:bg-input/30 dark:data-[state=checked]:bg-primary"
                  >
                    {checked && <CheckIcon className="size-4" />}
                  </span>
                  <span className="truncate">{option.label}</span>
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export { MultiCombobox, type MultiComboboxOption };
