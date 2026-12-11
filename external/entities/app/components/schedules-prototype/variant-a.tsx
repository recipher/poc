/**
 * PROTOTYPE (#540) variant A, "Master–detail": Schedules laid out like the
 * other sections. A column of Legal Entities with their Pay groups nested,
 * beside the chosen Pay group's page with tabs (Schedules, Generations,
 * Changes). Generate replaces the page as a form, as Edit does elsewhere.
 * The list is searched and paged, each Pay group lined up under its Legal
 * Entity's name. The grid: one row per Pay period, a status stripe (as C's)
 * with the status badge in a tooltip over the Pay period, a dot on a moved
 * date, a replacing Draft's changed dates in bold, tooltips saying why, and
 * a row's versions opening beneath it, accordion-style. Each Generation in
 * the tab says which Pay periods it drafted, in short ranges.
 */
import { ChevronDownIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Flag } from "@poc/ui/components/flag";
import { Label } from "@poc/ui/components/label";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@poc/ui/components/tooltip";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";

import {
  type Cell,
  type PayGroup,
  type Row,
  findPayGroup,
  fmt,
  generations,
  legalEntities,
  statusText,
  summary,
} from "./data";

export function StatusBadge({ row }: { row: Row }) {
  const { status } = row;
  const outOfDate = "outOfDate" in status && status.outOfDate;
  return (
    <Badge
      variant={
        outOfDate
          ? "destructive"
          : status.kind === "live"
            ? "secondary"
            : status.kind === "none"
              ? "ghost"
              : "outline"
      }
      className={cn(
        status.kind.startsWith("draft") &&
          !outOfDate &&
          "border-amber-400 text-amber-700",
        // It sits in a tooltip, over the page.
        (status.kind === "none" ||
          (status.kind.startsWith("draft") && !outOfDate)) &&
          "bg-background",
      )}
    >
      {statusText(status)}
    </Badge>
  );
}

/** Legal Entities a page. */
const size = 5;

