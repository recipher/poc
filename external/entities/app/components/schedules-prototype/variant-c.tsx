/**
 * PROTOTYPE (#540) variant C, "Work queue": Schedules opens on what needs
 * doing (Drafts awaiting approval, Out-of-date Drafts, Live running out
 * soon), with a Pay group picker to go anywhere else. The Pay group's page
 * puts Generate inline above the grid (From, To, year chips), the grid
 * compact with a coloured stripe for Live and Draft, a moved date shown
 * with its shift (−3d), and a sticky approval bar summing the selection.
 * Generations sit in a collapsible list under the grid.
 */
import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type PayGroup,
  findPayGroup,
  fmt,
  fmtShort,
  generations,
  legalEntities,
  summary,
} from "./data";

const dayMs = 86_400_000;

export default function VariantC() {
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const found = findPayGroup(selected ?? null);
  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">
          {found ? (
            <>
              <button
                type="button"
                className="text-muted-foreground hover:underline"
                onClick={() => setSelected(undefined)}
              >
                Schedules
              </button>{" "}
              / {found.payGroup.name}
            </>
          ) : (
            "Schedules"
          )}
        </h1>
        <Select value={selected ?? ""} onValueChange={setSelected}>
          <SelectTrigger className="w-80">
            <SelectValue placeholder="Go to a pay group…" />
          </SelectTrigger>
          <SelectContent>
            {legalEntities.map((le) => (
              <SelectGroup key={le.id}>
                <SelectLabel>{le.legalName}</SelectLabel>
                {le.payGroups.map((pg) => (
                  <SelectItem key={pg.id} value={pg.id}>
                    {pg.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </header>
      {found ? (
        <PayGroupPage
          key={found.payGroup.id}
          payGroup={found.payGroup}
          legalName={found.legalEntity.legalName}
        />
      ) : (
        <Queue onOpen={setSelected} />
      )}
    </main>
  );
}

function Queue({ onOpen }: { onOpen: (id: string) => void }) {
  const all = legalEntities.flatMap((le) =>
    le.payGroups
      .filter((pg) => !pg.archived)
      .map((pg) => ({ le, pg, ...summary(pg) })),
  );
  const sections = [
    {
      title: "Drafts awaiting approval",
      items: all.filter((x) => x.drafts > 0),
      text: (x: (typeof all)[number]) =>
        `${x.drafts} drafts${x.outOfDate ? `, ${x.outOfDate} out of date` : ""}`,
    },
    {
      title: "Live schedules run out within 3 months",
      items: all.filter((x) => x.liveThrough && x.pg.id === "acme-weekly"),
      text: (x: (typeof all)[number]) => `Live to ${x.liveThrough}`,
    },
    {
      title: "Never generated",
      items: all.filter((x) => x.pg.rows.length === 0),
      text: () => "No schedules",
    },
  ];
  return (
    <div className="grid gap-6 md:grid-cols-3">
      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">
            {section.title} ({section.items.length})
          </h2>
          <ul className="flex flex-col divide-y rounded-md border">
            {section.items.map((x) => (
              <li key={x.pg.id}>
                <button
                  type="button"
                  onClick={() => onOpen(x.pg.id)}
                  className="flex w-full flex-col px-3 py-2 text-left hover:bg-muted"
                >
                  <span className="font-medium">{x.pg.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {x.le.legalName} · {section.text(x)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function PayGroupPage({
  payGroup,
  legalName,
}: {
  payGroup: PayGroup;
  legalName: string;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [from, setFrom] = useState(payGroup.rows[0]?.key ?? "");
  const [to, setTo] = useState(payGroup.rows.at(-1)?.key ?? "");
  const [showGenerations, setShowGenerations] = useState(false);
  const chosenRows = payGroup.rows.filter((row) => chosen.has(row.key));
  const outOfDate = chosenRows.filter(
    (row) => "outOfDate" in row.status && row.status.outOfDate,
  );
  const replacing = chosenRows.filter(
    (row) => row.status.kind === "draft-replaces",
  );
  return (
    <div className="flex flex-col gap-4 pb-24">
      <p className="text-sm text-muted-foreground">
        {legalName} · {payGroup.structure} · {payGroup.milestoneSet} v
        {payGroup.milestoneSetVersion}
      </p>
      {!payGroup.archived && (
        <form
          className="flex flex-wrap items-end gap-3 rounded-md border bg-muted/30 p-3 text-sm"
          onSubmit={(e) => e.preventDefault()}
        >
          <span className="self-center font-medium">Generate</span>
          {(
            [
              ["from", from, setFrom],
              ["to", to, setTo],
            ] as const
          ).map(([label, value, set]) => (
            <label key={label} className="flex items-center gap-2">
              {label}
              <select
                className="rounded-md border bg-background p-1.5"
                value={value}
                onChange={(e) => set(e.target.value)}
              >
                {payGroup.rows.map((row) => (
                  <option key={row.key} value={row.key}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <span className="flex gap-1 self-center">
            {[2026, 2027].map((year) => (
              <button
                key={year}
                type="button"
                className="rounded-full border px-2 py-0.5 text-xs hover:bg-muted"
                onClick={() => {
                  const inYear = payGroup.rows.filter(
                    (r) => r.start.getUTCFullYear() === year,
                  );
                  setFrom(inYear[0]!.key);
                  setTo(inYear.at(-1)!.key);
                }}
              >
                {year}
              </button>
            ))}
          </span>
          <Button size="sm" type="submit">
            Generate drafts
          </Button>
        </form>
      )}
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="w-1" />
            <th className="w-8 p-2" />
            <th className="p-2 font-normal">Pay period</th>
            {payGroup.milestones.map((m) => (
              <th key={m.name} className="p-2 font-normal">
                {m.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {payGroup.rows.map((row) => {
            const s = row.status;
            const draft = s.kind.startsWith("draft");
            const stale = "outOfDate" in s && s.outOfDate;
            return (
              <tr key={row.key} className="border-b">
                <td
                  className={cn(
                    "w-1 p-0",
                    s.kind === "live" && "bg-emerald-500",
                    draft && "bg-amber-400",
                    stale && "bg-red-500",
                  )}
                  title={
                    s.kind === "live"
                      ? `Live v${s.version}`
                      : s.kind === "none"
                        ? "Not generated"
                        : stale
                          ? "Draft, out of date"
                          : s.kind === "draft-replaces"
                            ? `Draft, replaces v${s.version}`
                            : "New draft"
                  }
                />
                <td className="p-2">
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
                </td>
                <td className="p-2 whitespace-nowrap">
                  <span className="font-medium">{row.label}</span>
                  {s.kind === "draft-replaces" && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      replaces v{s.version}
                    </span>
                  )}
                  {s.kind === "live" && s.version > 1 && (
                    <a href="#" className="ml-2 text-xs underline">
                      v{s.version}
                    </a>
                  )}
                </td>
                {s.kind === "none"
                  ? payGroup.milestones.map((m) => (
                      <td key={m.name} className="p-2 text-muted-foreground">
                        ·
                      </td>
                    ))
                  : row.cells.map((cell, i) => {
                      const shift = Math.round(
                        (cell.date.getTime() - cell.gapAlone.getTime()) / dayMs,
                      );
                      return (
                        <td
                          key={i}
                          className={cn(
                            "p-2 whitespace-nowrap",
                            cell.liveDate && "font-semibold text-amber-700",
                          )}
                          title={[
                            cell.movedFor &&
                              `${fmt(cell.gapAlone)} is ${cell.movedFor}`,
                            cell.liveDate && `Live: ${fmt(cell.liveDate)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        >
                          {fmt(cell.date)}
                          {shift !== 0 && (
                            <sup className="ml-0.5 text-[10px] text-sky-600">
                              {shift > 0 ? `+${shift}` : shift}d
                            </sup>
                          )}
                          {cell.liveDate && (
                            <span className="block text-[11px] font-normal text-muted-foreground">
                              was {fmtShort(cell.liveDate)}
                            </span>
                          )}
                        </td>
                      );
                    })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="flex gap-4 text-xs text-muted-foreground">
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
          <sup className="text-sky-600">−2d</sup> moved off a non-working day
        </span>
      </p>
      <button
        type="button"
        className="self-start text-sm underline"
        onClick={() => setShowGenerations(!showGenerations)}
      >
        {showGenerations ? "Hide" : "Show"} generations ({generations.length})
      </button>
      {showGenerations && (
        <ul className="flex flex-col divide-y text-sm">
          {generations.map((g) => (
            <li key={g.id} className="py-2">
              <a href="#" className="underline">
                {g.range}
              </a>{" "}
              · {g.ranBy}, {g.ranAt} · {g.drafted} drafted, {g.unchanged}{" "}
              unchanged, {g.skipped} skipped
            </li>
          ))}
        </ul>
      )}
      {chosenRows.length > 0 && (
        <div className="fixed inset-x-0 bottom-14 mx-auto flex w-fit items-center gap-3 rounded-md border bg-background px-4 py-2 text-sm shadow-md">
          {outOfDate.length > 0 ? (
            <span className="text-destructive">
              {outOfDate.map((r) => r.label).join(", ")} out of date: generate
              again first
            </span>
          ) : (
            <span>
              Approve {chosenRows.length}:{" "}
              {chosenRows.length - replacing.length} new, {replacing.length}{" "}
              replace Live
            </span>
          )}
          <Button size="sm" disabled={outOfDate.length > 0}>
            Approve
          </Button>
          <Button size="sm" variant="outline">
            Discard
          </Button>
        </div>
      )}
    </div>
  );
}
