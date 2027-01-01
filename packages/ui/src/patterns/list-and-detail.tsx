import { ArrowLeftIcon } from "@heroicons/react/16/solid";
import { cn } from "cn";
import * as React from "react";

import { Button } from "../components/button";
import { Count } from "../components/count";
import { Flag } from "../components/flag";
import { Pager, PagerStep, type Paging, rangeOf } from "../components/pager";
import { SearchInput } from "../components/search-input";
import { Skeleton } from "../components/skeleton";
import { ViewSwitch } from "../components/view-switch";
import { BesideListProvider } from "../lib/beside-list";
import { type Country, countryName } from "../lib/countries";
import { focusIsNowhere } from "../lib/focus";
import { isNoticed, useLoadingStage } from "../lib/loading-stage";
import type { Noun } from "../lib/noun";
import { Filters, type ListFilters, type ListSearch } from "./filters";
import { WhileLoading } from "./while-loading";

/** A run of rows under one heading. */
export interface ListGroup {
  name: string;
  /** Links the heading, such as to only this group's rows. */
  href?: string;
  /** What the link does, where the name alone doesn't say: "Only Acme Construction". */
  linkLabel?: string;
  /** How many it holds, on every page together. */
  count?: number;
  /** Under its last row on the page, such as a button for the rows ticked. */
  foot?: React.ReactNode;
}

export interface ListRow {
  id: string;
  /** Leave it out for what has no page to open, such as an invitation. */
  href?: string;
  /** Text, or a `Moment` for what's known by when it happened. */
  title: React.ReactNode;
  /** Draws its flag before the title. */
  country?: Country;
  /** The lines under the title, the first the largest. */
  details?: readonly React.ReactNode[];
  /** On the right, one above the other. */
  badges?: React.ReactNode;
  /** Before the title, and no part of the row's link, such as a `Checkbox`. */
  control?: React.ReactNode;
  /** A heading over this row and those beside it that share its name and `href`. */
  group?: string | ListGroup;
  /** For one that's gone but still listed. Its badge must say so in words. */
  struckThrough?: boolean;
  /** Marked as if pointed at, while what it stands for elsewhere on the page is. */
  highlighted?: boolean;
  /** Told `true` as the row is pointed at or focused, and `false` as it's left. */
  onHighlight?: (on: boolean) => void;
}

/** The shape of rows that haven't come, drawn in grey until they do. */
export interface AwaitedRows {
  /** How many a page holds. */
  count: number;
  country?: boolean;
  /** How many lines each has under its title. */
  details?: number;
  badges?: boolean;
}

export interface ListLinkProps {
  href: string;
  children: React.ReactNode;
  className?: string;
  "aria-current"?: "page";
  "aria-label"?: string;
}

/** Must pass on every prop it's given. `keepScroll` is for the router's link. */
type RenderLink = (
  props: ListLinkProps,
  options: { keepScroll: boolean },
) => React.ReactElement;

interface ListAndDetailProps {
  noun: Pick<Noun, "one" | "many">;
  /** The list's accessible name, where it isn't the noun's plural. */
  label?: string;
  /**
   * What's open: on a phone, only the list or only the other. A `form` adds or
   * changes a record, and has no previous and next, which would lose what's typed.
   */
  shows: "list" | "record" | "form";
  /** The `id` of the record open, whether or not it has a row. */
  selected?: string;
  /** The list's own address, with the search, filters and page in use. */
  backHref: string;
  /** Any `ViewSwitch`, above the search: a view isn't a filter. */
  views?: React.ReactNode;
  /**
   * On a phone only, a view that takes the place of the search, filters and rows,
   * for what a wide screen shows beside them while nothing's open. Give it while
   * it's the view chosen: a wide screen shows the list all the same. The way back
   * from a record goes by its `name`.
   */
  phoneView?: { name: string; content: React.ReactNode };
  search?: ListSearch;
  /** Beside the search, in a panel one button opens. */
  filters?: ListFilters;
  /** An `Alert` or a line about the whole list, above its rows or their message. */
  notice?: React.ReactNode;
  /** `AwaitedRows` only when a list opens before its first rows have come. */
  rows: readonly ListRow[] | AwaitedRows;
  /**
   * Whether a search, filter, view or page is on its way, and these rows are the
   * old ones. Not for a record opening or a refresh in the background.
   */
  loading?: boolean;
  /** In place of the rows when there are none: one of `empty-state`'s messages. */
  empty: React.ReactNode;
  /** Leave it out for a list with no pages. */
  paging?: Paging;
  renderLink: RenderLink;
  /** The record or form, or `NothingChosen`. */
  children: React.ReactNode;
}

