/**
 * PROTOTYPE (#540) variant A, "Master–detail": Schedules laid out like the
 * other sections. A column of Legal Entities with their Pay groups nested,
 * beside the chosen Pay group's page with tabs (Schedules, Generations,
 * Changes). Generate replaces the page as a form, as Edit does elsewhere.
 * The grid: one row per Pay period, a Status column, a dot on a moved date,
 * a replacing Draft's changed dates as Live → Draft, and a row's versions in
 * a panel below the grid.
 */
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { Flag } from "@poc/ui/components/flag";
import { Label } from "@poc/ui/components/label";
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
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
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
      )}
    >
      {statusText(status)}
    </Badge>
  );
}

export default function VariantA() {
  const [selected, setSelected] = useState<string | null>("acme-monthly");
  const found = findPayGroup(selected);
  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row">
      <section className="flex flex-col gap-4 md:w-80 md:shrink-0 md:border-r md:pr-6">
        <h1 className="text-2xl font-semibold">Schedules</h1>
        <p className="text-sm text-muted-foreground">
          Choose a pay group to see and generate its schedules.
        </p>
        <ul className="flex flex-col gap-3">
          {legalEntities.map((legalEntity) => (
            <li key={legalEntity.id} className="flex flex-col gap-1">
              <span className="flex items-center gap-2 px-3 text-sm font-medium">
                <Flag country={legalEntity.country} className="h-3 w-auto" />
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
                          "flex w-full flex-col rounded-md px-3 py-1.5 pl-8 text-left hover:bg-muted",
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
  const openRow = payGroup.rows.find((row) => row.key === open);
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
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead>Pay period</TableHead>
              <TableHead>Status</TableHead>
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
              return (
                <TableRow
                  key={row.key}
                  onClick={() => setOpen(open === row.key ? null : row.key)}
                  className={cn(
                    "cursor-pointer",
                    draft && "bg-amber-50/60",
                    open === row.key && "bg-muted",
                  )}
                >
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
                    {row.label}
                  </TableCell>
                  <TableCell>
                    <StatusBadge row={row} />
                  </TableCell>
                  {row.status.kind === "none"
                    ? payGroup.milestones.map((m) => (
                        <TableCell
                          key={m.name}
                          className="text-muted-foreground"
                        >
                          –
                        </TableCell>
                      ))
                    : row.cells.map((cell, i) => (
                        <TableCell
                          key={i}
                          className={cn(
                            "whitespace-nowrap",
                            payGroup.milestones[i]!.name === "Pay date" &&
                              "bg-muted/50 font-medium",
                          )}
                          title={
                            cell.movedFor
                              ? `Moved from ${fmt(cell.gapAlone)} (${cell.movedFor})`
                              : undefined
                          }
                        >
                          {cell.liveDate && (
                            <span className="text-muted-foreground line-through">
                              {fmt(cell.liveDate)}
                            </span>
                          )}
                          {cell.liveDate && " → "}
                          {fmt(cell.date)}
                          {cell.movedFor && (
                            <span className="ml-1 inline-block size-1.5 rounded-full bg-sky-500 align-middle" />
                          )}
                        </TableCell>
                      ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-block size-1.5 rounded-full bg-sky-500" /> moved
        off a non-working day (hover for why) · struck-through: the Live date a
        Draft replaces · click a row for its versions
      </p>
      {openRow && (
        <aside className="rounded-md border p-4 text-sm">
          <h3 className="font-medium">{openRow.label}</h3>
          {openRow.versions.length === 0 ? (
            <p className="text-muted-foreground">No Live version yet.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {openRow.versions.map((v, i) => (
                <li key={v.version}>
                  <a className="underline" href="#">
                    Version {v.version}
                  </a>{" "}
                  {i === 0 ? "(Live)" : "(Superseded)"}, approved by{" "}
                  {v.approvedBy} on {v.approvedAt}
                </li>
              ))}
            </ul>
          )}
          {openRow.status.kind === "draft-replaces" && (
            <p className="mt-2 text-muted-foreground">
              Draft replaces version {openRow.status.version}: changed input
              Milestone set version 2 → 3.
            </p>
          )}
        </aside>
      )}
    </div>
  );
}

function Generations() {
  return (
    <ul className="flex flex-col divide-y text-sm">
      {generations.map((g) => (
        <li key={g.id} className="flex flex-col py-3">
          <span className="font-medium">{g.range}</span>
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
