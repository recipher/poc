import { UsersIcon } from "@heroicons/react/20/solid";
import { Badge } from "@poc/ui/components/badge";
import { Moment } from "@poc/ui/components/moment";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import {
  cleared,
  Filters,
  type FilterValues,
  inUse,
} from "@poc/ui/patterns/filters";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import {
  toastSubmission,
  useAddressFilters,
  useListLoading,
} from "@poc/ui/react-router";
import { useRef, useState } from "react";
import { Link, useLocation } from "react-router";

import { TimePage } from "../components/time-header";
import {
  AdjustmentDialog,
  type AdjustedCell,
} from "../components/adjustment-dialog";
import { adjustmentAction } from "../data/adjustment-actions.server";
import {
  ArrivalAdjustmentDialog,
  type AdjustedArrival,
} from "../components/arrival-adjustment-dialog";
import {
  type AdjustedOccasion,
  OccasionAdjustmentDialog,
} from "../components/occasion-adjustment-dialog";
import {
  type AdjustedRolling,
  RollingAdjustmentDialog,
} from "../components/rolling-adjustment-dialog";
import { CarryOversView } from "../components/carry-overs-view";
import { PlainCell, PlainHead, PlainRow } from "../components/plain-table";
import { YearlyAdditionsMade } from "../components/yearly-additions-made";
import { WorkerPlace } from "../components/worker-place";
import {
  carryOversViewData,
  entitlementsPageData,
} from "../data/entitlements-page.server";
import { entitlementsDataContext } from "../data/entitlements.server";
import { policiesDataContext } from "../data/policies.server";
import { formValues } from "../data/policy-actions.server";
import { yearlyAdditionAction } from "../data/yearly-addition-actions.server";
import { timeDataContext } from "../data/workers.server";
import type { Entitlement } from "../lib/balances";
import { noneYetText, potAmountText } from "../lib/balance-text";
import { signedText, sumText } from "../lib/entitlement-text";
import {
  carryOverStatusOf,
  type EmployedDates,
} from "../lib/carry-overs-explained";
import { carryOverFiltersOf } from "../lib/carry-overs-view";
import { carryOverNoun, workerNoun } from "../lib/nouns";
import { occasionLeftText } from "../lib/occasion-figures";
import { whatForText } from "../lib/occasions";
import { rollingLeaveWith } from "../lib/rolling-entitlement";
import { rollingLeftText } from "../lib/rolling-periods";
import { rollingSpanText } from "../lib/rolling-setting";
import {
  listedAtFirst,
  type EntitlementsSearch,
  entitlementsSearchFor,
  entitlementsSearchOf,
} from "../lib/search";
import {
  requireAdministratorToWrite,
  requirePolicies,
} from "../lib/sections.server";
import { isTimeOffSaved } from "../lib/time-off-toasts";
import { workerToasts } from "../lib/worker-toasts";
import { todayContext } from "../lib/today.server";
import { byUnit, countsEveryDay } from "../lib/unit-facts";
import { countedText } from "../lib/units";
import { amountText, type LeaveYearUnit } from "../lib/policies";

import type { Route } from "./+types/entitlements";

export async function loader({ request, context }: Route.LoaderArgs) {
  await requirePolicies(context);
  const search = entitlementsSearchOf(new URL(request.url).search);
  const entitlements = context.get(entitlementsDataContext);
  const policies = context.get(policiesDataContext);
  const today = context.get(todayContext);
  const [page, carryOvers] = await Promise.all([
    entitlementsPageData(entitlements, policies, search, today, (id, years) =>
      context.get(timeDataContext).workingCalendarInput(id, years),
    ),
    carryOversViewData(entitlements, policies, search.query, today),
  ]);
  const chosen = search.worker
    ? await context.get(timeDataContext).findWorker(search.worker)
    : undefined;
  return {
    ...search,
    ...page,
    carryOvers,
    today,
    chosen: chosen && { id: chosen.id, name: chosen.name },
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const values = await formValues(request);
  return (
    (await yearlyAdditionAction(context, values)) ??
    adjustmentAction(context, values)
  );
}

export function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, workerToasts, isTimeOffSaved);
}

