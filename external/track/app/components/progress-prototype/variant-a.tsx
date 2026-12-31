// PROTOTYPE, never merge to main. A: every current Pay run as a row with its
// Milestones as a tracker, grouped by how much it needs a look.
import { ChevronDownIcon } from "@heroicons/react/20/solid";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { Link, useLocation } from "react-router";

import { Checkbox } from "@poc/ui/components/checkbox";
import { Label } from "@poc/ui/components/label";
import { PartyNames } from "../party-names";
import { cycleKindLabels, milestoneStateLabels } from "../../lib/pay-runs";
import {
  type Bucket,
  type ProgressData,
  type ProtoRun,
  relativeDay,
  shortDate,
  troubleOf,
} from "./model";
import { placeOf } from "./marks";

const groups: { bucket: Bucket; label: string }[] = [
  { bucket: "attention", label: "Needs attention" },
  { bucket: "under-way", label: "Under way" },
  { bucket: "soon", label: "Starting soon" },
  { bucket: "done", label: "Completed in the last 14 days" },
];

function segment(run: ProtoRun, index: number, today: string) {
  const { state, plannedDate } = run.milestones[index]!;
  if (state === "completed") return "bg-foreground";
  if (state === "skipped") return "bg-muted-foreground/50";
  if (state === "blocked" || plannedDate < today) return "bg-destructive";
  if (state === "in-progress") return "bg-foreground/40";
  return "bg-border";
}

function Row({
  run,
  today,
  showAccount,
}: {
  run: ProtoRun;
  today: string;
  showAccount: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { search } = useLocation();
  const trouble = troubleOf(run, today);
  return (
    <li className="border-b last:border-b-0">
      <div className="relative grid w-full grid-cols-[1fr_auto] items-center gap-x-6 gap-y-3 px-2 py-4 hover:bg-muted/50 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_11rem_1.25rem]">
        {/* Covers the row, under its title's link: neither may hold the other. */}
        <button
          type="button"
          aria-expanded={open}
          aria-label={`Milestones of ${run.payGroup.name}, pay date ${shortDate(run.payDate)}`}
          onClick={() => setOpen(!open)}
          className="absolute inset-0"
        />
        <span className="flex min-w-0 flex-col">
          <Link
            to={{ pathname: `/pay-runs/${run.id}`, search }}
            className="relative z-10 w-fit max-w-full truncate font-medium underline-offset-4 hover:underline"
          >
            {run.payGroup.name}
          </Link>
          <span className="truncate text-sm text-muted-foreground">
            {placeOf(run, showAccount)}
            {run.cycleKind !== "regular" &&
              ` · ${cycleKindLabels[run.cycleKind]}`}
          </span>
        </span>
        <span className="order-last col-span-2 flex min-w-0 flex-col gap-2 md:order-none md:col-span-1">
          <span className="flex gap-1" aria-hidden>
            {run.milestones.map((milestone, index) => (
              <span
                key={milestone.id}
                title={`${milestone.name}, ${shortDate(milestone.plannedDate)}: ${milestoneStateLabels[milestone.state]}`}
                className={cn(
                  "h-1.5 flex-1 rounded-full",
                  segment(run, index, today),
                )}
              />
            ))}
          </span>
          <span className="flex justify-between gap-4 text-sm">
            <span className={cn("truncate", trouble && "text-destructive")}>
              {trouble ??
                (run.next
                  ? `${run.next.state === "in-progress" ? "Now" : "Next"}: ${run.next.name}, ${relativeDay(today, run.next.plannedDate)}`
                  : "All milestones done")}
            </span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {run.closed} of {run.milestones.length}
            </span>
          </span>
          {run.next?.parties && (
            <span className="-mt-1.5 truncate text-sm text-muted-foreground">
              Parties: <PartyNames parties={run.next.parties} records={run} />
            </span>
          )}
        </span>
        <span className="flex flex-col text-right">
          <span className="font-medium">{shortDate(run.payDate)}</span>
          <span className="text-sm text-muted-foreground">
            {run.payDate < today ? "Pay date was " : "Pay date "}
            {relativeDay(today, run.payDate)}
          </span>
        </span>
        <ChevronDownIcon
          className={cn(
            "hidden size-5 text-muted-foreground md:block",
            open && "rotate-180",
          )}
        />
      </div>
      {open && (
        <div className="flex flex-col gap-4 px-2 pb-5 md:pl-[17rem]">
          <ol className="flex flex-col gap-1 text-sm">
            {run.milestones.map((milestone, index) => (
              <li
                key={milestone.id}
                className="grid grid-cols-[0.5rem_1fr_auto] items-baseline gap-x-3 md:grid-cols-[0.5rem_11rem_1fr_6rem_6rem]"
              >
                <span
                  className={cn(
                    "size-2 rounded-full",
                    segment(run, index, today),
                  )}
                />
                <span>{milestone.name}</span>
                <span className="order-last col-start-2 text-muted-foreground md:order-none md:col-start-auto">
                  {milestone.parties && (
                    <PartyNames parties={milestone.parties} records={run} />
                  )}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {shortDate(milestone.plannedDate)}
                </span>
                <span className="hidden text-muted-foreground md:block">
                  {milestoneStateLabels[milestone.state]}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}

export function VariantA({ data }: { data: ProgressData }) {
  const { today, accounts } = data;
  const [accountOnly, setAccountOnly] = useState(false);
  const involved = data.runs.filter(({ next }) =>
    next?.parties?.includes("account"),
  );
  const runs = accountOnly ? involved : data.runs;
  const count = (bucket: Bucket) =>
    data.runs.filter((run) => run.bucket === bucket).length;
  const nextPay = data.runs.find(
    (run) => run.payDate >= today && run.bucket !== "done",
  )?.payDate;
  const paid = data.runs.filter(
    (run) => run.payDate === nextPay && run.bucket !== "done",
  );
  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <p className="max-w-2xl text-xl text-balance">
        {count("attention") > 0 ? (
          <span className="text-destructive">
            {count("attention")} need{count("attention") === 1 && "s"} attention
          </span>
        ) : (
          "Nothing is blocked or overdue"
        )}
        , {count("under-way")} under way.
        {nextPay && (
          <span className="text-muted-foreground">
            {" "}
            Next pay date {shortDate(nextPay)}:{" "}
            {paid.length === 1
              ? paid[0]!.payGroup.name
              : `${paid.length} pay groups`}
            .
          </span>
        )}
      </p>
      {data.runs.some(({ next }) => next?.parties) && (
        <div className="-mt-4 flex items-center gap-2 text-sm">
          <Checkbox
            id="account-only"
            checked={accountOnly}
            onCheckedChange={(checked) => setAccountOnly(checked === true)}
          />
          <Label htmlFor="account-only">
            Account is a Party to the next milestone ({involved.length})
          </Label>
        </div>
      )}
      {groups.map(({ bucket, label }) => {
        const held = runs.filter((run) => run.bucket === bucket);
        if (held.length === 0) return null;
        return (
          <section key={bucket} aria-label={label}>
            <h2 className="border-b px-2 pb-2 text-sm font-medium">
              {label}{" "}
              <span className="font-normal text-muted-foreground">
                {held.length}
              </span>
            </h2>
            <ul>
              {held.map((run) => (
                <Row
                  key={run.id}
                  run={run}
                  today={today}
                  showAccount={accounts.length > 1}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
