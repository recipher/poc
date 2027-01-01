import { PencilIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Pager } from "@poc/ui/components/pager";
import { cn } from "@poc/ui/lib/utils";
import { useId } from "react";
import { Link } from "react-router";

import { allThatsLeft, potAmountText } from "../lib/balance-text";
import { signedText } from "../lib/entitlement-text";
import {
  type CarriedUse,
  isTierPart,
  partSourceText,
} from "../lib/carry-overs";
import { missedOf } from "../lib/carry-overs-explained";
import {
  type CarryOverFilter,
  carryOverFilters,
  carryOverPageOf,
  type CarryOverRow,
  type ComingYearEnd,
} from "../lib/carry-overs-view";
import { dayBesideText, shortDayText } from "../lib/days";
import {
  carryOverText,
  type LeaveYearUnit,
  protectedDaysText,
} from "../lib/policies";
import type { AdjustedCell } from "./adjustment-dialog";
import { countedText } from "../lib/units";
import { WorkerPlace } from "./worker-place";

const th = "py-2 pr-4 font-medium whitespace-nowrap";
const td = "py-2 pr-4 align-top tabular-nums";
const amber = "text-amber-700 dark:text-amber-400";

const leftCell = (left: number, unit: LeaveYearUnit) =>
  left < 0 ? `${potAmountText(-left, unit)} over` : potAmountText(left, unit);

/** What became of the days carried, by the use-by date: "3 unused", "all used". */
function usedText(
  { lapse, unused, expired, protected: kept }: CarriedUse,
  unit: LeaveYearUnit,
) {
  if (lapse > 0) return `${potAmountText(lapse, unit)} lapsed`;
  if (expired && kept) return `${potAmountText(kept, unit)} protected`;
  if (unused > 0) return `${potAmountText(unused, unit)} unused`;
  return expired ? "all used" : "all in use";
}

/**
 * The use-by column: the expiry date and what's unused, lapsed or all
 * used, then the same of each part of its Protected days, on a line each,
 * its year given where the Leave year the Worker is in leaves it unsaid. Of
 * days the Worker leaves by, that they won't lapse, in place of the date.
 */
function UseBy({ row }: { row: CarryOverRow }) {
  const { carryOver, use, looks, partUses, current } = row;
  const parts = carryOver.parts ?? [];
  const ordinary = carryOver.days > 0 && use;
  // A part that kept nothing is stored, as the rule it was fixed by, but
  // not shown.
  if (!ordinary && parts.every(({ days }) => days === 0)) return <>–</>;
  return (
    <>
      {ordinary && (
        <span className="block">
          {use.expiryDate === null
            ? "never expire"
            : use.keptOnLeaving
              ? "won’t lapse"
              : dayBesideText(use.expiryDate, current)}
          <span
            className={cn(
              "block text-xs",
              looks.ordinary ? amber : "text-muted-foreground",
            )}
          >
            {usedText(use, carryOver.unit ?? "days")}
          </span>
        </span>
      )}
      {parts.map((part, index) => {
        const partUse = partUses[index]!;
        if (part.days === 0) return null;
        return (
          <span
            key={`${part.protectorTypeId}-${part.useBy}-${part.passing}-${part.carriedFrom}`}
            className="block"
          >
            {part.useBy === null
              ? "kept for good"
              : partUse.keptOnLeaving
                ? "won’t lapse"
                : dayBesideText(part.useBy, current)}
            <span
              className={cn(
                "block text-xs",
                looks.parts[index] ? amber : "text-muted-foreground",
              )}
            >
              {usedText(partUse, carryOver.unit ?? "days")}
            </span>
          </span>
        );
      })}
    </>
  );
}

/**
 * The Carry-overs view: its filters, each with its count, page `page` of
 * the rows per Worker and Type with a Carry-over grouped by Worker, ten
 * Workers to a page, each with Adjust, which opens the Adjustment dialog
 * with the first fix filled in; and beneath, page `comingPage` of the
 * Leave years ending in the next three months, grouped by Worker, ten
 * Workers to a page.
 */
