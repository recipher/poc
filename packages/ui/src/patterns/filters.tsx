import { FunnelIcon, XMarkIcon } from "@heroicons/react/16/solid";
import * as React from "react";

import { Button } from "../components/button";
import { Label } from "../components/label";
import { Popover, PopoverContent, PopoverTrigger } from "../components/popover";
import { SearchInput } from "../components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/select";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "../components/sheet";
import { Switch } from "../components/switch";
import { useIsMobile } from "../hooks/use-mobile";
import { focusIsNowhere } from "../lib/focus";
import type { Noun } from "../lib/noun";

/** By each filter's name: a select's choice, or `true` for a switch that's on. */
export type FilterValues = Readonly<
  Record<string, string | boolean | undefined>
>;

interface SwitchFilter {
  kind: "switch";
  name: string;
  label: string;
  /** What its chip says, where the label doesn't suit one. */
  chip?: string;
}

interface SelectFilter {
  kind: "select";
  name: string;
  label: string;
  /** The choice that filters nothing: "All Accounts". */
  all: string;
  /** Each label is also its chip, so it must make sense alone. */
  options: readonly { value: string; label: string }[];
}

/** One that's neither, such as a range of dates or a choice of several. */
interface OtherFilter {
  kind: "other";
  /** Every value it holds, so that removing its chip clears them. */
  names: readonly string[];
  label: string;
  /** Left out while it isn't in use. */
  chip?: string;
  /** Labels its own inputs, and changes the values itself. */
  control: React.ReactNode;
}

export type Filter = SwitchFilter | SelectFilter | OtherFilter;

export interface ListFilters {
  /** In the panel's order, `showArchived` last. */
  offered: readonly Filter[];
  values: FilterValues;
  /** Takes what changed, `undefined` for what was cleared. */
  onChange: (changed: FilterValues) => void;
}

interface FiltersProps extends ListFilters {
  noun: Pick<Noun, "many">;
  search?: ListSearch;
  /** The App's own search box, in place of `search`. */
  searchBox?: React.ReactNode;
  /** The heads of the table below have the same filters, except on a phone. */
  inHeads?: boolean;
}

export interface ListSearch {
  query: string;
  onSearch: (query: string) => void;
  placeholder?: string;
}

/** The filter that lists the Archived records, and only those. */
const showArchived: Filter = {
  kind: "switch",
  name: "archived",
  label: "Show Archived",
  chip: "Archived",
};

const namesOf = (filter: Filter) =>
  filter.kind === "other" ? filter.names : [filter.name];

function chipOf(filter: Filter, values: FilterValues) {
  if (filter.kind === "other") return filter.chip;
  const value = values[filter.name];
  if (!value) return undefined;
  if (filter.kind === "switch") return filter.chip ?? filter.label;
  return (
    filter.options.find((option) => option.value === value)?.label ??
    `Unknown ${filter.label}`
  );
}

const chipsOf = (offered: readonly Filter[], values: FilterValues) =>
  offered.flatMap((filter) => {
    const label = chipOf(filter, values);
    return label ? [{ filter, label }] : [];
  });

/** What the chips of those in use say, for `NoMatch`'s `filters`. */
const inUse = (offered: readonly Filter[], values: FilterValues) =>
  chipsOf(offered, values).map(({ label }) => label);

/** The change that clears every filter, for `NoMatch`'s `onClear`. */
const cleared = (offered: readonly Filter[]): FilterValues =>
  Object.fromEntries(offered.flatMap(namesOf).map((name) => [name, undefined]));

/**
 * What narrows a list: its search, beside one button that opens every filter and
 * counts those in use, with a chip to remove each. A `ListAndDetail` draws it from
 * its `search` and `filters`, so use it directly only above another kind of list.
 *
 * A change applies at once, as there's nothing to submit. Keep the values in the
 * address, with `useAddressFilters` from `@poc/ui/react-router` or the App's own
 * router, and start again at the first page. Where Archived records can be listed
 * give `showArchived`, even with no other filter.
 *
 * Above a table that's filtered in its column heads, give `inHeads`: the button is
 * then only for a phone, where the heads are plain, and the chips are for both. Each
 * filter is one column's, of kind `other`, with the `control` its head opens, and a
 * head in use counts its choices with a `FilterCount`.
 *
 * `search` puts its words in the address if Enter comes before the page's scripts.
 * Where they must never be there, draw the App's own as `searchBox`.
 *
 * A view, such as Active or Historical, isn't a filter: use a `ViewSwitch`.
 */