/**
 * A page of records: the list in a column, and the one chosen beside it. It is the
 * page's `<main>`, under the App header, which lines up with it. On a phone the
 * record takes the list's place, under a bar that goes back to the list and on to
 * the records either side, as far as the page loaded.
 *
 * It draws what it's given: the App loads the page of `rows`, and keeps the search,
 * page and record in the address. `renderLink` draws the App's own link, such as
 * React Router's with `preventScrollReset={keepScroll}`. `Filters` says how to give
 * `filters`. Put a `RecordHeader` at the
 * top of the record, with no `back`.
 *
 * While `loading`, the old rows dim and stay usable, as `WhileLoading` says. Give
 * the search, filters and `paging.asked` what was asked for, so that they change at
 * once. `useAddressFilters` has it in a React Router App.
 *
 * A row's `control` and its group's `foot` are for what the App does to several rows
 * at once, as a User ticks them.
 *
 * Focus is kept for the App: it follows the record to and from the list on a phone,
 * and moves to what stays when a button goes with its message.
 *
 * Where the record holds a list of its own, whose records open beside it in turn, draw
 * an `InnerListAndDetail` as `children`, alone.
 *
 * A User who may see only one record has no list: use a `ProfileSplit`. For
 * records with no page of their own, use a `Table`.
 */
function ListAndDetail({
  noun,
  label = noun.many,
  shows,
  selected,
  backHref,
  views,
  phoneView,
  search,
  filters,
  notice,
  rows: given,
  loading = false,
  empty,
  paging,
  renderLink,
  children,
}: ListAndDetailProps) {
  const awaited = "count" in given ? given : undefined;
  const rows = "count" in given ? [] : given;
  const dimmed = isNoticed(useLoadingStage(loading));
  const { list, detail, ...watched } = useFocusKept(shows, selected);
  const open = shows !== "list";
  const first = paging ? (paging.page - 1) * paging.size + 1 : 1;
  const result = (drawn: HTMLElement) =>
    paging && rows.length > 0
      ? `${rangeOf(paging)} ${noun.many}`
      : allOf(noun, rows, drawn);
  return (
    <main
      {...watched}
      className="group/columns flex flex-1 flex-col md:flex-row"
    >
      <section
        ref={list}
        tabIndex={-1}
        aria-label={label}
        className={cn(
          // A list column, and the page's edge beside it.
          "flex flex-1 flex-col outline-none md:flex md:w-[calc(var(--container-list-column)+--spacing(6))] md:flex-none md:border-r",
          open && "hidden",
          // The inner list and its record take both columns.
          "md:max-lg:group-has-data-[inner=record]/columns:hidden",
        )}
      >
        {(views || search || filters) && (
          <div className="flex flex-col gap-3 border-b px-6 pt-6 pb-4">
            {views}
            <div className={cn("contents", phoneView && "max-md:hidden")}>
              {filters ? (
                <Filters noun={noun} search={search} {...filters} />
              ) : (
                search && (
                  <SearchInput
                    label={`Search ${noun.many}`}
                    placeholder={search.placeholder}
                    value={search.query}
                    onSearch={search.onSearch}
                  />
                )
              )}
            </div>
          </div>
        )}
        {phoneView && (
          <div className="flex-1 md:hidden">{phoneView.content}</div>
        )}
        <div className={cn("contents", phoneView && "max-md:hidden")}>
          {notice}
          <WhileLoading
            loading={loading || awaited !== undefined}
            label={noun.many}
            result={result}
            placeholder={awaited && <GreyRows {...awaited} />}
            className="flex-1"
          >
            {rows.length > 0 ? (
              <Rows rows={rows} selected={selected} renderLink={renderLink} />
            ) : (
              empty
            )}
          </WhileLoading>
          {paging && rows.length > 0 && (
            <Pager
              {...paging}
              dimmed={dimmed}
              renderLink={(props) => renderLink(props, { keepScroll: true })}
              className="sticky bottom-0 border-t bg-background px-6 py-2"
            />
          )}
        </div>
      </section>
      <section
        ref={detail}
        tabIndex={-1}
        aria-label={`Selected ${noun.one}`}
        className={cn(
          "min-w-0 flex-1 outline-none has-data-inner:flex has-data-inner:flex-col md:block",
          !open && "hidden",
        )}
      >
        {open && (
          <RecordBar
            noun={noun}
            backTo={phoneView?.name ?? noun.many}
            backHref={backHref}
            rows={shows === "record" && !phoneView ? rows : []}
            selected={selected}
            first={first}
            total={paging?.total ?? rows.length}
            renderLink={renderLink}
            // An inner record has its own on a phone. Wider, this list is hidden, so
            // its way back stays, without the steps that would close that record.
            className={cn(
              "max-md:group-has-data-[inner=record]/columns:hidden",
              "md:max-lg:group-has-data-[inner=record]/columns:flex",
              "md:max-lg:group-has-data-[inner=record]/columns:*:data-[slot=record-steps]:hidden",
            )}
          />
        )}
        {/* What's focused scrolls clear of the bar. */}
        <div className="p-6 has-data-inner:flex has-data-inner:flex-1 has-data-inner:flex-col has-data-inner:p-0 max-md:**:scroll-mt-16">
          <BesideListProvider value>{children}</BesideListProvider>
        </div>
      </section>
    </main>
  );
}

