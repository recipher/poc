import { ChevronUpDownIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@poc/ui/components/command";
import { Flag } from "@poc/ui/components/flag";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { isCountry, type Country } from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { useRef, useState, type ComponentProps } from "react";

import {
  payrollProviderKindNames,
  type PayrollProvider,
} from "../lib/payroll-providers";

type PayrollProviderPickerProps = {
  /** The form field it submits the chosen Payroll provider's id as. */
  name: string;
  /**
   * The Payroll providers it offers: the open ones, and the record's
   * current one, if that's Archived, which it shows "(archived)". It
   * offers them in this order but for `country`'s, which come first.
   */
  payrollProviders: readonly PayrollProvider[];
  /** The label of the first choice, which chooses none and submits "". */
  none: string;
  /**
   * The record's Country, whose Payroll providers come first: the value of
   * the form's field of this name when the list opens, if the form has
   * one, so it follows the Country as it's chosen, or else `country`.
   */
  countryField?: string;
  country?: Country;
  defaultValue?: string;
  id?: string;
  className?: string;
} & Pick<
  ComponentProps<"button">,
  "aria-label" | "aria-invalid" | "aria-describedby"
>;

// cmdk keys items by value, so "none" needs one no option can have.
const noneKey = "\u0000none";

/** Matches a search against an item's name only, ignoring case. */
const byName = (_value: string, search: string, keywords?: string[]) =>
  (keywords?.[0] ?? "").toLowerCase().includes(search.trim().toLowerCase())
    ? 1
    : 0;

/** A Payroll provider's name, "(archived)" when it's Archived. */
const nameOf = ({ name, archived }: PayrollProvider) =>
  archived ? `${name} (archived)` : name;

/**
 * `payrollProviders`, `country`'s first, each part in the order given.
 */
function countryFirst(
  payrollProviders: readonly PayrollProvider[],
  country: string | undefined,
) {
  return [
    ...payrollProviders.filter(
      (payrollProvider) => payrollProvider.country === country,
    ),
    ...payrollProviders.filter(
      (payrollProvider) => payrollProvider.country !== country,
    ),
  ];
}

/**
 * Picks a Payroll provider by name, or none, filtering as the User types,
 * and submits the chosen one's id ("" for none). Each shows its Country's
 * flag and its kind, and the record's Country's come first, though any may
 * be chosen. A `defaultValue` it doesn't offer chooses none. For the Legal
 * Entity form, and any other record that has a Payroll provider.
 */
export function PayrollProviderPicker({
  name,
  payrollProviders,
  none,
  countryField,
  country,
  defaultValue,
  className,
  ...trigger
}: PayrollProviderPickerProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [ordered, setOrdered] = useState(() =>
    countryFirst(payrollProviders, country),
  );
  // Only ever one of the options, so it never submits what it doesn't show.
  const [value, setValue] = useState(() =>
    payrollProviders.some(
      (payrollProvider) => payrollProvider.id === defaultValue,
    )
      ? defaultValue!
      : "",
  );
  const chosen = payrollProviders.find(
    (payrollProvider) => payrollProvider.id === value,
  );

  /** The record's Country as the form has it now, or `country`. */
  function currentCountry() {
    const field =
      countryField === undefined
        ? undefined
        : button.current?.form?.elements.namedItem(countryField);
    const chosen =
      field && "value" in field ? (field as { value: string }).value : "";
    return isCountry(chosen) ? chosen : country;
  }

  const openChange = (next: boolean) => {
    if (next) setOrdered(countryFirst(payrollProviders, currentCountry()));
    setOpen(next);
  };

  const choose = (next: string) => {
    setValue(next);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={openChange}>
      <input type="hidden" name={name} value={value} />
      <PopoverTrigger asChild>
        <Button
          ref={button}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("justify-between font-normal", className)}
          {...trigger}
        >
          <span className="flex min-w-0 items-center gap-2">
            {chosen && (
              <Flag
                country={chosen.country}
                decorative
                className="h-4 w-auto shrink-0"
              />
            )}
            <span
              className={cn("truncate", !chosen && "text-muted-foreground")}
            >
              {chosen ? nameOf(chosen) : none}
            </span>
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
        <Command filter={byName}>
          <CommandInput placeholder="Search payroll providers" />
          <CommandList>
            <CommandEmpty>Nothing matches.</CommandEmpty>
            <CommandItem
              value={noneKey}
              keywords={[none]}
              data-checked={value === ""}
              onSelect={() => choose("")}
            >
              {none}
            </CommandItem>
            {ordered.map((payrollProvider) => (
              <CommandItem
                key={payrollProvider.id}
                value={payrollProvider.id}
                keywords={[payrollProvider.name]}
                data-checked={payrollProvider.id === value}
                onSelect={() => choose(payrollProvider.id)}
              >
                <Flag
                  country={payrollProvider.country}
                  className="h-4 w-auto shrink-0"
                />
                {/* The name takes the room, so each kind lines up beside the check. */}
                <span className="min-w-0 flex-1 truncate">
                  {nameOf(payrollProvider)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {payrollProviderKindNames[payrollProvider.kind]}
                </span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
