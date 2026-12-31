// PROTOTYPE, never merge to main. B: Pay groups down, days across, so what
// falls together and what has slipped behind today shows by position.
import { cn } from "@poc/ui/lib/utils";
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";

import { cycleKindLabels, milestoneStateLabels } from "../../lib/pay-runs";
import {
  addDays,
  daysBetween,
  type ProgressData,
  type ProtoRun,
  shortDate,
  troubleOf,
} from "./model";
import { markOf } from "./marks";

const dayWidth = 34;
const labelWidth = 220;
const before = 14;
const after = 35;

export function VariantB({ data }: { data: ProgressData }) {
  const { runs, today, accounts } = data;
  const scroller = useRef<HTMLDivElement>(null);
  const start = addDays(today, -before);
  const days = Array.from({ length: before + after + 1 }, (_, index) =>
    addDays(start, index),
  );
  const x = (iso: string) => daysBetween(start, iso) * dayWidth;
  useEffect(() => {
    scroller.current?.scrollTo({ left: (before - 6) * dayWidth });
  }, []);

  // One line a Pay group, holding each of its current Pay runs.
  const entities = new Map<string, Map<string, ProtoRun[]>>();
  for (const run of runs) {
    const entity = [
      accounts.length > 1 && run.account?.name,
      run.legalEntity?.name ?? "Not known",
    ]
      .filter(Boolean)
      .join(" · ");
    const groups = entities.get(entity) ?? new Map<string, ProtoRun[]>();
    entities.set(entity, groups);
    groups.set(run.payGroup.id, [...(groups.get(run.payGroup.id) ?? []), run]);
  }
  const width = labelWidth + days.length * dayWidth;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
        {(
          [
            ["Completed", "border-foreground bg-foreground"],
            ["In progress", "border-foreground bg-background"],
            ["Pending", "border-muted-foreground/40 bg-background"],
            ["Overdue", "border-destructive bg-background"],
            ["Blocked", "border-destructive bg-destructive"],
          ] as const
        ).map(([label, mark]) => (
          <span key={label} className="flex items-center gap-2">
            <span className={cn("size-3 rounded-full border-2", mark)} />
            {label}
          </span>
        ))}
        <span className="flex items-center gap-2">
          <span className="size-3 rotate-45 border-2 border-muted-foreground/60" />
          Pay date
        </span>
      </div>
      <div
        ref={scroller}
        className="overflow-x-auto rounded-lg border"
        tabIndex={0}
        role="region"
        aria-label="Pay runs by day"
      >
        <div className="relative" style={{ width }}>
          <div
            aria-hidden
            className="absolute inset-y-0"
            style={{ left: labelWidth }}
          >
            {days.map((iso, index) => {
              const weekday = new Date(iso).getUTCDay();
              return (
                <span
                  key={iso}
                  className={cn(
                    "absolute inset-y-0",
                    (weekday === 0 || weekday === 6) && "bg-muted/60",
                    iso === today && "bg-foreground/10",
                  )}
                  style={{ left: index * dayWidth, width: dayWidth }}
                />
              );
            })}
          </div>
          <div className="relative flex border-b text-xs text-muted-foreground">
            <span
              className="sticky left-0 z-20 shrink-0 border-r bg-background"
              style={{ width: labelWidth }}
            />
            {days.map((iso, index) => {
              const date = new Date(iso);
              const month =
                index === 0 || date.getUTCDate() === 1
                  ? date.toLocaleString("en-GB", {
                      month: "short",
                      timeZone: "UTC",
                    })
                  : "";
              return (
                <span
                  key={iso}
                  className={cn(
                    "flex h-12 shrink-0 flex-col items-center justify-end pb-1.5 tabular-nums",
                    iso === today && "font-semibold text-foreground",
                  )}
                  style={{ width: dayWidth }}
                >
                  <span>{iso === today ? "Today" : month}</span>
                  <span>{date.getUTCDate()}</span>
                </span>
              );
            })}
          </div>
          {[...entities].map(([entity, groups]) => (
            <section key={entity} aria-label={entity} className="relative">
              <h2 className="border-b bg-muted text-sm font-medium">
                <span className="sticky left-0 inline-block px-3 py-1.5">
                  {entity}
                </span>
              </h2>
              {[...groups.values()].map((held) => (
                <div
                  key={held[0]!.payGroup.id}
                  className="flex h-14 border-b last:border-b-0"
                >
                  <span
                    className="sticky left-0 z-20 flex shrink-0 flex-col justify-center border-r bg-background px-3 text-sm"
                    style={{ width: labelWidth }}
                  >
                    <span className="truncate font-medium">
                      {held[0]!.payGroup.name}
                    </span>
                    <Caption held={held} today={today} />
                  </span>
                  <span className="relative flex-1 overflow-hidden">
                    {held.map((run) => (
                      <Lane key={run.id} run={run} today={today} x={x} />
                    ))}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function Caption({ held, today }: { held: ProtoRun[]; today: string }) {
  const trouble = held.map((run) => troubleOf(run, today)).find(Boolean);
  const run = held.find(({ next }) => next);
  return (
    <span
      title={trouble ?? undefined}
      className={cn(
        "truncate text-xs text-muted-foreground",
        trouble && "text-destructive",
      )}
    >
      {trouble ?? (run?.next ? `Next: ${run.next.name}` : "Completed")}
    </span>
  );
}

function Lane({
  run,
  today,
  x,
}: {
  run: ProtoRun;
  today: string;
  x: (iso: string) => number;
}) {
  const { search } = useLocation();
  const dates = run.milestones.map(({ plannedDate }) => plannedDate).sort();
  const left = x(dates[0]!) + dayWidth / 2;
  const right = x(dates.at(-1)!) + dayWidth / 2;
  // Those planned on one day share its column.
  const byDay = [...new Set(dates)].map(
    (iso) =>
      [iso, run.milestones.filter((each) => each.plannedDate === iso)] as const,
  );
  return (
    <Link
      to={{ pathname: `/pay-runs/${run.id}`, search }}
      aria-label={`${run.payGroup.name}, ${cycleKindLabels[run.cycleKind]}, pay date ${shortDate(run.payDate)}, ${run.closed} of ${run.milestones.length} milestones done`}
      className="group"
    >
      <span
        className="absolute top-1/2 h-7 -translate-y-1/2 rounded-full border bg-background group-hover:border-foreground"
        style={{ left: left - 14, width: right - left + 28 }}
      />
      {byDay.map(([iso, held]) => (
        <span
          key={iso}
          className="absolute top-1/2 flex -translate-1/2 gap-0.5"
          style={{ left: x(iso) + dayWidth / 2 }}
        >
          {held.map((milestone) => (
            <span
              key={milestone.id}
              title={`${milestone.name}, ${shortDate(iso)}: ${milestoneStateLabels[milestone.state]}`}
              className={cn(
                "size-3 border-2",
                milestone.side === "pay-date" ? "rotate-45" : "rounded-full",
                markOf(milestone, today),
              )}
            />
          ))}
        </span>
      ))}
    </Link>
  );
}