interface InnerView {
  label: string;
  href: string;
}

interface InnerListAndDetailProps extends Pick<
  ListAndDetailProps,
  "noun" | "label" | "selected" | "backHref" | "empty" | "renderLink"
> {
  /** What of this list is open, as for `ListAndDetail`. */
  shows: ListAndDetailProps["shows"];
  /** The outer record's name and actions, above the view switch. */
  header: React.ReactNode;
  /** Under the view switch, for both views: what narrows them, such as a `YearSelect`. */
  controls?: React.ReactNode;
  /**
   * Below `lg`, which of the two has the list's column. The overview's `label` names
   * it at every width.
   */
  views: {
    current: "list" | "overview";
    list: InnerView;
    overview: InnerView;
  };
  /** All of the rows at once, such as a calendar. Give it whatever the view. */
  overview: React.ReactNode;
  /** All there are, as it has no pages. */
  rows: readonly ListRow[];
  /**
   * Whether other rows are on their way, such as another year's: these, and the
   * overview of them, dim. Not for a record opening or a refresh in the background.
   */
  loading?: boolean;
  /** The record or form. Drawn in the overview's place, unless it `shows` the list. */
  children?: React.ReactNode;
}

/**
 * A third column: the one child of a `ListAndDetail` whose record holds a list of its
 * own, such as a Country's Holidays. It draws that list, and beside it the record
 * chosen from it or, until one is, an overview of them all. The outer list needs
 * telling nothing: it still `shows` its own record, and makes room by itself.
 *
 * - From `lg`, all three columns show, and both views, whichever the address names.
 * - From `md` to `lg`, two: the lists, or with a record open, this list and the record,
 *   under a bar that goes back to the outer list.
 * - On a phone, one, under its own bar.
 *
 * Below `lg` a `ViewSwitch` swaps this list for the overview, so keep the view in the
 * address, in `backHref` and every row's `href` too. To tie a row to its place on the
 * overview, use its `highlighted` and `onHighlight`. Focus is kept as in the outer one.
 */
