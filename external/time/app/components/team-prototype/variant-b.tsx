/**
 * PROTOTYPE (#660) variant B, "Inbox": deciding is the page. The requests
 * awaiting a decision are a queue down the left, soonest first, with who's
 * off now and next beneath. The request that's open fills the right as a
 * case: what's asked, what it leaves of the balance, and a strip of the
 * Worker's whole Account around those dates, so the clash is seen rather
 * than read. Deciding moves to the next. The calendar is only ever that
 * strip. Several Accounts narrow by a select and head the queue's groups.
 * Declining and cancelling need a reason; approving may carry a note.
 */
import { Button } from "@poc/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Iso,
  addDays,
  eachDay,
  weekdayOf,
} from "../my-time-prototype/model";
import {
  type TimeOff,
  accountName,
  held,
  isLive,
  workerOf,
  workers,
} from "./model";
import {
  Balances,
  BalanceEffect,
  ClashNote,
  DayCell,
  Decision,
  History,
  Legend,
  RecordForm,
  TimeOffLine,
  urgency,
  useTeam,
} from "./shared";

type Open =
  | { kind: "timeOff"; id: string }
  | { kind: "worker"; id: string }
  | { kind: "record"; workerId?: string }
  | null;

export default function VariantB() {
  const { all, today, groups, waiting } = useTeam();
  const [narrowed, setNarrow] = useState("all");
  const narrow = groups.some((group) => (group.id ?? "none") === narrowed)
    ? narrowed
    : "all";
  const [open, setOpen] = useState<Open>(null);
  const shownGroups = groups.filter(
    (group) => narrow === "all" || (group.id ?? "none") === narrow,
  );
  const inShown = (t: TimeOff) =>
    shownGroups.some((group) =>
      group.workers.some((worker) => worker.id === t.workerId),
    );
  const queue = waiting.filter(inShown);
  // With nothing chosen, the first in the queue is open.
  const current: Open =
    open ?? (queue[0] ? { kind: "timeOff", id: queue[0].id } : null);
  const selected =
    current?.kind === "timeOff"
      ? all.find((t) => t.id === current.id)
      : undefined;

  const settled = all.filter(
    (t) => inShown(t) && (t.state === "Approved" || t.state === "Recorded"),
  );
  const offNow = settled.filter(
    (t) => t.start <= today && (t.end === null || t.end >= today),
  );
  const soon = settled
    .filter((t) => t.start > today && t.start <= addDays(today, 14))
    .sort((a, b) => a.start.localeCompare(b.start));

  const row = (t: TimeOff) => (
    <li key={t.id}>
      <button
        type="button"
        onClick={() => setOpen({ kind: "timeOff", id: t.id })}
        className={cn(
          "flex w-full flex-col gap-0.5 rounded-md px-3 py-2 hover:bg-muted/60",
          selected?.id === t.id && "bg-muted",
        )}
      >
        <TimeOffLine timeOff={t} />
        {t.state === "Requested" && urgency(t, today) && (
          <span className="text-left text-xs font-medium text-amber-700 dark:text-amber-400">
            {urgency(t, today)}
          </span>
        )}
      </button>
    </li>
  );

  return (
    <main className="flex flex-1 flex-col gap-5 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Team</h1>
        <div className="flex items-center gap-2">
          {groups.length > 1 && (
            <Select value={narrow} onValueChange={setNarrow}>
              <SelectTrigger className="w-52" aria-label="Account">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Every Account</SelectItem>
                {groups.map((group) => (
                  <SelectItem
                    key={group.id ?? "none"}
                    value={group.id ?? "none"}
                  >
                    {group.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button size="sm" onClick={() => setOpen({ kind: "record" })}>
            Record time off
          </Button>
        </div>
      </header>

      <div className="flex flex-col gap-6 lg:flex-row">
        <nav className="flex flex-col gap-5 lg:w-96 lg:shrink-0">
          <section>
            <h2 className="mb-1 px-3 text-sm font-semibold">
              Awaiting a decision{" "}
              <span className="font-normal text-muted-foreground">
                {queue.length}
              </span>
            </h2>
            {queue.length === 0 && (
              <p className="px-3 text-sm text-muted-foreground">
                Nothing to decide.
              </p>
            )}
            {shownGroups.map((group) => {
              const theirs = queue.filter((t) =>
                group.workers.some((worker) => worker.id === t.workerId),
              );
              if (theirs.length === 0) return null;
              return (
                <div key={group.id ?? "none"}>
                  {shownGroups.length > 1 && (
                    <p className="px-3 pt-2 text-xs font-medium text-muted-foreground">
                      {group.name}
                    </p>
                  )}
                  <ul>{theirs.map(row)}</ul>
                </div>
              );
            })}
          </section>
          <section>
            <h2 className="mb-1 px-3 text-sm font-semibold">
              Off today{" "}
              <span className="font-normal text-muted-foreground">
                {offNow.length}
              </span>
            </h2>
            <ul>{offNow.map(row)}</ul>
          </section>
          <section>
            <h2 className="mb-1 px-3 text-sm font-semibold">
              In the next two weeks{" "}
              <span className="font-normal text-muted-foreground">
                {soon.length}
              </span>
            </h2>
            <ul>{soon.map(row)}</ul>
          </section>
        </nav>

        <section className="min-w-0 flex-1 rounded-xl border p-5">
          {selected ? (
            <Case
              key={selected.id}
              timeOff={selected}
              onWorker={() =>
                setOpen({ kind: "worker", id: selected.workerId })
              }
              // Deciding moves on to the next in the queue.
              onDone={(did) => did === "decided" && setOpen(null)}
            />
          ) : current?.kind === "worker" ? (
            <WorkerCase
              workerId={current.id}
              onOpen={(t) => setOpen({ kind: "timeOff", id: t.id })}
              onRecord={() => setOpen({ kind: "record", workerId: current.id })}
            />
          ) : current?.kind === "record" ? (
            <div className="max-w-md">
              <RecordForm
                workerId={current.workerId}
                onDone={(recorded) =>
                  setOpen(
                    recorded ? { kind: "timeOff", id: recorded.id } : null,
                  )
                }
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              All decided. Choose time off on the left to look at it.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

/** The request in full, with everything a decision weighs. */
function Case({
  timeOff,
  onWorker,
  onDone,
}: {
  timeOff: TimeOff;
  onWorker: () => void;
  onDone: (did: "decided" | "cancelled" | "corrected") => void;
}) {
  const worker = workerOf(timeOff.workerId);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onWorker}
            className="text-lg font-semibold hover:underline"
          >
            {worker.name}
          </button>
          <p className="text-sm text-muted-foreground">
            {worker.role} · {accountName(worker.accountId)} · {worker.country}
          </p>
        </div>
        <div className="w-72">
          <Decision
            key={timeOff.state}
            timeOff={timeOff}
            reason="required"
            onDone={onDone}
          />
        </div>
      </div>
      <div className="max-w-xl">
        <TimeOffLine timeOff={timeOff} showWorker={false} />
      </div>
      {isLive(timeOff) && (
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase">
              Balance
            </h3>
            <BalanceEffect timeOff={timeOff} />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase">
              Who else is off
            </h3>
            <ClashNote timeOff={timeOff} />
          </div>
        </div>
      )}
      <Strip timeOff={timeOff} />
      <div className="flex flex-col gap-1">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase">
          History
        </h3>
        <History timeOff={timeOff} />
      </div>
    </div>
  );
}

/** The Worker's Account around the request's dates, up to five weeks. */
function Strip({ timeOff }: { timeOff: TimeOff }) {
  const { all, today } = useTeam();
  const worker = workerOf(timeOff.workerId);
  const end = timeOff.end ?? today;
  // From the Monday before to the Sunday after, capped.
  const from = addDays(timeOff.start, -weekdayOf(timeOff.start) - 7);
  const lastWanted = addDays(end, 6 - weekdayOf(end) + 7);
  const to = lastWanted > addDays(from, 34) ? addDays(from, 34) : lastWanted;
  const stripDays: Iso[] = eachDay(from, to);
  const group = [
    worker,
    ...workers.filter(
      (other) => other.accountId === worker.accountId && other.id !== worker.id,
    ),
  ];
  return (
    <div className="flex flex-col gap-3 overflow-x-auto">
      <h3 className="text-xs font-semibold text-muted-foreground uppercase">
        {accountName(worker.accountId)}, around then
      </h3>
      <div
        className="grid items-center text-center text-xs"
        style={{
          gridTemplateColumns: `10rem repeat(${stripDays.length}, minmax(1.25rem, 1fr))`,
        }}
      >
        <span />
        {stripDays.map((day) => (
          <span
            key={day}
            className={cn(
              "pb-1 text-muted-foreground tabular-nums",
              weekdayOf(day) > 4 && "opacity-50",
              day === today && "font-semibold text-primary",
            )}
          >
            {Number(day.slice(8))}
          </span>
        ))}
        {group.map((member) => {
          const holders = held(member.id, all, today);
          return (
            <div key={member.id} className="contents">
              <span
                className={cn(
                  "truncate pr-2 text-left text-sm",
                  member.id === worker.id && "font-semibold",
                )}
              >
                {member.name}
              </span>
              {stripDays.map((day) => (
                <DayCell
                  key={day}
                  worker={member}
                  day={day}
                  holders={holders}
                  today={today}
                  selectedId={timeOff.id}
                  className={cn(
                    "border-b",
                    member.id !== worker.id &&
                      (day < timeOff.start || day > end) &&
                      "opacity-50",
                  )}
                />
              ))}
            </div>
          );
        })}
      </div>
      <Legend />
    </div>
  );
}

function WorkerCase({
  workerId,
  onOpen,
  onRecord,
}: {
  workerId: string;
  onOpen: (t: TimeOff) => void;
  onRecord: () => void;
}) {
  const { all } = useTeam();
  const worker = workerOf(workerId);
  const theirs = all
    .filter((t) => t.workerId === workerId)
    .sort((a, b) => b.start.localeCompare(a.start));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold">{worker.name}</p>
          <p className="text-sm text-muted-foreground">
            {worker.role} · {accountName(worker.accountId)} · {worker.country} ·
            leave year 1 Jan – 31 Dec 2026
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={onRecord}>
          Record time off for {worker.name.split(" ")[0]}
        </Button>
      </div>
      <Balances workerId={workerId} />
      <ul className="flex max-w-xl flex-col divide-y border-t">
        {theirs.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onOpen(t)}
              className="flex w-full py-2 hover:bg-muted/50"
            >
              <TimeOffLine timeOff={t} showWorker={false} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