export default function VariantA() {
  const [selected, setSelected] = useState<string | null>("acme-monthly");
  const found = findPayGroup(selected);
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const query = params.get("q") ?? "";
  const matching = legalEntities.filter(({ legalName }) =>
    legalName.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(matching.length / size));
  const page = Math.min(pages, Math.max(1, Number(params.get("page") ?? 1)));
  const shown = matching.slice((page - 1) * size, page * size);
  const searchFor = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return `?${next}`;
  };
  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row">
      <section className="flex flex-col gap-4 md:w-80 md:shrink-0 md:border-r md:pr-6">
        <h1 className="text-2xl font-semibold">Schedules</h1>
        <p className="text-sm text-muted-foreground">
          Choose a pay group to see and generate its schedules.
        </p>
        <SearchInput
          label="Search legal entities"
          placeholder="Legal name"
          value={query}
          onSearch={(changed) =>
            setParams(
              new URLSearchParams(
                searchFor({ q: changed || undefined, page: undefined }),
              ),
              { replace: true },
            )
          }
        />
        {shown.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No legal entities match{" "}
            <strong className="font-semibold text-foreground">{query}</strong>.
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {shown.map((legalEntity) => (
            <li key={legalEntity.id} className="flex flex-col gap-1">
              <span className="flex items-center gap-2 px-3 text-sm font-medium">
                <Flag
                  country={legalEntity.country}
                  className="h-3 w-4 shrink-0"
                />
                {legalEntity.legalName}
              </span>
              <ul className="flex flex-col">
                {legalEntity.payGroups.map((payGroup) => {
                  const { drafts, outOfDate, liveThrough } = summary(payGroup);
                  return (
                    <li key={payGroup.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(payGroup.id)}
                        className={cn(
                          "flex w-full flex-col rounded-md py-1.5 pr-3 pl-9 text-left hover:bg-muted",
                          selected === payGroup.id && "bg-muted",
                        )}
                      >
                        <span className="text-sm">
                          {payGroup.name}
                          {payGroup.archived && " (archived)"}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {liveThrough
                            ? `Live to ${liveThrough}`
                            : "No live schedules"}
                          {drafts > 0 && ` · ${drafts} drafts`}
                          {outOfDate > 0 && ` · ${outOfDate} out of date`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
        <Pager
          page={page}
          pages={pages}
          href={(to) => pathname + searchFor({ page: String(to) })}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset replace {...props} />
          )}
        />
      </section>
      <section className="min-w-0 flex-1">
        {found ? (
          <PayGroupPage
            key={found.payGroup.id}
            legalName={found.legalEntity.legalName}
            payGroup={found.payGroup}
          />
        ) : null}
      </section>
    </main>
  );
}

function PayGroupPage({
  legalName,
  payGroup,
}: {
  legalName: string;
  payGroup: PayGroup;
}) {
  const [tab, setTab] = useState<"schedules" | "generations" | "changes">(
    "schedules",
  );
  const [generating, setGenerating] = useState(false);
  if (generating) {
    return (
      <GenerateForm
        payGroup={payGroup}
        legalName={legalName}
        onDone={() => setGenerating(false)}
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{legalName}</p>
          <h2 className="text-2xl font-semibold">{payGroup.name}</h2>
          <p className="text-sm text-muted-foreground">
            {payGroup.structure} · Milestone set: {payGroup.milestoneSet}{" "}
            (version {payGroup.milestoneSetVersion})
          </p>
        </div>
        {!payGroup.archived && (
          <Button size="sm" onClick={() => setGenerating(true)}>
            Generate
          </Button>
        )}
      </header>
      <nav className="flex gap-6 border-b text-sm">
        {(["schedules", "generations", "changes"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px border-b-2 border-transparent pb-2 capitalize",
              tab === t
                ? "border-foreground font-medium"
                : "text-muted-foreground",
            )}
          >
            {t}
          </button>
        ))}
      </nav>
      {tab === "schedules" && <Grid payGroup={payGroup} />}
      {tab === "generations" && <Generations />}
      {tab === "changes" && (
        <p className="text-sm text-muted-foreground">
          (The Pay group’s Changes: generated, approved, discarded, per Pay
          period.)
        </p>
      )}
    </div>
  );
}

/** The row's status stripe, as variant C's. */
function stripe({ status }: Row) {
  const outOfDate = "outOfDate" in status && status.outOfDate;
  return outOfDate
    ? "bg-red-500"
    : status.kind === "live"
      ? "bg-emerald-500"
      : status.kind === "none"
        ? undefined
        : "bg-amber-400";
}

/**
 * A Milestone's date: bold where a Draft's differs from the Live one it
 * replaces, a dot where it moved off a non-working day, and a tooltip
 * saying either.
 */
function DateCell({ cell }: { cell: Cell }) {
  const date = (
    <span className={cn(cell.liveDate && "font-bold")}>
      {fmt(cell.date)}
      {cell.movedFor && (
        <span className="ml-1 inline-block size-1.5 rounded-full bg-sky-500 align-middle" />
      )}
    </span>
  );
  if (!cell.liveDate && !cell.movedFor) return date;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-default">{date}</span>
      </TooltipTrigger>
      <TooltipContent>
        <span className="flex flex-col gap-0.5">
          {cell.liveDate && <span>Live: {fmt(cell.liveDate)}</span>}
          {cell.movedFor && (
            <span>
              Moved from {fmt(cell.gapAlone)} ({cell.movedFor})
            </span>
          )}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}

function Grid({ payGroup }: { payGroup: PayGroup }) {
  const drafts = payGroup.rows.filter((row) =>
    row.status.kind.startsWith("draft"),
  );
  const [chosen, setChosen] = useState<Set<string>>(
    new Set(drafts.map((row) => row.key)),
  );
  const [open, setOpen] = useState<string | null>(null);
  if (payGroup.rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No schedules yet: generate some.
      </p>
    );
  }
  const chosenRows = drafts.filter((row) => chosen.has(row.key));
  const replacing = chosenRows.filter(
    (row) => row.status.kind === "draft-replaces",
  ).length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 text-sm">
        <span className="text-muted-foreground">
          {chosenRows.length} of {drafts.length} drafts chosen
        </span>
        <Button size="sm" disabled={chosenRows.length === 0}>
          Approve {chosenRows.length}: {chosenRows.length - replacing} new,{" "}
          {replacing} replace Live
        </Button>
        <Button size="sm" variant="outline" disabled={chosenRows.length === 0}>
          Discard
        </Button>
      </div>
      <TooltipProvider>
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-1 p-0" />
                <TableHead className="w-8" />
                <TableHead>Pay period</TableHead>
                {payGroup.milestones.map((m) => (
                  <TableHead
                    key={m.name}
                    className={cn(m.name === "Pay date" && "bg-muted/50")}
                    title={`Parties: ${m.parties}`}
                  >
                    {m.name}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {payGroup.rows.map((row) => {
                const draft = row.status.kind.startsWith("draft");
                const expandable = row.versions.length > 0;
                const expanded = expandable && open === row.key;
                return (
                  <Fragment key={row.key}>
                    <TableRow
                      aria-expanded={expandable ? expanded : undefined}
                      onClick={() =>
                        expandable && setOpen(expanded ? null : row.key)
                      }
                      className={cn(
                        expandable && "cursor-pointer",
                        draft && "bg-amber-50/60",
                        row.status.kind === "none" &&
                          "bg-muted/40 text-muted-foreground",
                        expanded && "bg-muted",
                      )}
                    >
                      <TableCell
                        className={cn("w-1 p-0", stripe(row))}
                        aria-label={statusText(row.status)}
                      />
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        {draft && (
                          <Checkbox
                            checked={chosen.has(row.key)}
                            onCheckedChange={(on) => {
                              const next = new Set(chosen);
                              if (on) next.add(row.key);
                              else next.delete(row.key);
                              setChosen(next);
                            }}
                          />
                        )}
                      </TableCell>
                      <TableCell className="font-medium whitespace-nowrap">
                        <span className="inline-flex w-5 align-middle">
                          {expandable &&
                            (expanded ? (
                              <ChevronDownIcon aria-hidden className="size-4" />
                            ) : (
                              <ChevronRightIcon
                                aria-hidden
                                className="size-4"
                              />
                            ))}
                        </span>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="cursor-default">{row.label}</span>
                          </TooltipTrigger>
                          <TooltipContent
                            side="right"
                            className="bg-transparent p-0"
                          >
                            <StatusBadge row={row} />
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                      {row.status.kind === "none"
                        ? payGroup.milestones.map((m) => (
                            <TableCell
                              key={m.name}
                              className={cn(
                                m.name === "Pay date" && "bg-muted/50",
                              )}
                            />
                          ))
                        : row.cells.map((cell, i) => (
                            <TableCell
                              key={i}
                              className={cn(
                                "whitespace-nowrap",
                                payGroup.milestones[i]!.name === "Pay date" &&
                                  "bg-muted/50 font-medium",
                              )}
                            >
                              <DateCell cell={cell} />
                            </TableCell>
                          ))}
                    </TableRow>
                    {expanded &&
                      row.versions.map((v, i) => (
                        <TableRow
                          key={`${row.key}-v${v.version}`}
                          className="bg-muted/30 text-sm hover:bg-muted/30"
                        >
                          <TableCell
                            className={cn(
                              "w-1 p-0",
                              i === 0 && "bg-emerald-500",
                            )}
                          />
                          <TableCell />
                          <TableCell className="pl-8 whitespace-nowrap">
                            <a href="#" className="underline">
                              Version {v.version}
                            </a>{" "}
                            <span className="text-muted-foreground">
                              {i === 0 ? "Live" : "Superseded"}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              Approved by {v.approvedBy}, {v.approvedAt}
                            </span>
                          </TableCell>
                          {(row.live ?? row.cells).map((cell, ci) => (
                            <TableCell
                              key={ci}
                              className={cn(
                                "whitespace-nowrap",
                                i > 0 && "text-muted-foreground",
                                payGroup.milestones[ci]!.name === "Pay date" &&
                                  "bg-muted/50",
                              )}
                            >
                              {fmt(cell.date)}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </TooltipProvider>
      <p className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span>
          <span className="mr-1 inline-block h-3 w-1 bg-emerald-500 align-middle" />
          Live
        </span>
        <span>
          <span className="mr-1 inline-block h-3 w-1 bg-amber-400 align-middle" />
          Draft
        </span>
        <span>
          <span className="mr-1 inline-block h-3 w-1 bg-red-500 align-middle" />
          Out of date
        </span>
        <span>
          <span className="mr-1 inline-block size-1.5 rounded-full bg-sky-500 align-middle" />
          moved off a non-working day
        </span>
        <span>
          <strong className="text-foreground">Bold</strong>: differs from Live
        </span>
        <span>
          Hover a period for its status, a date for why · click a period with a
          Live schedule for its versions
        </span>
      </p>
    </div>
  );
}

function Generations() {
  return (
    <ul className="flex flex-col divide-y text-sm">
      {generations.map((g) => (
        <li key={g.id} className="flex flex-col py-3">
          <span className="font-medium">{g.range}</span>
          <span>
            {g.generated ? `Generated ${g.generated}` : "Nothing generated"}
          </span>
          <span className="text-muted-foreground">
            {g.ranBy}, {g.ranAt} · {g.drafted} drafted, {g.unchanged} unchanged,{" "}
            {g.skipped} skipped
          </span>
          {g.skippedNote && (
            <span className="text-muted-foreground">{g.skippedNote}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function GenerateForm({
  payGroup,
  legalName,
  onDone,
}: {
  payGroup: PayGroup;
  legalName: string;
  onDone: () => void;
}) {
  const periods = payGroup.rows;
  const [from, setFrom] = useState(periods[0]?.key);
  const [to, setTo] = useState(periods.at(-1)?.key);
  const pickYear = (year: number) => {
    const inYear = periods.filter((p) => p.start.getUTCFullYear() === year);
    setFrom(inYear[0]?.key);
    setTo(inYear.at(-1)?.key);
  };
  const count =
    periods.findIndex((p) => p.key === to) -
    periods.findIndex((p) => p.key === from) +
    1;
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <header>
        <p className="text-sm text-muted-foreground">
          {legalName} · {payGroup.name}
        </p>
        <h2 className="text-2xl font-semibold">Generate schedules</h2>
      </header>
      <div className="flex gap-2">
        <span className="text-sm text-muted-foreground">Whole year:</span>
        <Button size="xs" variant="outline" onClick={() => pickYear(2026)}>
          2026
        </Button>
        <Button size="xs" variant="outline" onClick={() => pickYear(2027)}>
          2027
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-4">
        {(
          [
            ["From", from, setFrom],
            ["To", to, setTo],
          ] as const
        ).map(([label, value, set]) => (
          <div key={label} className="flex flex-col gap-2">
            <Label>{label}</Label>
            <Select value={value} onValueChange={set}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {periods.map((p) => (
                  <SelectItem key={p.key} value={p.key}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {count} pay periods, against {payGroup.milestoneSet} version{" "}
        {payGroup.milestoneSetVersion}. Existing drafts in the range are
        replaced; periods matching Live make no draft.
      </p>
      <div className="flex gap-2">
        <Button onClick={onDone}>Generate {count}</Button>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