function InnerListAndDetail({
  noun,
  label = noun.many,
  shows,
  selected,
  backHref,
  header,
  controls,
  views,
  overview: given,
  rows,
  loading = false,
  empty,
  renderLink,
  children,
}: InnerListAndDetailProps) {
  const dimmed = isNoticed(useLoadingStage(loading));
  const { list, detail, ...watched } = useFocusKept(shows, selected);
  const open = shows !== "list";
  const overviewChosen = views.current === "overview";
  const overview = (
    <div
      data-dimmed={dimmed || undefined}
      className="transition-opacity duration-150 data-dimmed:opacity-45"
    >
      {given}
    </div>
  );
  return (
    <div
      {...watched}
      data-inner={open ? "record" : "list"}
      className={cn(
        "flex flex-1 flex-col",
        // What's focused scrolls clear of the outer list's bar.
        open ? "max-lg:**:scroll-mt-16 md:flex-row" : "lg:flex-row",
      )}
    >
      <section
        ref={list}
        tabIndex={-1}
        aria-label={label}
        className={cn(
          "flex-col outline-none",
          open
            ? "hidden md:flex md:w-[calc(var(--container-list-column)+--spacing(6))] md:flex-none md:border-r"
            : "flex lg:w-[calc(var(--container-list-column)+--spacing(6))] lg:flex-none lg:border-r",
        )}
      >
        <div className="flex flex-col gap-3 border-b px-6 pt-6 pb-4">
          {header}
          <div className="lg:hidden">
            <ViewSwitch
              label="View"
              fill
              current={views.current}
              views={[
                { value: "list", ...views.list },
                { value: "overview", ...views.overview },
              ]}
              renderLink={(props) => renderLink(props, { keepScroll: true })}
            />
          </div>
          {controls}
        </div>
        <WhileLoading
          loading={loading}
          label={noun.many}
          result={(drawn) => allOf(noun, rows, drawn)}
          className={cn(overviewChosen && "max-lg:hidden")}
        >
          {rows.length > 0 ? (
            <Rows rows={rows} selected={selected} renderLink={renderLink} />
          ) : (
            empty
          )}
        </WhileLoading>
        {open && overviewChosen && (
          <div className="p-6 lg:hidden">{overview}</div>
        )}
      </section>
      <section
        ref={detail}
        tabIndex={-1}
        aria-label={open ? `Selected ${noun.one}` : views.overview.label}
        className={cn(
          "min-w-0 flex-1 outline-none",
          !open && !overviewChosen && "max-lg:hidden",
        )}
      >
        {open && (
          <RecordBar
            noun={noun}
            backTo={noun.many}
            backHref={backHref}
            rows={shows === "record" ? rows : []}
            selected={selected}
            first={1}
            total={rows.length}
            renderLink={renderLink}
          />
        )}
        <div className="p-6">{open ? children : overview}</div>
      </section>
    </div>
  );
}

/** What a list with no pages holds, in words, once it's `drawn`. */
const allOf = (
  noun: ListAndDetailProps["noun"],
  rows: readonly ListRow[],
  drawn: HTMLElement,
) =>
  rows.length === 0
    ? messageIn(drawn)
    : `${rows.length} ${rows.length === 1 ? noun.one : noun.many}`;

/** The title of the message in place of rows. An alert says itself. */
const messageIn = (list: HTMLElement) =>
  list.querySelector(":not([role=alert]) > [data-slot=message-title]")
    ?.textContent ?? "";

function GreyRows({ count, country, details = 0, badges }: AwaitedRows) {
  return (
    <div aria-hidden className="divide-y border-b">
      {Array.from({ length: count }, (_, row) => (
        <div
          key={row}
          data-slot="grey-row"
          className="flex items-center gap-3 py-3 pr-6 pl-6"
        >
          <span className="flex flex-1 flex-col gap-2 py-1">
            <span className="flex items-center gap-2">
              {country && <Skeleton className="h-4 w-6 rounded-sm" />}
              <GreyLine className="h-4" widths={[55, 40, 65, 48]} at={row} />
            </span>
            {Array.from({ length: details }, (_, line) => (
              <GreyLine
                key={line}
                className="h-3"
                widths={[75, 60, 82]}
                at={row + line}
              />
            ))}
          </span>
          {badges && <Skeleton className="h-5 w-16 rounded-full" />}
        </div>
      ))}
    </div>
  );
}

/** Of uneven widths, in percent, as text is. */
function GreyLine({
  widths,
  at,
  className,
}: {
  widths: readonly number[];
  at: number;
  className: string;
}) {
  return (
    <Skeleton
      className={className}
      style={{ width: `${widths[at % widths.length]}%` }}
    />
  );
}

