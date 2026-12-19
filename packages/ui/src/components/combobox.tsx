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
  /** Other words a search finds it by, beside its name, such as a code. */
  keywords?: readonly string[];
};

type ComboboxProps = {
  /**
   * The form field it submits the chosen option's value as. Without one it
   * submits nothing, for a choice only `onValueChange` reads.
   */
  name?: string;
  options: readonly ComboboxOption[];
  /**
   * The label of the first choice, which chooses nothing and submits "".
   * Without one, there's no such choice, and `placeholder` shows until one
   * is made.
   */
  none?: string;
  /** What it shows before a choice is made, when it has no `none`. */
  placeholder?: string;
  /**
   * What it draws before an option's name, in the list and once chosen,
   * such as a flag, by the option's value. Apart from `options`, so they
   * stay data a loader can send.
   */
  iconOf?: (value: string) => React.ReactNode;
  searchPlaceholder?: string;
  defaultValue?: string;
  /** Called with each choice's value ("" for none) as it's made. */
  onValueChange?: (value: string) => void;
  id?: string;
  className?: string;
} & Pick<
  React.ComponentProps<"button">,
  | "aria-label"
  | "aria-invalid"
  | "aria-describedby"
  | "aria-required"
  | "disabled"
>;

// cmdk keys items by value, so "none" needs one no option can have.
const noneKey = "\u0000none";

/** Matches a search against an item's name and keywords, ignoring case. */
const byLabel = (_value: string, search: string, keywords?: string[]) => {
  const wanted = search.trim().toLowerCase();
  return (keywords ?? []).some((word) => word.toLowerCase().includes(wanted))
    ? 1
    : 0;
};

/**
 * Picks one of many options by name, or none, filtering as the User types
 * by each option's name and keywords, and submits the chosen option's value
 * ("" for none) as `name`, where it has one. Options keep the order given. A `defaultValue` it doesn't
 * offer chooses none.
 */
function Combobox({
  name,
  options,
  none,
  placeholder,
  iconOf,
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
      {name !== undefined && <input type="hidden" name={name} value={value} />}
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
            {chosen && iconOf?.(chosen.value)}
            <span
              className={cn("truncate", !chosen && "text-muted-foreground")}
            >
              {chosen?.label ?? none ?? placeholder}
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
            {none !== undefined && (
              <CommandItem
                value={noneKey}
                keywords={[none]}
                data-checked={value === ""}
                onSelect={() => choose("")}
              >
                {none}
              </CommandItem>
            )}
            {options.map((option) => (
              <CommandItem
                key={option.value}
                value={option.value}
                keywords={[option.label, ...(option.keywords ?? [])]}
                data-checked={option.value === value}
                onSelect={() => choose(option.value)}
              >
                {iconOf?.(option.value)}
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