export function meta() {
  return [{ title: "Entitlements" }];
}

const signedDays = (days: number, unit: LeaveYearUnit) =>
  byUnit(unit, {
    days: () =>
      `${signedText(days, unit)} ${Math.abs(days) === 1 ? "day" : "days"}`,
    hours: () => signedText(days, unit),
    calendarDays: () =>
      `${signedText(days, unit)} calendar ${Math.abs(days) === 1 ? "day" : "days"}`,
  });

type MadeAdjustment =
  Route.ComponentProps["loaderData"]["made"]["adjustments"][number];

/** What an Adjustment listed as made added or took away, in its unit. */
const madeAmountText = (made: MadeAdjustment) => {
  if ("leaveYearStart" in made)
    return signedDays(made.days, made.unit ?? "days");
  if (made.amount === null) return "–";
  return `${made.amount < 0 ? "−" : "+"}${countedText(made.amount, made.unit)}`;
};

/** What an Adjustment listed as made was to. */
const madeToText = (made: MadeAdjustment) => {
  if ("leaveYearStart" in made) {
    return `Leave year from ${formatDate(made.leaveYearStart)}${made.counts ? "" : ", made when it counted per Leave year"}`;
  }
  if ("date" in made) {
    return `on ${formatDate(made.date)}${made.counts ? "" : ", made when it counted per Rolling period"}`;
  }
  return "arrival" in made
    ? `${made.arrival}${windowChangeText(made.extension)}`
    : whatForText(made.occasion);
};

/** What an Adjustment to an Arrival did to its Window, if anything. */
const windowChangeText = (extension: number | null) =>
  extension === null
    ? ""
    : `, Window ${extension < 0 ? "shortened" : "extended"} by ${countedText(extension, "weeks")}`;

/**
 * The status line of a cell on `today`, of a Worker with the dates of
 * `employment`: of the Carry-over into its Leave year, the one thing most
 * worth knowing.
 */
function statusOf(
  { carryOvers = [], uses }: Entitlement,
  employment: EmployedDates,
  today: string,
) {
  const index = carryOvers.length - 1;
  return index < 0
    ? undefined
    : carryOverStatusOf(carryOvers[index]!, employment, uses?.[index], today);
}

type ListedArrival = AdjustedArrival["arrival"];

/**
 * A Worker's Arrivals beside their yearly Types: a button for each Type
 * and Arrival with a fixed setting, opening its Adjustment dialog, those
 * whose Window has ended too.
 */
function ArrivalsCell({
  row,
  adjust,
}: {
  row: { name: string; arrivals: ListedArrival[] };
  adjust: (arrival: ListedArrival) => void;
}) {
  if (row.arrivals.length === 0) {
    return <span className="block px-2 py-1.5 text-muted-foreground">–</span>;
  }
  const button = (arrival: ListedArrival) => (
    <button
      key={`${arrival.arrivalId}-${arrival.typeId}`}
      type="button"
      aria-label={`Adjust ${row.name}’s ${arrival.typeName}, ${arrival.arrival}: ${arrival.figure}`}
      className="block w-full rounded px-2 py-1.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      onClick={() => adjust(arrival)}
    >
      <span className="block font-medium whitespace-nowrap">
        {arrival.typeName}
      </span>
      <span className="block text-xs whitespace-nowrap text-muted-foreground">
        {arrival.when}
      </span>
      <span className="block text-xs whitespace-nowrap tabular-nums">
        {arrival.figure}
      </span>
    </button>
  );
  return <div className="flex flex-col">{row.arrivals.map(button)}</div>;
}

type ListedOccasion = AdjustedOccasion["occasion"];

/**
 * A Worker's Occasions beside their other Types: a button for each, by its
 * Type and date, opening its Adjustment dialog, those whose Type counts
 * another way by now too.
 */