function Rows({
  rows,
  selected,
  renderLink,
}: Pick<ListAndDetailProps, "selected" | "renderLink"> & {
  rows: readonly ListRow[];
}) {
  return groupsOf(rows).map(({ group, rows }) => (
    <React.Fragment key={rows[0]!.id}>
      {group && <GroupHeading {...group} renderLink={renderLink} />}
      <ul aria-label={group?.name} className="divide-y border-b">
        {rows.map((row) => (
          <li
            key={row.id}
            data-row={row.id}
            {...highlighting(row)}
            className="data-highlighted:not-has-[a:hover]:bg-muted/60"
          >
            <Row
              row={row}
              current={row.id === selected}
              renderLink={renderLink}
            />
          </li>
        ))}
      </ul>
      {group?.foot && <div className="border-b px-6 py-3">{group.foot}</div>}
    </React.Fragment>
  ));
}

function GroupHeading({
  name,
  href,
  linkLabel,
  count = 0,
  renderLink,
}: ListGroup & { renderLink: RenderLink }) {
  return (
    <h2 className="border-b bg-muted/50 px-6 py-1 text-xs font-medium text-muted-foreground">
      {href === undefined
        ? name
        : renderLink(
            {
              href,
              children: name,
              ...(linkLabel ? { "aria-label": linkLabel } : {}),
              className:
                "rounded-sm underline-offset-4 outline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring",
            },
            { keepScroll: false },
          )}
      <Count of={count} />
    </h2>
  );
}

const highlighting = ({ highlighted, onHighlight }: ListRow) => ({
  "data-highlighted": highlighted || undefined,
  ...(onHighlight && {
    onPointerEnter: () => onHighlight(true),
    onPointerLeave: () => onHighlight(false),
    onFocus: () => onHighlight(true),
    onBlur: () => onHighlight(false),
  }),
});

/** Consecutive rows that share a group: a list is sorted by it, or has none. */
function groupsOf(rows: readonly ListRow[]) {
  const groups: { group?: ListGroup; rows: ListRow[] }[] = [];
  for (const row of rows) {
    const group =
      typeof row.group === "string" ? { name: row.group } : row.group;
    const last = groups.at(-1);
    if (
      last &&
      last.group?.name === group?.name &&
      last.group?.href === group?.href
    ) {
      last.rows.push(row);
    } else groups.push({ group, rows: [row] });
  }
  return groups;
}

function Row({
  row,
  current,
  renderLink,
}: {
  row: ListRow;
  current: boolean;
  renderLink: RenderLink;
}) {
  const { href, title, country, details = [], badges, control } = row;
  const mark = current ? "border-l-primary bg-muted" : "border-l-transparent";
  const className = cn(
    "flex items-center gap-3 py-3 pr-6",
    control ? "min-w-0 flex-1" : ["border-l-2 pl-5.5", mark],
  );
  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          {country && (
            <Flag
              country={country}
              decorative={title === countryName(country)}
              className="h-4 w-auto shrink-0"
            />
          )}
          <span className="min-w-0 font-medium wrap-anywhere">
            {row.struckThrough ? (
              <s className="text-muted-foreground">{title}</s>
            ) : (
              title
            )}
          </span>
        </span>
        {details.map((detail, at) => (
          <span
            key={at}
            className={cn(
              "wrap-anywhere text-muted-foreground",
              at === 0 ? "text-sm" : "text-xs",
            )}
          >
            {detail}
          </span>
        ))}
      </span>
      {badges && (
        <span className="flex shrink-0 flex-col items-end gap-1">{badges}</span>
      )}
    </>
  );
  const main =
    href === undefined ? (
      <div className={className}>{content}</div>
    ) : (
      renderLink(
        {
          href,
          children: content,
          ...(current ? { "aria-current": "page" as const } : {}),
          className: cn(
            className,
            // What's focused scrolls clear of the paging.
            "scroll-mb-16 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            !current && !control && "hover:bg-muted/60",
          ),
        },
        { keepScroll: false },
      )
    );
  if (!control) return main;
  return (
    <div
      className={cn(
        // Space that's not the link's, so that a press beside the control misses it.
        "flex items-center gap-3 border-l-2 pl-5.5",
        mark,
        !current && "has-[a:hover]:bg-muted/60",
      )}
    >
      {control}
      {main}
    </div>
  );
}