export function CarryOversView({
  rows,
  coming,
  filter,
  filterHref,
  page,
  pageHref,
  comingPage,
  comingHref,
  adjust,
}: {
  rows: CarryOverRow[];
  coming: ComingYearEnd[];
  filter?: CarryOverFilter;
  /** Where a filter (or none, for All) takes the view, on its first page. */
  filterHref: (filter: CarryOverFilter | undefined) => string;
  page: number;
  /** Where a page of the rows the filter leaves takes the view. */
  pageHref: (page: number) => string;
  comingPage: number;
  /** Where a page of the Leave years ending takes the view. */
  comingHref: (page: number) => string;
  adjust: (cell: AdjustedCell) => void;
}) {
  const test = carryOverFilters.find(({ key }) => key === filter)?.test;
  const filtered = carryOverPageOf(test ? rows.filter(test) : rows, page);
  const shown = filtered.rows;
  const chip = (current: boolean) =>
    cn(
      "rounded-full border px-3 py-0.5",
      current
        ? "border-foreground bg-foreground text-background"
        : "text-muted-foreground hover:text-foreground",
    );
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div
        role="group"
        aria-label="Filters"
        className="flex flex-wrap gap-2 text-sm"
      >
        <Link
          to={filterHref(undefined)}
          preventScrollReset
          replace
          aria-current={filter === undefined ? "true" : undefined}
          className={chip(filter === undefined)}
        >
          All <span className="tabular-nums">{rows.length}</span>
        </Link>
        {carryOverFilters.map(({ key, name, test }) => (
          <Link
            key={key}
            to={filterHref(key)}
            preventScrollReset
            replace
            aria-current={filter === key ? "true" : undefined}
            className={chip(filter === key)}
          >
            {name}{" "}
            <span className="tabular-nums">{rows.filter(test).length}</span>
          </Link>
        ))}
      </div>
      <div className="flex w-fit max-w-full min-w-0 flex-col gap-4">
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {rows.length === 0 ? "No Carry-overs." : "None."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table aria-label="Carry-overs" className="text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className={cn(th, "min-w-48")}>Worker</th>
                  <th className={th}>Type</th>
                  <th className={th}>Year ended</th>
                  <th className={th}>Left</th>
                  <th className={th}>Carried</th>
                  <th className={th}>Didn’t carry</th>
                  <th className={th}>Use by</th>
                  <th className={th}>Fixed by</th>
                  <th className={th}>Adjusted since</th>
                  <th>
                    <span className="sr-only">Adjust</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row, index) => (
                  <CarryOverTableRow
                    key={`${row.worker.id}-${row.entitlement.type.id}`}
                    row={row}
                    span={
                      shown[index - 1]?.worker.id === row.worker.id
                        ? 0
                        : shown.filter(
                            ({ worker }) => worker.id === row.worker.id,
                          ).length
                    }
                    adjust={adjust}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager
          page={filtered.page}
          pages={filtered.pages}
          size={filtered.size}
          total={filtered.total}
          href={pageHref}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        The System fixed each of these when the Leave year ended. To give a
        Worker more or less than carried over, adjust the Leave year they’re in.
      </p>
      <ComingYearEnds coming={coming} page={comingPage} pageHref={comingHref} />
    </div>
  );
}

/**
 * One Worker's Carry-over of one Type: the Worker named on their first
 * row, spanning `span` rows, none on the rest. Its Adjust, an icon alone
 * named by its label, shows while the row is hovered or focused; the row
 * itself isn't highlighted, as a Worker's rows are grouped.
 */
