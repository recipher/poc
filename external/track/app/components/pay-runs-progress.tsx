import {
  ChevronDownIcon,
  ClipboardDocumentCheckIcon,
} from "@heroicons/react/20/solid";
import { Count } from "@poc/ui/components/count";
import { Pager } from "@poc/ui/components/pager";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { Link } from "react-router";

import { searchForPage } from "../lib/list-page";
import { payRunNoun } from "../lib/nouns";
import {
  doneOf,
  type PayRunProgress,
  type PayRunsProgress,
  type ProgressMilestone,
  progressGroups,
  relativeDay,
  rowPartiesOf,
  troubleOf,
} from "../lib/pay-run-progress";
import { searchForList } from "../lib/pay-run-views";
import { cycleKindLabels, milestoneStateLabels } from "../lib/pay-runs";
import { PartiesLine } from "./parties";

function fillOf({ state, overdue }: ProgressMilestone) {
  if (state === "completed") return "bg-foreground";
  if (state === "skipped") return "bg-muted-foreground/50";
  if (state === "blocked" || overdue) return "bg-critical-mark";
  if (state === "in-progress") return "bg-foreground/40";
  return "bg-border";
}

function nextStep({ nextMilestone }: PayRunProgress, today: string) {
  if (!nextMilestone) return "All Milestones done";
  const { name, state, plannedDate } = nextMilestone;
  return `${state === "in-progress" ? "Now" : "Next"}: ${name}, ${relativeDay(today, plannedDate)}`;
}

function Milestones({
  id,
  label,
  milestones,
}: {
  id: string;
  label: string;
  milestones: ProgressMilestone[];
}) {
  return (
    <ol
      id={id}
      aria-label={label}
      className="flex flex-col gap-1 px-2 pt-1 pb-5 text-sm md:pl-[17rem]"
    >
      {milestones.map((milestone) => (
        <li
          key={milestone.id}
          className="grid grid-cols-[0.5rem_1fr_auto] items-baseline gap-x-3 md:grid-cols-[0.5rem_1fr_7rem_10rem]"
        >
          <span
            aria-hidden
            className={cn("size-2 rounded-full", fillOf(milestone))}
          />
          <span data-field>{milestone.name}</span>
          <span data-field className="text-muted-foreground tabular-nums">
            {formatDate(milestone.plannedDate)}
          </span>
          <span
            data-field
            className="col-start-2 text-muted-foreground md:col-start-auto"
          >
            {milestoneStateLabels[milestone.state]}
            {milestone.overdue && (
              <span className="text-critical-text">, Overdue</span>
            )}
          </span>
          <PartiesLine
            data-field
            className="col-span-2 col-start-2 text-muted-foreground md:col-span-3"
            parties={milestone.parties}
          />
        </li>
      ))}
    </ol>
  );
}

function Row({
  payRun,
  today,
  showAccount,
  search,
  open,
  onToggle,
}: {
  payRun: PayRunProgress;
  today: string;
  showAccount: boolean;
  search: string;
  open: boolean;
  onToggle: () => void;
}) {
  const milestonesId = useId();
  const trouble = troubleOf(payRun, today);
  const place = [
    showAccount && payRun.account?.name,
    payRun.legalEntity?.name,
    payRun.cycleKind !== "regular" && cycleKindLabels[payRun.cycleKind],
  ].filter(Boolean);
  const milestonesLabel = `Milestones of ${payRun.payGroup.name}, Pay date ${formatDate(payRun.payDate)}`;
  return (
    <li className="border-b last:border-b-0">
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 px-2 py-4 hover:bg-muted/50 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_11rem_1.25rem]">
        <div className="flex min-w-0 flex-col">
          <Link
            to={{ pathname: `/pay-runs/${payRun.id}`, search }}
            className="relative z-10 w-fit max-w-full font-medium break-words underline-offset-4 hover:underline"
          >
            {payRun.payGroup.name}
          </Link>
          <span
            data-field
            className="text-sm break-words text-muted-foreground"
          >
            {place.join(" · ")}
          </span>
        </div>
        <div className="order-last col-span-2 flex min-w-0 flex-col gap-2 md:order-none md:col-span-1">
          <div className="flex gap-1" aria-hidden>
            {payRun.milestones.map((milestone) => (
              <span
                key={milestone.id}
                className={cn("h-1.5 flex-1 rounded-full", fillOf(milestone))}
              />
            ))}
          </div>
          <div className="flex justify-between gap-4 text-sm">
            <span
              data-field
              className={cn("min-w-0", trouble && "text-critical-text")}
            >
              {trouble ?? nextStep(payRun, today)}
            </span>
            <span
              data-field
              className="shrink-0 text-muted-foreground tabular-nums"
            >
              {doneOf(payRun.milestones)} of {payRun.milestones.length}
              <span className="sr-only"> Milestones</span> done
            </span>
          </div>
          <PartiesLine
            data-field
            className="text-sm text-muted-foreground"
            parties={rowPartiesOf(payRun)}
          />
        </div>
        <div className="flex flex-col text-right">
          <span data-field className="font-medium">
            {formatDate(payRun.payDate)}
          </span>
          <span data-field className="text-sm text-muted-foreground">
            {payRun.payDate < today ? "Pay date was" : "Pay date"}{" "}
            {relativeDay(today, payRun.payDate)}
          </span>
        </div>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "hidden size-5 text-muted-foreground md:block",
            open && "rotate-180",
          )}
        />
        {/* Covers the row, under its title's link: neither may hold the other. */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? milestonesId : undefined}
          aria-label={milestonesLabel}
          onClick={onToggle}
          className="absolute inset-0 cursor-pointer rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>
      {open && (
        <Milestones
          id={milestonesId}
          label={milestonesLabel}
          milestones={payRun.milestones}
        />
      )}
    </li>
  );
}

