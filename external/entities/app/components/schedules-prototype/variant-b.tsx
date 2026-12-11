/**
 * PROTOTYPE (#540) variant B, "Overview table": Schedules opens on one
 * full-width table of every Pay group (Legal Entity, frequency, how far its
 * Live Schedules run, Drafts waiting, Out of date). A Pay group opens full
 * width with a breadcrumb back. Generate is a side sheet, a year first and a
 * custom range second, landing on the Generation's result. The grid stacks
 * a replacing Draft under the Live Schedule it replaces, changed dates
 * highlighted; a moved date is italic with ↷; a Show toggle picks Live,
 * Drafts or both.
 */
import { ArrowUturnRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@poc/ui/components/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@poc/ui/components/table";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";

import {
  type Cell,
  type PayGroup,
  findPayGroup,
  fmt,
  generations,
  legalEntities,
  summary,
} from "./data";

export default function VariantB() {
  const [selected, setSelected] = useState<string | null>(null);
  const found = findPayGroup(selected);
  if (found) {
    return (
      <main className="flex flex-1 flex-col gap-4 p-6">
        <nav className="text-sm text-muted-foreground">
          <button
            type="button"
            className="underline"
            onClick={() => setSelected(null)}
          >
            Schedules
          </button>{" "}
          / {found.legalEntity.legalName} / {found.payGroup.name}
        </nav>
        <PayGroupPage payGroup={found.payGroup} />
      </main>
    );
  }
  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Schedules</h1>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Legal Entity</TableHead>
              <TableHead>Pay group</TableHead>
              <TableHead>Pay frequency and rule</TableHead>
              <TableHead>Live to</TableHead>
              <TableHead>Drafts</TableHead>
              <TableHead>Last generated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {legalEntities.flatMap((legalEntity) =>
              legalEntity.payGroups.map((payGroup, i) => {
                const { liveThrough, drafts, outOfDate } = summary(payGroup);
                return (
                  <TableRow
                    key={payGroup.id}
                    className={cn(
                      "cursor-pointer",
                      payGroup.archived && "text-muted-foreground",
                    )}
                    onClick={() => setSelected(payGroup.id)}
                  >
                    <TableCell>
                      {i === 0 && (
                        <span className="flex flex-col">
                          <span className="font-medium">
                            {legalEntity.legalName}
                          </span>
                          <CountryWithFlag country={legalEntity.country} />
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="font-medium underline-offset-4 hover:underline">
                      {payGroup.name}
                      {payGroup.archived && " (archived)"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {payGroup.structure}
                    </TableCell>
                    <TableCell>{liveThrough ?? "–"}</TableCell>
                    <TableCell>
                      {drafts > 0 ? (
                        <span>
                          {drafts} awaiting approval
                          {outOfDate > 0 && (
                            <span className="text-destructive">
                              {" "}
                              ({outOfDate} out of date)
                            </span>
                          )}
                        </span>
                      ) : (
                        "–"
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {payGroup.rows.length > 0 ? "10 Dec 2026" : "Never"}
                    </TableCell>
                  </TableRow>
                );
              }),
            )}
          </TableBody>
        </Table>
      </div>
    </main>
  );
}

function PayGroupPage({ payGroup }: { payGroup: PayGroup }) {
  const [show, setShow] = useState<"both" | "live" | "drafts">("both");
  const [sheet, setSheet] = useState(false);
  const [result, setResult] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  if (result) {
    return <GenerationResult onBack={() => setResult(false)} />;
  }
  const rows = payGroup.rows.filter((row) =>
    show === "live"
      ? row.status.kind === "live" || row.status.kind === "draft-replaces"
      : show === "drafts"
        ? row.status.kind.startsWith("draft")
        : true,
  );
  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{payGroup.name}</h1>
          <p className="text-sm text-muted-foreground">
            {payGroup.structure} · {payGroup.milestoneSet} v
            {payGroup.milestoneSetVersion}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setResult(true)}>
            Past generations ({generations.length})
          </Button>
          {!payGroup.archived && (
            <Button size="sm" onClick={() => setSheet(true)}>
              Generate…
            </Button>
          )}
        </div>
      </header>
      <div className="flex items-center justify-between gap-4">
        <div className="flex rounded-md border p-0.5 text-sm">
          {(["both", "live", "drafts"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setShow(s)}
              className={cn(
                "rounded px-3 py-1 capitalize",
                show === s && "bg-muted font-medium",
              )}
            >
              {s === "both" ? "Live and drafts" : s}
            </button>
          ))}
        </div>
        {chosen.size > 0 && (
          <div className="flex items-center gap-2 text-sm">
            {chosen.size} chosen
            <Button size="sm">Approve…</Button>
            <Button size="sm" variant="outline">
              Discard
            </Button>
          </div>
        )}
      </div>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead>Pay period</TableHead>
              <TableHead />
              {payGroup.milestones.map((m) => (
                <TableHead key={m.name}>
                  <span className="flex flex-col">
                    {m.name}
                    <span className="text-xs font-normal text-muted-foreground">
                      {m.parties}
                    </span>
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const lines: {
                kind: "live" | "draft";
                label: string;
                cells: Cell[];
              }[] = [];
              const s = row.status;
              if (s.kind === "live" && show !== "drafts")
                lines.push({
                  kind: "live",
                  label: `Live v${s.version}`,
                  cells: row.cells,
                });
              if (s.kind === "draft-replaces") {
                if (show !== "drafts")
                  lines.push({
                    kind: "live",
                    label: `Live v${s.version}`,
                    cells: row.live!,
                  });
                if (show !== "live")
                  lines.push({
                    kind: "draft",
                    label: s.outOfDate ? "Draft, out of date" : "Draft",
                    cells: row.cells,
                  });
              }
              if (s.kind === "draft-new" && show !== "live")
                lines.push({
                  kind: "draft",
                  label: s.outOfDate ? "New draft, out of date" : "New draft",
                  cells: row.cells,
                });
              if (s.kind === "none")
                return (
                  <TableRow key={row.key}>
                    <TableCell />
                    <TableCell className="font-medium">{row.label}</TableCell>
                    <TableCell
                      colSpan={payGroup.milestones.length + 1}
                      className="text-muted-foreground"
                    >
                      Not generated
                    </TableCell>
                  </TableRow>
                );
              return (
                <Fragment key={row.key}>
                  {lines.map((line, li) => (
                    <TableRow
                      key={line.kind}
                      className={cn(
                        li > 0 && "border-t-0",
                        line.kind === "draft" && "bg-amber-50/70",
                      )}
                    >
                      <TableCell>
                        {line.kind === "draft" && (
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
                        {li === 0 && row.label}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-xs whitespace-nowrap",
                          line.label.includes("out of date")
                            ? "text-destructive"
                            : "text-muted-foreground",
                        )}
                      >
                        {line.label}
                        {line.kind === "live" && row.versions.length > 1 && (
                          <a href="#" className="ml-1 underline">
                            +{row.versions.length - 1} earlier
                          </a>
                        )}
                      </TableCell>
                      {line.cells.map((cell, i) => (
                        <TableCell
                          key={i}
                          className={cn(
                            "whitespace-nowrap",
                            line.kind === "draft" &&
                              cell.liveDate &&
                              "bg-amber-200/70 font-medium",
                            cell.movedFor && "italic",
                          )}
                          title={
                            cell.movedFor
                              ? `Its gap alone: ${fmt(cell.gapAlone)}, a non-working day (${cell.movedFor})`
                              : undefined
                          }
                        >
                          {fmt(cell.date)}
                          {cell.movedFor && (
                            <ArrowUturnRightIcon className="ml-1 inline size-3 text-muted-foreground" />
                          )}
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
      <GenerateSheet
        open={sheet}
        onOpenChange={setSheet}
        onGenerate={() => {
          setSheet(false);
          setResult(true);
        }}
      />
    </div>
  );
}

function GenerateSheet({
  open,
  onOpenChange,
  onGenerate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGenerate: () => void;
}) {
  const [mode, setMode] = useState<"year" | "range">("year");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Generate schedules</SheetTitle>
          <SheetDescription>
            Drafts for the pay periods you choose. Nothing goes Live until it’s
            approved.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={mode === "year"}
              onChange={() => setMode("year")}
            />
            A year’s pay periods
          </label>
          {mode === "year" && (
            <div className="flex gap-2 pl-6">
              <Button size="sm" variant="outline">
                Rest of 2026 (1)
              </Button>
              <Button size="sm">2027 (12)</Button>
            </div>
          )}
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={mode === "range"}
              onChange={() => setMode("range")}
            />
            A range of pay periods
          </label>
          {mode === "range" && (
            <div className="grid grid-cols-2 gap-2 pl-6">
              <select className="rounded-md border p-2">
                <option>Dec 2026</option>
                <option>Jan 2027</option>
              </select>
              <select className="rounded-md border p-2">
                <option>Dec 2027</option>
                <option>Nov 2027</option>
              </select>
            </div>
          )}
        </div>
        <SheetFooter>
          <Button onClick={onGenerate}>Generate</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function GenerationResult({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <button
        type="button"
        className="self-start text-sm underline"
        onClick={onBack}
      >
        ← Back to the grid
      </button>
      <h2 className="text-xl font-semibold">
        Generated Jan 2027 – Dec 2027, just now
      </h2>
      <section className="flex flex-col gap-1 text-sm">
        <h3 className="font-medium">7 drafted</h3>
        <p className="text-muted-foreground">
          Mar 2027 (replaces v1), Apr 2027 (replaces v1), May–Aug 2027 (new) ·{" "}
          <a href="#" className="underline">
            Approve these…
          </a>
        </p>
        <h3 className="mt-2 font-medium">2 unchanged</h3>
        <p className="text-muted-foreground">
          Jan 2027 and Feb 2027 match Live.
        </p>
        <h3 className="mt-2 font-medium">4 skipped</h3>
        <p className="text-muted-foreground">
          Sep 2027 – Dec 2027: no Holidays held for GB 2028 (needed by the RTI
          filed Milestone of Dec 2027) …
        </p>
      </section>
      <h3 className="mt-4 font-medium">Past generations</h3>
      <ul className="flex flex-col divide-y text-sm">
        {generations.map((g) => (
          <li key={g.id} className="py-2">
            {g.ranAt} · {g.ranBy} · {g.range} · {g.drafted} drafted,{" "}
            {g.unchanged} unchanged, {g.skipped} skipped
          </li>
        ))}
      </ul>
    </div>
  );
}