function CarryOverTableRow({
  row,
  span,
  adjust,
}: {
  row: CarryOverRow;
  span: number;
  adjust: (cell: AdjustedCell) => void;
}) {
  const { worker, entitlement, carryOver, history } = row;
  const adjustLabel = `Adjust ${worker.name}’s ${entitlement.type.name}`;
  const { cappedOff, writtenOff, notCarried } = missedOf(carryOver, worker);
  const fixing = history?.fixings[0];
  const before = fixing?.before;
  const { unit = "days" } = carryOver;
  // In the Change's own unit, which a unit changed since may not be.
  const wasUnit = before?.unit ?? "days";
  const wasText =
    before?.days !== undefined
      ? `${signedText(before.days, wasUnit)} carried`
      : before?.leftOver !== undefined
        ? before.leftOver < 0
          ? `${potAmountText(-before.leftOver, wasUnit)} over`
          : `${potAmountText(before.leftOver, wasUnit)} left`
        : undefined;
  return (
    <tr
      aria-label={`${worker.name}, ${entitlement.type.name}`}
      className={cn(
        "group",
        span > 0 ? "border-t" : "border-t border-dashed border-border/60",
      )}
    >
      {span > 0 && (
        <th
          scope="row"
          rowSpan={span}
          className="py-2 pr-4 text-left align-top font-medium"
        >
          {worker.name}
          <WorkerPlace {...worker} />
        </th>
      )}
      <td className={cn(td, "whitespace-nowrap")}>{entitlement.type.name}</td>
      <td className={cn(td, "whitespace-nowrap")}>
        {shortDayText(carryOver.yearLastDay)}
        {fixing && (
          <span className="block text-xs text-muted-foreground">
            fixed again {shortDayText(fixing.at.slice(0, 10))}
            {wasText && `, from ${wasText}`}
          </span>
        )}
      </td>
      <td className={td}>{leftCell(carryOver.leftOver, unit)}</td>
      <td className={cn(td, "whitespace-nowrap")}>
        <span className="font-medium">
          {carryOver.days === 0 ? "0" : signedText(carryOver.days, unit)}
        </span>
        {carryOver.rule.tiers.length > 1 && (
          <>
            {" "}
            <span className="text-xs text-muted-foreground">first Tier</span>
          </>
        )}
        {(carryOver.parts ?? [])
          .filter(({ days }) => days > 0)
          .map((part) => (
            <span
              key={`${part.protectorTypeId}-${part.useBy}-${part.passing}-${part.carriedFrom}`}
              className="block"
            >
              <span className="font-medium">{signedText(part.days, unit)}</span>{" "}
              <span className="text-xs text-muted-foreground">
                {isTierPart(part)
                  ? "second Tier"
                  : partSourceText(part, carryOver)}
              </span>
            </span>
          ))}
      </td>
      <td className={cn(td, "whitespace-nowrap")}>
        {cappedOff > 0
          ? `${potAmountText(cappedOff, unit)} lapsed`
          : writtenOff > 0
            ? `${potAmountText(writtenOff, unit)} written off`
            : notCarried > 0
              ? `${potAmountText(notCarried, unit)} not carried`
              : "–"}
      </td>
      <td className={cn(td, "whitespace-nowrap")}>
        <UseBy row={row} />
      </td>
      <td className="max-w-56 py-2 pr-4 align-top text-xs text-muted-foreground">
        {carryOverText(carryOver.rule, ", ", unit)}
        {carryOver.rule.protectedBy.length > 0 && (
          <span className="block">
            Protected days kept by{" "}
            {protectedDaysText(
              carryOver.rule.protectedBy,
              (typeId) =>
                carryOver.parts?.find(
                  ({ protectorTypeId }) => protectorTypeId === typeId,
                )?.protectorName ?? undefined,
            )}
          </span>
        )}
        {row.policyChanged && (
          <span className={cn("block", amber)}>{row.policyChanged}</span>
        )}
      </td>
      <td className="max-w-64 py-2 pr-4 align-top">
        {row.adjustedSince.length + row.extendedSince.length === 0
          ? "–"
          : row.adjustedSince.map((made) => (
              <span key={made.id} className="block">
                <span className="font-medium tabular-nums">
                  {signedText(made.days, made.unit ?? "days")}
                </span>{" "}
                <span className="text-xs text-muted-foreground">
                  “{made.reason}”, {made.madeBy.name}
                </span>
              </span>
            ))}
        {row.extendedSince.map((made) => (
          <span key={made.id} className="block">
            <span className="font-medium">
              Extended by {countedText(made.extensionDays, "weeks")}
            </span>{" "}
            <span className="text-xs text-muted-foreground">
              “{made.reason}”, {made.madeBy.name}
            </span>
          </span>
        ))}
      </td>
      <td className="py-2 align-top">
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-transparent hover:text-foreground dark:hover:bg-transparent"
          aria-label={adjustLabel}
          title={adjustLabel}
          onClick={() =>
            adjust({
              worker,
              entitlement,
              current: row.current,
              next: row.next,
              histories: row.histories,
              ...(row.fix ? { fix: row.fix } : {}),
            })
          }
        >
          <PencilIcon aria-hidden className="size-4" />
        </Button>
      </td>
    </tr>
  );
}