function NextPayOf({
  nextPay: { payGroups, only },
  search,
}: {
  nextPay: NonNullable<PayRunsProgress["nextPay"]>;
  search: string;
}) {
  if (!only) return `${payGroups} Pay groups`;
  const name = [only.legalEntity, only.payGroup].filter(Boolean).join(" · ");
  if (!only.payRunId) return name;
  return (
    <Link
      to={{ pathname: `/pay-runs/${only.payRunId}`, search }}
      className="text-foreground underline underline-offset-4"
    >
      {name}
    </Link>
  );
}

function Summary({
  progress: { counts, nextPay },
  search,
}: {
  progress: PayRunsProgress;
  search: string;
}) {
  return (
    <p className="max-w-2xl text-xl text-balance">
      {counts.attention > 0 ? (
        <span className="text-critical-text">
          {counts.attention} {counts.attention === 1 ? "needs" : "need"}{" "}
          attention
        </span>
      ) : (
        "Nothing is Blocked or Overdue"
      )}
      , {counts["under-way"] || "none"} under way.
      {nextPay && (
        <span className="text-muted-foreground">
          {" "}
          Next Pay date {formatDate(nextPay.payDate)}:{" "}
          <NextPayOf nextPay={nextPay} search={search} />.
        </span>
      )}
    </p>
  );
}

function Later({ later, search }: { later: number; search: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      {later} Pay {later === 1 ? "run is" : "runs are"} planned further ahead.{" "}
      <Link
        to={{ pathname: "/pay-runs", search: searchForList(search) }}
        className="text-foreground underline underline-offset-4"
      >
        See the list
      </Link>
    </p>
  );
}

export function PayRunsProgressView({
  progress,
  narrowed,
  search,
  asked,
}: {
  progress: PayRunsProgress;
  /** What its search and filters say, while any is in use. */
  narrowed:
    | Pick<
        React.ComponentProps<typeof NoMatch>,
        "query" | "filters" | "onClear"
      >
    | undefined;
  /** The query its links keep. */
  search: string;
  /** The page on its way. */
  asked: number;
}) {
  const {
    today,
    payRuns,
    groupCounts,
    later,
    accounts,
    page,
    pages,
    size,
    total,
  } = progress;
  const matched = Object.values(progress.counts).some((count) => count > 0);
  const id = useId();
  // Held here, so a row stays open when a Nudge moves it to another group.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (payRunId: string) =>
    setOpen((held) => {
      const next = new Set(held);
      if (!next.delete(payRunId)) next.add(payRunId);
      return next;
    });
  return (
    <div className="flex max-w-5xl flex-col gap-8">
      {matched && <Summary progress={progress} search={search} />}
      {payRuns.length === 0 &&
        (narrowed ? (
          <NoMatch noun={payRunNoun} {...narrowed} />
        ) : (
          <NothingYet
            icon={ClipboardDocumentCheckIcon}
            noun={payRunNoun}
            waiting="to track now"
          />
        ))}
      {progressGroups.map((group) => {
        const held = payRuns.filter((payRun) => payRun.group === group.id);
        if (held.length === 0) return null;
        return (
          <section key={group.id} aria-labelledby={`${id}-${group.id}`}>
            <h2 className="border-b px-2 pb-2 text-sm font-medium">
              <span id={`${id}-${group.id}`}>{group.label}</span>
              <Count of={groupCounts[group.id]} />
            </h2>
            <ul>
              {held.map((payRun) => (
                <Row
                  key={payRun.id}
                  payRun={payRun}
                  today={today}
                  showAccount={accounts.length > 1}
                  search={search}
                  open={open.has(payRun.id)}
                  onToggle={() => toggle(payRun.id)}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <Pager
        page={page}
        asked={asked}
        pages={pages}
        size={size}
        total={total}
        href={(to) => `/pay-runs${searchForPage(search, to, "progress-page")}`}
        renderLink={({ href, ...props }) => (
          <Link to={href} preventScrollReset {...props} />
        )}
      />
      {later > 0 && <Later later={later} search={search} />}
    </div>
  );
}