function OccasionsCell({
  row,
  adjust,
}: {
  row: { name: string; occasions: ListedOccasion[] };
  adjust: (occasion: ListedOccasion) => void;
}) {
  if (row.occasions.length === 0) {
    return <span className="block px-2 py-1.5 text-muted-foreground">–</span>;
  }
  const button = (occasion: ListedOccasion) => {
    const what = whatForText(occasion);
    const left = occasionLeftText(occasion);
    return (
      <button
        key={occasion.occasionId}
        type="button"
        aria-label={`Adjust ${row.name}’s ${occasion.typeName}, ${what}: ${left}`}
        className="block w-full rounded px-2 py-1.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onClick={() => adjust(occasion)}
      >
        <span className="block font-medium whitespace-nowrap">
          {occasion.typeName}
        </span>
        <span className="block max-w-56 text-xs break-words text-muted-foreground">
          {what}
        </span>
        <span className="block text-xs whitespace-nowrap tabular-nums">
          {left}
        </span>
      </button>
    );
  };
  return <div className="flex flex-col">{row.occasions.map(button)}</div>;
}

type ListedRolling = AdjustedRolling["rolling"];

/**
 * A Worker's Types counted per Rolling period: a button for each, with
 * what's left `today`, opening its Adjustment dialog.
 */
function RollingCell({
  row,
  today,
  adjust,
}: {
  row: { name: string; rolling: ListedRolling[] };
  today: string;
  adjust: (rolling: ListedRolling) => void;
}) {
  if (row.rolling.length === 0) {
    return <span className="block px-2 py-1.5 text-muted-foreground">–</span>;
  }
  const button = (rolling: ListedRolling) => {
    const { unit, balanceOn } = rollingLeaveWith(rolling, today);
    const left = rollingLeftText(balanceOn(today).left, unit);
    return (
      <button
        key={rolling.typeId}
        type="button"
        aria-label={`Adjust ${row.name}’s ${rolling.typeName}: ${left}`}
        className="block w-full rounded px-2 py-1.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onClick={() => adjust(rolling)}
      >
        <span className="block font-medium whitespace-nowrap">
          {rolling.typeName}
        </span>
        <span className="block text-xs whitespace-nowrap text-muted-foreground">
          {rollingSpanText(rolling.rolling.setting)}
        </span>
        <span className="block text-xs whitespace-nowrap tabular-nums">
          {left}
        </span>
      </button>
    );
  };
  return <div className="flex flex-col">{row.rolling.map(button)}</div>;
}

/** What an address asks the list for, to tell one list from another. */
const listed = (search: string) => {
  const { query, page, view, filter, coming } = entitlementsSearchOf(search);
  return [query.trim(), page, view, filter, coming];
};

const cellClass = "border-b px-3 py-2";
const heading = cn(cellClass, "text-sm whitespace-nowrap");

const placeholder = "Name, Account or Country";

/**
 * The Entitlements Section: the search, the table of Workers by the Types
 * that count, which scrolls sideways with the Worker column pinned, each
 * cell the Entitlement and its sum where it differs from the Allowance, or
 * "None yet" and what's to come in a part year that gives nothing,
 * opening the Adjustment dialog; and the Adjustments made beneath.
 */
