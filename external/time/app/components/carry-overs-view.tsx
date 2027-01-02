import { PencilIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Moment } from "@poc/ui/components/moment";
import { Pager } from "@poc/ui/components/pager";
import { Table, TableBody, TableHeader } from "@poc/ui/components/table";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { type ReactNode, useId } from "react";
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
import { dayBesideText } from "../lib/days";
import {
  carryOverText,
  type LeaveYearUnit,
  protectedDaysText,
} from "../lib/policies";
import type { AdjustedCell } from "./adjustment-dialog";
import { countedText } from "../lib/units";
import { PlainCell, PlainHead, PlainRow } from "./plain-table";
import { WorkerPlace } from "./worker-place";

const heading = "px-3 py-2 whitespace-nowrap";
const workerCell = "px-3 py-2 text-left align-top";
const cell = "px-3 py-2 tabular-nums";
const line = "px-3 py-2 whitespace-nowrap tabular-nums";

/** The line under a row, fainter between those of one Worker. */
const under = (rows: readonly { worker: { id: string } }[], index: number) =>
  rows[index + 1]?.worker.id === rows[index]!.worker.id &&
  "border-dashed border-border/60";

/** How many rows a Worker's name is beside, on the first of theirs, else none. */
const besideRows = (
  rows: readonly { worker: { id: string } }[],
  index: number,
) => {
  const { id } = rows[index]!.worker;
  return rows[index - 1]?.worker.id === id
    ? 0
    : rows.filter(({ worker }) => worker.id === id).length;
};
const amber = "text-warning-text";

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
 * The Carry-overs view: page `page` of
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
  nothing,
  page,
  pageHref,
  comingPage,
  comingHref,
  adjust,
}: {
  rows: CarryOverRow[];
  coming: ComingYearEnd[];
  filter?: CarryOverFilter;
  /** In place of the rows, where there are none. */
  nothing: ReactNode;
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
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex w-fit max-w-full min-w-0 flex-col gap-4">
        {shown.length === 0 ? (
          nothing
        ) : (
          <Table aria-label="Carry-overs">
            <TableHeader>
              <PlainRow>
                <PlainHead scope="col" className={cn(heading, "min-w-48")}>
                  Worker
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Type
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Year ended
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Left
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Carried
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Didn’t carry
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Use by
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Fixed by
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Adjusted since
                </PlainHead>
                <PlainHead scope="col">
                  <span className="sr-only">Adjust</span>
                </PlainHead>
              </PlainRow>
            </TableHeader>
            <TableBody>
              {shown.map((row, index) => (
                <CarryOverTableRow
                  key={`${row.worker.id}-${row.entitlement.type.id}`}
                  row={row}
                  span={besideRows(shown, index)}
                  className={under(shown, index)}
                  adjust={adjust}
                />
              ))}
            </TableBody>
          </Table>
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
 * row, spanning `span` rows, none on the rest.
 */
function CarryOverTableRow({
  row,
  span,
  className,
  adjust,
}: {
  row: CarryOverRow;
  span: number;
  className: string | false;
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
    <PlainRow
      aria-label={`${worker.name}, ${entitlement.type.name}`}
      className={cn(className)}
    >
      {span > 0 && (
        <PlainHead scope="row" rowSpan={span} className={workerCell}>
          {worker.name}
          <WorkerPlace {...worker} />
        </PlainHead>
      )}
      <PlainCell className={line}>{entitlement.type.name}</PlainCell>
      <PlainCell className={line}>
        {formatDate(carryOver.yearLastDay)}
        {fixing && (
          <span className="block text-xs text-muted-foreground">
            fixed again <Moment at={fixing.at} />
            {wasText && `, from ${wasText}`}
          </span>
        )}
      </PlainCell>
      <PlainCell className={cell}>
        {leftCell(carryOver.leftOver, unit)}
      </PlainCell>
      <PlainCell className={line}>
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
      </PlainCell>
      <PlainCell className={line}>
        {cappedOff > 0
          ? `${potAmountText(cappedOff, unit)} lapsed`
          : writtenOff > 0
            ? `${potAmountText(writtenOff, unit)} written off`
            : notCarried > 0
              ? `${potAmountText(notCarried, unit)} not carried`
              : "–"}
      </PlainCell>
      <PlainCell className={line}>
        <UseBy row={row} />
      </PlainCell>
      <PlainCell className="max-w-56 min-w-40 px-3 py-2 text-xs text-muted-foreground">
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
      </PlainCell>
      <PlainCell className="max-w-64 min-w-40 px-3 py-2">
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
      </PlainCell>
      <PlainCell className="py-2">
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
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
      </PlainCell>
    </PlainRow>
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
        <p className="text-sm text-muted-foreground">None yet</p>
      ) : (
        <div className="flex w-fit max-w-full min-w-0 flex-col gap-4">
          <Table aria-labelledby={id}>
            <TableHeader>
              <PlainRow>
                <PlainHead scope="col" className={cn(heading, "min-w-48")}>
                  Worker
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Type
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Year ends
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Left
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Would carry over
                </PlainHead>
                <PlainHead scope="col" className={heading}>
                  Wouldn’t carry
                </PlainHead>
              </PlainRow>
            </TableHeader>
            <TableBody>
              {shown.rows.map(({ worker, type, unit, forecast }, index) => (
                <PlainRow
                  key={`${worker.id}-${type.id}`}
                  aria-label={`${worker.name}, ${type.name}`}
                  className={cn(under(shown.rows, index))}
                >
                  {besideRows(shown.rows, index) > 0 && (
                    <PlainHead
                      scope="row"
                      rowSpan={besideRows(shown.rows, index)}
                      className={workerCell}
                    >
                      {worker.name}
                      <WorkerPlace {...worker} />
                    </PlainHead>
                  )}
                  <PlainCell className={line}>{type.name}</PlainCell>
                  <PlainCell className={line}>
                    {formatDate(forecast.lastDay)}
                  </PlainCell>
                  <PlainCell className={cell}>
                    {leftCell(forecast.left, unit)}
                  </PlainCell>
                  <PlainCell className={line}>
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
                                : `to ${formatDate(expiryDate)}`}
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
                  </PlainCell>
                  <PlainCell className={line}>
                    {forecast.lapse > 0
                      ? `${potAmountText(forecast.lapse, unit)} would lapse`
                      : forecast.left < 0 && forecast.carried === 0
                        ? `${potAmountText(-forecast.left, unit)} written off`
                        : "–"}
                  </PlainCell>
                </PlainRow>
              ))}
            </TableBody>
          </Table>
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
