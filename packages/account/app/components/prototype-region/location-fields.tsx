/**
 * PROTOTYPE, throw me away. Three ways for a form to take a country and an
 * optional region. Each submits `country` (the real field, which the server
 * checks) and `region` (which the server ignores; the form keeps it in
 * sessionStorage for the displays).
 *
 * - A: the country select, then a region pick that follows it, named for
 *   the country ("State", "Nation"), free text where there's no list.
 * - B: one search over countries and their regions ("scot" finds
 *   "Scotland, United Kingdom"), picking either.
 * - C: the country select alone, with "Add a region" beside it for free
 *   text, suggestions from the list where there is one.
 */
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/react/16/solid";
import { PlusIcon, XMarkIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Combobox } from "@poc/ui/components/combobox";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@poc/ui/components/command";
import { CountrySelect } from "@poc/ui/components/country-select";
import { Flag } from "@poc/ui/components/flag";
import { FormField, type FieldControl } from "@poc/ui/components/form-field";
import { Input } from "@poc/ui/components/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import {
  byCountryName,
  countries,
  countryName,
  type Country,
} from "@poc/ui/lib/countries";
import { cn } from "@poc/ui/lib/utils";
import { useState, type ReactNode } from "react";

import { regionNoun, regionsOf } from "./regions";
import type { Variant } from "./store";

type LocationFieldsProps = {
  variant: Variant;
  defaultCountry?: Country;
  defaultRegion?: string;
  /** The form's own Country row, with its checks: label, control, hint. */
  countryRow: (
    label: string,
    control: (control: FieldControl) => ReactNode,
    hint?: string,
  ) => ReactNode;
};

export function LocationFields(props: LocationFieldsProps) {
  // Keyed so switching variant starts each afresh.
  if (props.variant === "B") return <OneSearch key="B" {...props} />;
  if (props.variant === "C") return <AddARegion key="C" {...props} />;
  return <Cascading key="A" {...props} />;
}

/** A: country, then a region field that follows it. */
function Cascading({
  defaultCountry,
  defaultRegion = "",
  countryRow,
}: LocationFieldsProps) {
  const [country, setCountry] = useState(defaultCountry);
  const list = regionsOf(country);
  const noun = regionNoun(country);

  return (
    <>
      {countryRow("Country", (control) => (
        <CountrySelect
          {...control}
          name="country"
          defaultValue={defaultCountry}
          required
          className="w-full"
          onValueChange={setCountry}
        />
      ))}
      <FormField
        name="region"
        id="account-region"
        label={`${noun} (optional)`}
        hint={
          !country
            ? "Choose a country first"
            : list
              ? `One of ${countryName(country)}'s ${list.names.length}`
              : `We don't list ${countryName(country)}'s regions: type one if it matters`
        }
      >
        {(control) =>
          !country ? (
            <Input {...control} disabled placeholder="—" />
          ) : list ? (
            <Combobox
              // A new country starts with no region.
              key={country}
              {...control}
              name="region"
              none={`No ${noun.toLowerCase()}`}
              searchPlaceholder={`Search ${noun.toLowerCase()}s`}
              options={list.names.map((name) => ({ value: name, label: name }))}
              defaultValue={country === defaultCountry ? defaultRegion : ""}
              className="w-full"
            />
          ) : (
            <Input
              key={country}
              {...control}
              name="region"
              autoComplete="off"
              defaultValue={country === defaultCountry ? defaultRegion : ""}
            />
          )
        }
      </FormField>
    </>
  );
}

const byName = [...countries].sort(byCountryName);

/** B: one search over countries and their regions. */
function OneSearch({
  defaultCountry,
  defaultRegion = "",
  countryRow,
}: LocationFieldsProps) {
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState(defaultCountry);
  const [region, setRegion] = useState(defaultRegion);

  const choose = (next: Country, nextRegion: string) => {
    setCountry(next);
    setRegion(nextRegion);
    setOpen(false);
  };

  return countryRow(
    "Location",
    (control) => (
      <Popover open={open} onOpenChange={setOpen}>
        <input type="hidden" name="country" value={country ?? ""} />
        <input type="hidden" name="region" value={region} />
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between font-normal"
            {...control}
          >
            <span className="flex min-w-0 items-center gap-2">
              {country && (
                <Flag country={country} decorative className="h-4 w-auto" />
              )}
              <span
                className={cn("truncate", !country && "text-muted-foreground")}
              >
                {country
                  ? [region, countryName(country)].filter(Boolean).join(", ")
                  : "Choose a country or region"}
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
          <Command>
            <CommandInput placeholder="Search, e.g. Scotland or Texas" />
            <CommandList>
              <CommandEmpty>Nothing matches.</CommandEmpty>
              {byName.flatMap((code) => {
                const name = countryName(code);
                const chosen = (r: string) => code === country && r === region;
                return [
                  <CommandItem
                    key={code}
                    value={code}
                    keywords={[name]}
                    onSelect={() => choose(code, "")}
                  >
                    {open && (
                      <Flag country={code} decorative className="h-4 w-auto" />
                    )}
                    <span className="flex-1">{name}</span>
                    {chosen("") && <CheckIcon aria-hidden className="size-4" />}
                  </CommandItem>,
                  ...(regionsOf(code)?.names ?? []).map((r) => (
                    <CommandItem
                      key={`${code}/${r}`}
                      value={`${code}/${r}`}
                      keywords={[`${r}, ${name}`]}
                      onSelect={() => choose(code, r)}
                      className="pl-8"
                    >
                      <span className="flex-1">
                        {r}
                        <span className="text-muted-foreground">, {name}</span>
                      </span>
                      {chosen(r) && (
                        <CheckIcon aria-hidden className="size-4" />
                      )}
                    </CommandItem>
                  )),
                ];
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    ),
    "A country, or a region in one",
  );
}

/** C: the country, with a region added beside it only when it matters. */
function AddARegion({
  defaultCountry,
  defaultRegion = "",
  countryRow,
}: LocationFieldsProps) {
  const [country, setCountry] = useState(defaultCountry);
  const [adding, setAdding] = useState(defaultRegion !== "");
  const list = regionsOf(country);

  return (
    <div className="flex flex-col gap-1">
      <div
        className={cn(
          "grid items-start gap-3",
          adding ? "grid-cols-[3fr_2fr]" : "grid-cols-1",
        )}
      >
        {countryRow("Country", (control) => (
          <CountrySelect
            {...control}
            name="country"
            defaultValue={defaultCountry}
            required
            className="w-full"
            onValueChange={setCountry}
          />
        ))}
        {adding && (
          <FormField
            name="region"
            id="account-region"
            label="Region"
            hint="Anything you like"
          >
            {(control) => (
              <div className="flex gap-1">
                <Input
                  {...control}
                  name="region"
                  list="prototype-regions"
                  autoComplete="off"
                  defaultValue={defaultRegion}
                  autoFocus={defaultRegion === ""}
                />
                <datalist id="prototype-regions">
                  {list?.names.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove the region"
                  onClick={() => setAdding(false)}
                >
                  <XMarkIcon aria-hidden className="size-4" />
                </Button>
              </div>
            )}
          </FormField>
        )}
      </div>
      {!adding && (
        <>
          <input type="hidden" name="region" value="" />
          <Button
            type="button"
            variant="link"
            size="sm"
            className="-mt-4 self-start px-0"
            onClick={() => setAdding(true)}
          >
            <PlusIcon aria-hidden className="size-4" />
            Add a region
          </Button>
        </>
      )}
    </div>
  );
}
