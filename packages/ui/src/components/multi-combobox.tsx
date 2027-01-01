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

type MultiComboboxOption = {
  value: string;
  label: string;
};

type MultiComboboxProps = {
  name: string;
  options: readonly MultiComboboxOption[];
  emptyLabel: string;
  countLabel: (count: number) => string;
  maxNamed?: number;
  searchPlaceholder?: string;
  defaultValue?: readonly string[];
  id?: string;
  className?: string;
} & Pick<
  React.ComponentProps<"button">,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

const byLabel = (_value: string, search: string, keywords?: string[]) =>
  (keywords?.[0] ?? "").toLowerCase().includes(search.trim().toLowerCase())
    ? 1
    : 0;

/**
 * Chooses any number from a list with a search box. Each choice submits its own
 * `name` field, so the server reads them with `getAll`. Use a `Combobox` for one
 * choice, and `Checkbox`es for a few options that fit in view.
 *
 * `emptyLabel` says what choosing none means, such as "All Countries". The button
 * names up to `maxNamed` choices, then shows `countLabel`.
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
          {/* Outside the list, which may hold only options. */}
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandList aria-multiselectable>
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
                    {checked && (
                      // Over the highlighted item's own colour for icons,
                      // which would hide the tick in its box.
                      <CheckIcon className="size-4 text-primary-foreground!" />
                    )}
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