function Filters({
  noun,
  search,
  searchBox,
  inHeads = false,
  offered,
  values,
  onChange,
}: FiltersProps) {
  const chips = chipsOf(offered, values);
  const { box, pressed } = useChipFocus();
  return (
    <div ref={box} className="flex flex-col gap-3">
      <div className="flex gap-2">
        {search && (
          <SearchInput
            className="min-w-0 flex-1"
            label={`Search ${noun.many}`}
            placeholder={search.placeholder}
            value={search.query}
            onSearch={search.onSearch}
          />
        )}
        {searchBox}
        <Panel
          title={`Filter ${noun.many}`}
          inUse={chips.length}
          className={inHeads ? "md:hidden" : undefined}
        >
          {offered.map((filter) => (
            <Control
              key={namesOf(filter).join()}
              filter={filter}
              values={values}
              onChange={onChange}
            />
          ))}
        </Panel>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <ul aria-label="Filters in use" className="contents">
            {chips.map(({ filter, label }, at) => (
              <li
                key={namesOf(filter).join()}
                className="flex max-w-full items-center rounded-xl bg-muted pl-2.5 text-xs"
              >
                <span className="min-w-0 py-1 wrap-anywhere">{label}</span>
                <button
                  type="button"
                  data-chip
                  aria-label={`Remove filter: ${label}`}
                  onClick={(event) => {
                    pressed(event.currentTarget, at);
                    onChange(cleared([filter]));
                  }}
                  className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none hover:bg-background focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <XMarkIcon aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <Button
            variant="link"
            size="xs"
            className="px-1 text-muted-foreground hover:text-foreground"
            onClick={(event) => {
              pressed(event.currentTarget, 0);
              onChange(cleared(offered));
            }}
          >
            Clear filters
          </Button>
        </div>
      )}
    </div>
  );
}

/** How many are in use, on the button that opens them, whose name must say it too. */
function FilterCount({ of }: { of: number }) {
  return (
    <span
      aria-hidden
      className="min-w-5 rounded-full bg-primary px-1.5 text-center text-xs leading-5 text-primary-foreground tabular-nums"
    >
      {of}
    </span>
  );
}

function Panel({
  title,
  inUse,
  className,
  children,
}: {
  title: string;
  inUse: number;
  className?: string;
  children: React.ReactNode;
}) {
  const phone = useIsMobile();
  const button = (
    <Button variant="outline" data-filter-button className={className}>
      <FunnelIcon aria-hidden className="size-4" />
      <span aria-hidden={inUse > 0}>Filter</span>
      {/* The whole name, as a browser puts a space before hidden text. */}
      {inUse > 0 && <span className="sr-only">Filter, {inUse} in use</span>}
      {inUse > 0 && <FilterCount of={inUse} />}
    </Button>
  );
  return phone ? (
    <Sheet>
      <SheetTrigger asChild>{button}</SheetTrigger>
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        className="max-h-[85svh] overflow-y-auto rounded-t-xl p-6"
      >
        <SheetTitle>{title}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  ) : (
    <Popover>
      <PopoverTrigger asChild>{button}</PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={title}
        className="max-h-(--radix-popover-content-available-height) w-80 overflow-y-auto"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** A select's value for no filter, as an item can't have an empty one. */
const all = "all";

function Control({
  filter,
  values,
  onChange,
}: { filter: Filter } & Pick<ListFilters, "values" | "onChange">) {
  const id = React.useId();
  if (filter.kind === "switch") {
    return (
      <label className="flex cursor-pointer items-center justify-between gap-3">
        {filter.label}
        <Switch
          checked={Boolean(values[filter.name])}
          onCheckedChange={(on) => onChange({ [filter.name]: on || undefined })}
        />
      </label>
    );
  }
  if (filter.kind === "other") {
    return (
      <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
        <span id={id} className="text-xs font-medium text-muted-foreground">
          {filter.label}
        </span>
        {filter.control}
      </div>
    );
  }
  const value = values[filter.name] || all;
  const known =
    value === all || filter.options.some((option) => option.value === value);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {filter.label}
      </Label>
      <Select
        value={String(value)}
        onValueChange={(chosen) =>
          onChange({ [filter.name]: chosen === all ? undefined : chosen })
        }
      >
        <SelectTrigger id={id} size="sm" className="w-full min-w-0">
          <SelectValue>
            {known ? undefined : chipOf(filter, values)}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={all}>{filter.all}</SelectItem>
          {filter.options.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Finds a place for focus once the button pressed goes with its chip, which may
 * be some time after, if the App loads the list first.
 */
function useChipFocus() {
  const box = React.useRef<HTMLDivElement>(null);
  const last = React.useRef<{ button: HTMLElement; at: number }>(undefined);

  // After every render, as the chip may go with any of them.
  React.useEffect(() => {
    if (!last.current || last.current.button.isConnected) return;
    const { at } = last.current;
    last.current = undefined;
    if (!focusIsNowhere()) return;
    const chips = box.current!.querySelectorAll<HTMLElement>("[data-chip]");
    const next =
      chips[Math.min(at, chips.length - 1)] ??
      box.current!.querySelector<HTMLElement>("[data-filter-button]");
    next?.focus();
    // The button is hidden where a table's heads have the filters.
    if (focusIsNowhere()) {
      box.current!.querySelector<HTMLElement>("input")?.focus();
    }
  });

  return {
    box,
    pressed: (button: HTMLElement, at: number) => {
      last.current = { button, at };
    },
  };
}

export { cleared, FilterCount, Filters, inUse, showArchived };