export default function Entitlements({ loaderData }: Route.ComponentProps) {
  const {
    query,
    page,
    pages,
    size,
    total,
    worker,
    adjustments,
    view,
    filter,
    coming,
    types,
    rows,
    anyArrivals,
    anyOccasions,
    anyRolling,
    made,
    yearly,
    additions = listedAtFirst,
    carryOvers,
    today,
    chosen,
  } = loaderData;
  const { pathname } = useLocation();
  const address = useAddressFilters();
  const [cell, setCell] = useState<AdjustedCell>();
  const [arrivalCell, setArrivalCell] = useState<AdjustedArrival>();
  const [occasionCell, setOccasionCell] = useState<AdjustedOccasion>();
  const [rollingCell, setRollingCell] = useState<AdjustedRolling>();
  const search: EntitlementsSearch = {
    query,
    page,
    worker,
    adjustments: listedAtFirst,
    view,
    ...(filter ? { filter } : {}),
    ...(coming ? { coming } : {}),
  };
  const href = (changes: Partial<EntitlementsSearch>) =>
    pathname + entitlementsSearchFor({ ...search, ...changes });
  const viewHref = (to: EntitlementsSearch["view"]) =>
    href({ view: to, filter: undefined, page: 1, coming: undefined });
  // Ahead of the rows while they load.
  const asked = entitlementsSearchOf(address.search);
  const loading = useListLoading(address.search, listed);
  const narrow = (changed: FilterValues) =>
    address.change({
      ...changed,
      coming: undefined,
      adjustments: undefined,
      additions: undefined,
    });
  const onSearch = (typed: string) => narrow({ q: typed.trim() });
  const list = useRef<HTMLDivElement>(null);
  // The button that clears goes with its message.
  const clear = (changed: FilterValues) => {
    narrow(changed);
    list.current?.focus({ preventScroll: true });
  };
  const offered = carryOverFiltersOf(carryOvers.rows);
  const wantLook = carryOvers.rows.filter(({ wantsLook }) => wantsLook).length;

  return (
    <TimePage className="flex min-w-0 flex-1 flex-col gap-4 p-6">
      <h2 className="sr-only">Entitlements</h2>
      <ViewSwitch
        label="View"
        current={view}
        views={[
          {
            value: "entitlements",
            label: "Entitlements",
            href: viewHref("entitlements"),
          },
          {
            value: "carry-overs",
            label: (
              <>
                Carry-overs
                {wantLook > 0 && (
                  <>
                    {" "}
                    <Badge tone="warning">
                      {wantLook} {wantLook === 1 ? "wants" : "want"} a look
                    </Badge>
                  </>
                )}
              </>
            ),
            href: viewHref("carry-overs"),
          },
        ]}
        renderLink={({ href: to, ...link }) => (
          <Link to={to} preventScrollReset {...link} />
        )}
      />
      <div className="max-w-md">
        {view === "carry-overs" ? (
          <Filters
            noun={workerNoun}
            search={{ query, onSearch, placeholder }}
            offered={offered}
            values={{ filter: asked.filter }}
            onChange={address.change}
          />
        ) : (
          <SearchInput
            label="Search Workers"
            placeholder={placeholder}
            value={query}
            onSearch={onSearch}
          />
        )}
      </div>
      <WhileLoading
        loading={loading}
        label={view === "carry-overs" ? "Carry-overs" : "Workers"}
        className="flex min-w-0 flex-col gap-4"
      >
        <div
          ref={list}
          tabIndex={-1}
          className="flex min-w-0 flex-col gap-4 outline-none"
        >
          {view === "carry-overs" ? (
            <CarryOversView
              rows={carryOvers.rows}
              coming={carryOvers.coming}
              {...(filter ? { filter } : {})}
              nothing={
                carryOvers.rows.length > 0 || query.trim() ? (
                  <NoMatch
                    noun={workerNoun}
                    query={query}
                    filters={inUse(offered, { filter })}
                    onClear={() => clear({ q: undefined, ...cleared(offered) })}
                  />
                ) : (
                  <NothingYet
                    icon={UsersIcon}
                    noun={carryOverNoun}
                    line="Carry-overs appear here once a Leave year ends."
                  />
                )
              }
              page={search.page}
              pageHref={(to) => href({ page: to })}
              comingPage={coming ?? 1}
              comingHref={(to) => href({ coming: to })}
              adjust={setCell}
            />
          ) : (
            <>
              <div className="flex w-fit max-w-full min-w-0 flex-col gap-4">
                {rows.length === 0 ? (
                  query.trim() ? (
                    <NoMatch
                      noun={workerNoun}
                      query={query}
                      onClear={() => clear({ q: undefined })}
                    />
                  ) : (
                    <NothingYet icon={UsersIcon} noun={workerNoun} />
                  )
                ) : (
                  // `isolate` keeps the pinned column under the Shell’s sticky header.
                  <div className="isolate">
                    <Table
                      aria-label="Entitlements"
                      className="border-separate border-spacing-0"
                    >
                      <TableHeader>
                        <PlainRow>
                          <PlainHead
                            scope="col"
                            className={cn(
                              heading,
                              "sticky left-0 z-10 min-w-40 bg-background sm:min-w-64",
                            )}
                          >
                            Worker
                          </PlainHead>
                          <PlainHead scope="col" className={heading}>
                            Leave year
                          </PlainHead>
                          {types.map((type) => (
                            <PlainHead
                              key={type.id}
                              scope="col"
                              className={heading}
                            >
                              {type.name}
                            </PlainHead>
                          ))}
                          {anyArrivals && (
                            <PlainHead scope="col" className={heading}>
                              Arrivals
                            </PlainHead>
                          )}
                          {anyOccasions && (
                            <PlainHead scope="col" className={heading}>
                              What it’s for
                            </PlainHead>
                          )}
                          {anyRolling && (
                            <PlainHead scope="col" className={heading}>
                              Rolling periods
                            </PlainHead>
                          )}
                        </PlainRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map((row) => (
                          <PlainRow
                            key={row.id}
                            className={cn(
                              row.id === worker &&
                                "bg-muted/50 hover:bg-muted/50",
                            )}
                          >
                            <PlainHead
                              scope="row"
                              className={cn(
                                cellClass,
                                "sticky left-0 z-10 bg-background font-normal",
                                row.id === worker && "bg-muted",
                              )}
                            >
                              <Link
                                to={href({ worker: row.id })}
                                preventScrollReset
                                aria-current={
                                  row.id === worker ? "true" : undefined
                                }
                                className="block font-medium hover:underline"
                              >
                                {row.name}
                              </Link>
                              <WorkerPlace {...row} />
                            </PlainHead>
                            <PlainCell
                              className={cn(
                                cellClass,
                                "text-xs whitespace-nowrap text-muted-foreground",
                              )}
                            >
                              {formatDate(row.current.start)} –<br />
                              {formatDate(row.current.end)}
                            </PlainCell>
                            {types.map((type) => {
                              const entitlement = row.entitlements.find(
                                (entry) => entry.type.id === type.id,
                              );
                              if (!entitlement) {
                                return (
                                  <PlainCell
                                    key={type.id}
                                    className={cn(
                                      cellClass,
                                      "px-4 text-muted-foreground",
                                    )}
                                  >
                                    –
                                  </PlainCell>
                                );
                              }
                              const { noneYet } = entitlement;
                              const sum = noneYet
                                ? noneYetText(noneYet, entitlement.unit)
                                : sumText(
                                    entitlement.current,
                                    entitlement.unit,
                                  );
                              const status = statusOf(
                                entitlement.current,
                                row,
                                today,
                              );
                              const figures = (
                                <>
                                  <span className="block font-medium tabular-nums">
                                    {noneYet
                                      ? "None yet"
                                      : (countsEveryDay(entitlement.unit)
                                          ? amountText
                                          : potAmountText)(
                                          entitlement.current.days,
                                          entitlement.unit,
                                        )}
                                  </span>
                                  {sum && (
                                    <span className="block text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                      {sum}
                                    </span>
                                  )}
                                  {status && (
                                    <span
                                      className={cn(
                                        "block text-xs whitespace-nowrap",
                                        status.amber
                                          ? "text-warning-text"
                                          : "text-muted-foreground",
                                      )}
                                    >
                                      {status.text}
                                    </span>
                                  )}
                                </>
                              );
                              return (
                                // A cell 1px high grows to its row's height, and
                                // lets its button fill it, so the hover fills the
                                // cell however tall its row.
                                <PlainCell
                                  key={type.id}
                                  className={cn(cellClass, "h-px p-0.5")}
                                >
                                  <button
                                    type="button"
                                    aria-label={`Adjust ${row.name}’s ${type.name}`}
                                    className="block h-full w-full rounded px-2 py-1.5 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                    onClick={() =>
                                      setCell({
                                        worker: {
                                          id: row.id,
                                          name: row.name,
                                          startDate: row.startDate,
                                          leavingDate: row.leavingDate,
                                        },
                                        entitlement,
                                        current: row.current,
                                        next: row.next,
                                        histories: row.histories,
                                        yearly: {
                                          country: row.country,
                                          leaveYears: row.leaveYears,
                                        },
                                      })
                                    }
                                  >
                                    {figures}
                                  </button>
                                </PlainCell>
                              );
                            })}
                            {anyArrivals && (
                              <PlainCell className={cn(cellClass, "p-0.5")}>
                                <ArrivalsCell
                                  row={row}
                                  adjust={(arrival) =>
                                    setArrivalCell({
                                      worker: { id: row.id, name: row.name },
                                      arrival,
                                    })
                                  }
                                />
                              </PlainCell>
                            )}
                            {anyOccasions && (
                              <PlainCell className={cn(cellClass, "p-0.5")}>
                                <OccasionsCell
                                  row={row}
                                  adjust={(occasion) =>
                                    setOccasionCell({
                                      worker: { id: row.id, name: row.name },
                                      occasion,
                                    })
                                  }
                                />
                              </PlainCell>
                            )}
                            {anyRolling && (
                              <PlainCell className={cn(cellClass, "p-0.5")}>
                                <RollingCell
                                  row={row}
                                  today={today}
                                  adjust={(rolling) =>
                                    setRollingCell({
                                      worker: {
                                        id: row.id,
                                        name: row.name,
                                        startDate: row.startDate,
                                        leavingDate: row.leavingDate,
                                      },
                                      rolling,
                                    })
                                  }
                                />
                              </PlainCell>
                            )}
                          </PlainRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                <Pager
                  page={page}
                  pages={pages}
                  size={size}
                  total={total}
                  href={(to) => href({ page: to })}
                  renderLink={({ href, ...props }) => (
                    <Link to={href} preventScrollReset {...props} />
                  )}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Each Worker’s Entitlement for the Leave year they’re in, with
                what carried over into it. Click one to see how it’s made up,
                and adjust it.
              </p>
              <YearlyAdditionsMade
                whose={chosen?.name}
                additions={yearly.additions}
                today={today}
                moreHref={
                  yearly.more
                    ? href({
                        adjustments,
                        additions: additions + listedAtFirst,
                      })
                    : undefined
                }
              />
              <section
                aria-labelledby="adjustments-made"
                className="flex flex-col gap-1"
              >
                <div className="flex flex-wrap items-baseline gap-x-4">
                  <h3 id="adjustments-made" className="text-sm font-medium">
                    {chosen
                      ? `${chosen.name}’s Adjustments`
                      : "Adjustments made"}
                  </h3>
                  {worker && (
                    <Link
                      to={href({ worker: undefined })}
                      preventScrollReset
                      className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      Everyone’s
                    </Link>
                  )}
                </div>
                {made.adjustments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">None yet</p>
                ) : (
                  <ul className="max-w-3xl divide-y text-sm">
                    {made.adjustments.map((adjustment) => (
                      <li
                        key={adjustment.id}
                        className="flex items-baseline gap-3 py-2"
                      >
                        <span className="w-20 shrink-0 font-medium tabular-nums">
                          {madeAmountText(adjustment)}
                        </span>
                        <span className="flex-1">
                          {adjustment.workerName}, {adjustment.typeName},{" "}
                          {madeToText(adjustment)}
                          <span className="block text-xs text-muted-foreground">
                            “{adjustment.reason}”, {adjustment.madeBy.name},{" "}
                            <Moment at={adjustment.madeAt} />
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {made.more && (
                  <Link
                    to={href({
                      adjustments: adjustments + listedAtFirst,
                      additions,
                    })}
                    preventScrollReset
                    className="self-start text-sm underline-offset-4 hover:underline"
                  >
                    Show more
                  </Link>
                )}
              </section>
            </>
          )}
        </div>
      </WhileLoading>
      <AdjustmentDialog
        cell={cell}
        today={today}
        onClose={() => setCell(undefined)}
      />
      <ArrivalAdjustmentDialog
        adjusted={arrivalCell}
        onClose={() => setArrivalCell(undefined)}
      />
      <OccasionAdjustmentDialog
        adjusted={occasionCell}
        onClose={() => setOccasionCell(undefined)}
      />
      <RollingAdjustmentDialog
        adjusted={rollingCell}
        today={today}
        onClose={() => setRollingCell(undefined)}
      />
    </TimePage>
  );
}
