import * as React from "react";
import { ChevronUpDownIcon } from "@heroicons/react/16/solid";
import { cn } from "cn";

import { ArchivedBadge } from "../patterns/archived-badge";
import { Button } from "./button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "./command";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

type ComboboxOption = {
  value: string;
  label: string;
  archived?: boolean;
  keywords?: readonly string[];
};

type ComboboxProps = {
  name?: string;
  options: readonly ComboboxOption[];
  none?: string;
  placeholder?: string;
  /** Separate from `options` so `options` stay serialisable loader data. */
  iconOf?: (value: string) => React.ReactNode;
  searchPlaceholder?: string;
  defaultValue?: string;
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

const byLabel = (_value: string, search: string, keywords?: string[]) => {
  const wanted = search.trim().toLowerCase();
  return (keywords ?? []).some((word) => word.toLowerCase().includes(wanted))
    ? 1
    : 0;
};

/**
 * Chooses one from a list with a search box, submitting its `value` under `name`.
 * Use it when the list is long or grows with the data. For a short, fixed list use
 * a `Select`, or a `RadioGroup` to keep every option in view; for several at once,
 * a `MultiCombobox`; for a Country or Region, `CountrySelect` or `RegionSelect`.
 *
 * `none` names an option that chooses nothing and submits "". Leave it out when
 * one is required. `archived` marks an option that only an old record still has,
 * and `keywords` are other words that find one. It keeps its own choice: give it
 * a new `key` to start again.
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
          {/* Outside the list, which may hold only options. */}
          <CommandEmpty>Nothing matches.</CommandEmpty>
          {/* Clear of the search, so a highlighted first option doesn't touch it. */}
          <CommandList className="p-1">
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