/**
 * Page `page` of the Leave years ending in the next three months, each
 * Worker's rows together under their name, ten Workers to a page: what's
 * left, what would carry over and what wouldn't, as the Policy stands, or
 * all of it where the Leave year is cut down (ADR 0106).
 */
function ComingYearEnds({
  coming,
  page,
  pageHref,
}: {
  coming: ComingYearEnd[];
  page: number;
  pageHref: (page: number) => string;
}) {
  const id = useId();
  const shown = carryOverPageOf(coming, page);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h3 id={id} className="text-sm font-medium">
        Ending in the next three months
      </h3>
      {coming.length === 0 ? (
        <p className="text-sm text-muted-foreground">None.</p>
      ) : (
        <div className="flex w-fit max-w-full min-w-0 flex-col gap-4">
          <div className="overflow-x-auto">
            <table aria-labelledby={id} className="text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className={cn(th, "min-w-48")}>Worker</th>
                  <th className={th}>Type</th>
                  <th className={th}>Year ends</th>
                  <th className={th}>Left</th>
                  <th className={th}>Would carry over</th>
                  <th className={th}>Wouldn’t carry</th>
                </tr>
              </thead>
              <tbody>
                {shown.rows.map(({ worker, type, unit, forecast }, index) => (
                  <tr
                    key={`${worker.id}-${type.id}`}
                    aria-label={`${worker.name}, ${type.name}`}
                    className={
                      shown.rows[index - 1]?.worker.id === worker.id
                        ? "border-t border-dashed border-border/60"
                        : "border-t"
                    }
                  >
                    {shown.rows[index - 1]?.worker.id !== worker.id && (
                      <th
                        scope="row"
                        rowSpan={
                          shown.rows.filter(
                            (row) => row.worker.id === worker.id,
                          ).length
                        }
                        className="py-2 pr-4 text-left align-top font-medium"
                      >
                        {worker.name}
                        <WorkerPlace {...worker} />
                      </th>
                    )}
                    <td className={cn(td, "whitespace-nowrap")}>{type.name}</td>
                    <td className={cn(td, "whitespace-nowrap")}>
                      {shortDayText(forecast.lastDay)}
                    </td>
                    <td className={td}>{leftCell(forecast.left, unit)}</td>
                    <td className={cn(td, "whitespace-nowrap")}>
                      <span className="font-medium">
                        {forecast.carried === 0
                          ? "0"
                          : signedText(forecast.carried, unit)}
                      </span>
                      {forecast.tiers?.map(
                        ({ tier, carried, expiryDate, keptOnLeaving }) => (
                          <span key={tier} className="block">
                            <span className="font-medium">
                              {carried === 0 ? "0" : signedText(carried, unit)}
                            </span>{" "}
                            <span className="text-xs text-muted-foreground">
                              {tier === 1 ? "first" : "second"} Tier,{" "}
                              {expiryDate === null
                                ? "for good"
                                : keptOnLeaving
                                  ? "won’t lapse"
                                  : `to ${shortDayText(expiryDate)}`}
                            </span>
                          </span>
                        ),
                      )}
                      {(forecast.passing ?? 0) > 0 && (
                        <span className="block">
                          <span className="font-medium">
                            {signedText(forecast.passing!, unit)}
                          </span>{" "}
                          <span className="text-xs text-muted-foreground">
                            carried, passing through
                          </span>
                        </span>
                      )}
                      {forecast.cutDown && (
                        <span className="block text-xs text-muted-foreground">
                          {forecast.carried > 0
                            ? `${allThatsLeft(forecast.lapse)}, `
                            : ""}
                          as this Leave year was cut down
                        </span>
                      )}
                    </td>
                    <td className={cn(td, "whitespace-nowrap")}>
                      {forecast.lapse > 0
                        ? `${potAmountText(forecast.lapse, unit)} would lapse`
                        : forecast.left < 0 && forecast.carried === 0
                          ? `${potAmountText(-forecast.left, unit)} written off`
                          : "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            label="Pages ending"
            page={shown.page}
            pages={shown.pages}
            size={shown.size}
            total={shown.total}
            href={pageHref}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
          <p className="text-xs text-muted-foreground">
            As the Policy stands today.
          </p>
        </div>
      )}
    </section>
  );
}
