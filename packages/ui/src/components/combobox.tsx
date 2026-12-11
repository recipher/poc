import * as React from "react";
import { ChevronUpDownIcon } from "@heroicons/react/16/solid";
import { cn } from "cn";

import { ArchivedBadge } from "./archived-badge";
import { Button } from "./button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/** One choice: what it submits, the name it shows, and if it's Archived. */
type ComboboxOption = {
  value: string;
  label: string;
  archived?: boolean;
};

type ComboboxProps = {
  /** The form field it submits the chosen option's value as. */
  name: string;
  options: readonly ComboboxOption[];
  /** The label of the first choice, which chooses nothing and submits "". */
  none: string;
  searchPlaceholder?: string;
  defaultValue?: string;
  /** Called with each choice's value ("" for none) as it's made. */
  onValueChange?: (value: string) => void;
  id?: string;
  className?: string;
} & Pick<
  React.ComponentProps<"button">,
  "aria-label" | "aria-invalid" | "aria-describedby" | "disabled"
>;

// cmdk keys items by value, so "none" needs one no option can have.
const noneKey = "\u0000none";

/** Matches a search against an item's name only, ignoring case. */
const byLabel = (_value: string, search: string, keywords?: string[]) =>
  (keywords?.[0] ?? "").toLowerCase().includes(search.trim().toLowerCase())
    ? 1
    : 0;

/**
 * Picks one of many options by name, or none, filtering as the User types,
 * and submits the chosen option's value ("" for none). Options keep the
 * order given. A `defaultValue` it doesn't offer chooses none.
 */
function Combobox({
  name,
  options,
  none,
  searchPlaceholder,
  defaultValue,
  onValueChange,
  className,
  ...trigger
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false);
  // Only ever one of the options, so it never submits what it doesn't show.
  const [value, setValue] = React.useState(() =>
    options.some((option) => option.value === defaultValue)
      ? defaultValue!
      : "",
  );
  const chosen = options.find((option) => option.value === value);

  const choose = (next: string) => {
    setValue(next);
    setOpen(false);
    onValueChange?.(next);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <input type="hidden" name={name} value={value} />
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("justify-between font-normal", className)}
          {...trigger}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span
              className={cn("truncate", !chosen && "text-muted-foreground")}
            >
              {chosen?.label ?? none}
            </span>
            {chosen?.archived && <ArchivedBadge />}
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
          {/* Clear of the search, so a highlighted first option doesn't touch it. */}
          <CommandList className="p-1">
            <CommandEmpty>Nothing matches.</CommandEmpty>
            <CommandItem
              value={noneKey}
              keywords={[none]}
              data-checked={value === ""}
              onSelect={() => choose("")}
            >
              {none}
            </CommandItem>
            {options.map((option) => (
              <CommandItem
                key={option.value}
                value={option.value}
                keywords={[option.label]}
                data-checked={option.value === value}
                onSelect={() => choose(option.value)}
              >
                <span className="truncate">{option.label}</span>
                {option.archived && <ArchivedBadge />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export { Combobox, type ComboboxOption };