/** "requests" as a button's whole text. */
const capitalised = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** On a phone, over the record that's in the list's place. */
function RecordBar({
  noun,
  backTo,
  backHref,
  rows,
  selected,
  first,
  total,
  renderLink,
  className,
}: {
  noun: Pick<Noun, "one" | "many">;
  backTo: string;
  backHref: string;
  rows: readonly ListRow[];
  selected: string | undefined;
  first: number;
  total: number;
  renderLink: RenderLink;
  className?: string;
}) {
  const at = rows.findIndex(({ id }) => id === selected);
  const link = (props: ListLinkProps) =>
    renderLink(props, { keepScroll: false });
  return (
    <div
      className={cn(
        "sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-background px-4 py-2 md:hidden",
        className,
      )}
    >
      <Button
        variant="ghost"
        size="sm"
        asChild
        aria-label={`Back to ${backTo}`}
      >
        {link({
          href: backHref,
          children: (
            <>
              <ArrowLeftIcon aria-hidden className="size-4" />
              {capitalised(backTo)}
            </>
          ),
        })}
      </Button>
      {at >= 0 && (
        <span
          data-slot="record-steps"
          className="flex items-center gap-1 text-sm text-muted-foreground tabular-nums"
        >
          {/* Focus stays on a step as it's pressed, so this says where it led. */}
          <span aria-live="polite">
            <span className="sr-only">{rows[at]!.title}, </span>
            <span>
              {first + at} of {total}
            </span>
          </span>
          <PagerStep
            renderLink={link}
            direction="previous"
            label={`Previous ${noun.one}`}
            href={
              rows
                .slice(0, at)
                .reverse()
                .find(({ href }) => href)?.href
            }
          />
          <PagerStep
            renderLink={link}
            direction="next"
            label={`Next ${noun.one}`}
            href={rows.slice(at + 1).find(({ href }) => href)?.href}
          />
        </span>
      )}
    </div>
  );
}

const isHidden = (pane: HTMLElement) =>
  getComputedStyle(pane).display === "none";

/**
 * Finds a place for focus when what held it goes: hidden with the list on a phone,
 * disabled at the last record, or gone with its message. Only then, so a row
 * pressed beside its record keeps it.
 */
function useFocusKept(
  shows: ListAndDetailProps["shows"],
  selected: string | undefined,
) {
  const list = React.useRef<HTMLElement>(null);
  const detail = React.useRef<HTMLElement>(null);
  const held = React.useRef<{ by: HTMLElement; pane: HTMLElement }>(undefined);
  const before = React.useRef({ shows, selected });

  // After every render, as what held focus may go with any of them.
  React.useEffect(() => {
    const was = before.current;
    before.current = { shows, selected };
    const moved = was.shows !== shows || was.selected !== selected;
    const nowhere = focusIsNowhere();
    const holder = held.current;
    const gone =
      holder !== undefined &&
      (nowhere || document.activeElement === holder.by) &&
      (!holder.by.isConnected ||
        holder.by.matches(":disabled") ||
        isHidden(holder.pane));
    // Focus that's in the Shell, around the App, stays there.
    if (!(gone || (nowhere && moved)) || !document.hasFocus()) return;

    const toList =
      shows === "list" ||
      (!moved && holder?.pane === list.current && !isHidden(list.current!));
    if (!toList) return detail.current?.focus({ preventScroll: true });
    const left = [
      ...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []),
    ].find(({ dataset }) => moved && dataset.row === was.selected);
    const row = left?.querySelector("a");
    row?.focus();
    // A row that's hidden, under the overview or a phone's own view, doesn't take it.
    if (!row || document.activeElement !== row)
      list.current?.focus({ preventScroll: true });
  });

  const hold = (by: HTMLElement | null) => {
    const pane = [list.current, detail.current].find((each) =>
      each?.contains(by),
    );
    // A dialog opened from here is a child to React, but not on the page.
    if (by && pane) held.current = { by, pane };
  };
  return {
    list,
    detail,
    onFocus: ({ target }: React.FocusEvent<HTMLElement>) =>
      hold(target as HTMLElement),
    // Safari doesn't focus a button or link that's clicked.
    onClickCapture: ({ target }: React.MouseEvent<HTMLElement>) =>
      hold((target as Element).closest<HTMLElement>("a, button")),
  };
}

export { InnerListAndDetail, ListAndDetail };
