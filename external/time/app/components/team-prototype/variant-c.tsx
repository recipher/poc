/**
 * PROTOTYPE (#660) variant C, "People": the team is a list of Workers, as
 * Time's Worker list is today, each saying whether they're off and whether
 * something of theirs awaits a decision. A Worker's page beside it is their
 * My time as their Approver has it: balances, what awaits a decision with
 * Approve and Decline on the card, and their year, where clicking time off
 * opens it and clicking a day records for them, in a dialog. There's no team calendar:
 * a clash is told in words on the request. With nobody chosen, the page is
 * this week, day by day. Several Accounts narrow by the search and group the
 * list. A reason is optional on declining and cancelling.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { Dialog, DialogContent, DialogTitle } from "@poc/ui/components/dialog";
import { Input } from "@poc/ui/components/input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Iso,
  addDays,
  eachDay,
  fmtDay,
  fmtMonth,
  typeOf,
  weekdayOf,
  yearOf,
} from "../my-time-prototype/model";
import { StateBadge, TypeDot } from "../my-time-prototype/shared";
import {
  type Worker,
  accountName,
  dayKind,
  held,
  isLive,
  workerOf,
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

export default function VariantC() {
  const { all, today, team, groups, waiting } = useTeam();
  const [q, setQ] = useState("");
  const [toDecide, setToDecide] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const workerId = team.some((worker) => worker.id === chosen) ? chosen : null;
  const matches = (worker: Worker) =>
    `${worker.name} ${worker.role} ${accountName(worker.accountId)}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()) &&
    (!toDecide || waiting.some((t) => t.workerId === worker.id));

  return (
    <main className="flex min-h-svh flex-1 flex-col gap-6 p-6 md:flex-row">
      <nav className="flex flex-col gap-3 md:w-80 md:shrink-0 md:border-r md:pr-6">
        <h1 className="text-2xl font-semibold">
          <button type="button" onClick={() => setChosen(null)}>
            Team
          </button>
        </h1>
        <Input
          type="search"
          placeholder={
            groups.length > 1 ? "Search by name, role or account" : "Search"
          }
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={toDecide}
            onChange={(event) => setToDecide(event.target.checked)}
          />
          Only with something to decide ({waiting.length})
        </label>
        {groups.map((group) => {
          const shown = group.workers.filter(matches);
          if (shown.length === 0) return null;
          return (
            <div key={group.id ?? "none"}>
              {groups.length > 1 && (
                <p className="px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground">
                  {group.name}
                </p>
              )}
              <ul>
                {shown.map((worker) => {
                  const holders = held(worker.id, all, today);
                  const off =
                    holders.get(`${today}:am`) ?? holders.get(`${today}:pm`);
                  const pending = waiting.filter(
                    (t) => t.workerId === worker.id,
                  ).length;
                  return (
                    <li key={worker.id}>
                      <button
                        type="button"
                        onClick={() => setChosen(worker.id)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-muted/60",
                          workerId === worker.id && "bg-muted",
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {worker.name}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {worker.role} · {worker.country}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
                          {off && off.state !== "Requested" && (
                            <span className="flex items-center gap-1">
                              <TypeDot typeId={off.typeId} className="size-2" />
                              Off today
                            </span>
                          )}
                          {pending > 0 && (
                            <span className="rounded-full bg-amber-500 px-1.5 text-white">
                              {pending} to decide
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <section className="min-w-0 flex-1">
        {workerId ? (
          <WorkerPage
            key={workerId}
            workerId={workerId}
            onBack={() => setChosen(null)}
          />
        ) : (
          <ThisWeek onWorker={setChosen} />
        )}
      </section>
    </main>
  );
}

/** With nobody chosen: who's off each day this week and next. */
function ThisWeek({ onWorker }: { onWorker: (id: string) => void }) {
  const { all, today, team, waiting } = useTeam();
  const monday = addDays(today, -weekdayOf(today));
  const week = (from: Iso) =>
    eachDay(from, addDays(from, 4)).map((day) => {
      const off = team.flatMap((worker) => {
        if (dayKind(worker, day).kind !== "working") return [];
        const holders = held(worker.id, all, today);
        const am = holders.get(`${day}:am`);
        const pm = holders.get(`${day}:pm`);
        const t = am ?? pm;
        return t
          ? [{ worker, t, half: am && pm ? "" : am ? " am" : " pm" }]
          : [];
      });
      return (
        <div key={day} className="flex min-w-0 flex-col gap-1.5">
          <p
            className={cn(
              "border-b pb-1 text-sm font-medium",
              day === today && "border-primary text-primary",
            )}
          >
            {fmtDay(day)}
          </p>
          {off.length === 0 && (
            <p className="text-xs text-muted-foreground">Everyone’s in</p>
          )}
          {off.map(({ worker, t, half }) => (
            <button
              key={worker.id}
              type="button"
              onClick={() => onWorker(worker.id)}
              className={cn(
                "flex items-center gap-1.5 truncate text-left text-xs hover:underline",
                t.state === "Requested" && "text-muted-foreground italic",
              )}
              title={`${typeOf(t.typeId).name} (${t.state})`}
            >
              <TypeDot typeId={t.typeId} className="size-2" />
              <span className="truncate">
                {worker.name}
                {half}
                {t.state === "Requested" && " ?"}
              </span>
            </button>
          ))}
        </div>
      );
    });
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="mb-3 font-semibold">This week</h2>
        <div className="grid grid-cols-5 gap-4">{week(monday)}</div>
      </div>
      <div>
        <h2 className="mb-3 font-semibold">Next week</h2>
        <div className="grid grid-cols-5 gap-4">{week(addDays(monday, 7))}</div>
      </div>
      <p className="text-sm text-muted-foreground">
        {waiting.length > 0
          ? `${waiting.length} awaiting a decision: tick “Only with something to decide” to find them.`
          : "Nothing awaits a decision."}{" "}
        Italic with a “?” is Requested.
      </p>
      <Legend />
    </div>
  );
}

function WorkerPage({
  workerId,
  onBack,
}: {
  workerId: string;
  onBack: () => void;
}) {
  const { all, today, waiting } = useTeam();
  const worker = workerOf(workerId);
  const holders = held(workerId, all, today);
  const [openId, setOpenId] = useState<string | null>(null);
  const [year, setYear] = useState(yearOf(today));
  const [range, setRange] = useState<{ start: Iso; end: Iso | null } | null>(
    null,
  );
  const theirs = all.filter((t) => t.workerId === workerId);
  const pending = waiting.filter((t) => t.workerId === workerId);
  const open = theirs.find((t) => t.id === openId && t.state !== "Requested");
  const closed = theirs.filter((t) => !isLive(t));

  const clickDay = (day: Iso) => {
    const holder = holders.get(`${day}:am`) ?? holders.get(`${day}:pm`);
    if (holder) {
      setOpenId(holder.id);
      setRange(null);
    } else {
      setOpenId(null);
      // The dialog covers the calendar: its own dates stretch the day clicked.
      setRange({ start: day, end: day });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-1 text-lg font-semibold">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Back to the team"
              className="-ml-2"
              onClick={onBack}
            >
              <ArrowLeftIcon className="size-5" />
            </Button>
            {worker.name}
          </h2>
          <p className="text-sm text-muted-foreground">
            {worker.role} · {accountName(worker.accountId)} · {worker.country} ·
            leave year 1 Jan – 31 Dec {year}
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setOpenId(null);
            setRange({ start: today, end: today });
          }}
        >
          Record time off
        </Button>
      </header>

      <Balances workerId={workerId} year={year} />

      {pending.map((t) => (
        <div
          key={t.id}
          className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/5 p-4"
        >
          <TimeOffLine timeOff={t} showWorker={false} />
          {urgency(t, today) && (
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {urgency(t, today)}
            </p>
          )}
          <BalanceEffect timeOff={t} />
          <ClashNote timeOff={t} />
          <Decision timeOff={t} reason="optional" />
        </div>
      ))}

      {open && (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <TimeOffLine timeOff={open} showWorker={false} />
          <History timeOff={open} />
          <Decision
            key={open.id + open.state}
            timeOff={open}
            reason="optional"
            onDone={() => setOpenId(null)}
          />
        </div>
      )}
      <Dialog open={range !== null} onOpenChange={() => setRange(null)}>
        <DialogContent>
          <DialogTitle className="sr-only">Record time off</DialogTitle>
          {range && (
            <RecordForm
              workerId={workerId}
              start={range.start}
              end={range.end ?? range.start}
              onDone={(recorded) => {
                setRange(null);
                if (recorded) setOpenId(recorded.id);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <div className="-mb-2 flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous year"
          onClick={() => setYear(year - 1)}
        >
          <ChevronLeftIcon />
        </Button>
        <span className="w-12 text-center font-medium tabular-nums">
          {year}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next year"
          onClick={() => setYear(year + 1)}
        >
          <ChevronRightIcon />
        </Button>
        {year !== yearOf(today) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setYear(yearOf(today))}
          >
            This year
          </Button>
        )}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-6 gap-y-4">
        {Array.from({ length: 12 }, (_, month) => {
          const pad = (n: number) => String(n).padStart(2, "0");
          const first = `${year}-${pad(month + 1)}-01`;
          const last = addDays(
            month === 11 ? `${year + 1}-01-01` : `${year}-${pad(month + 2)}-01`,
            -1,
          );
          return (
            <div key={month}>
              <h3 className="mb-1 text-sm font-medium">{fmtMonth(first)}</h3>
              <div className="grid grid-cols-7 gap-px text-center">
                {Array.from({ length: weekdayOf(first) }, (_, index) => (
                  <span key={index} />
                ))}
                {eachDay(first, last).map((day) => (
                  <DayCell
                    key={day}
                    worker={worker}
                    day={day}
                    holders={holders}
                    today={today}
                    showNumber
                    selectedId={open?.id}
                    highlight={
                      range !== null &&
                      day >= range.start &&
                      day <= (range.end ?? range.start)
                    }
                    onClick={() => clickDay(day)}
                    className="h-7"
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <Legend />

      {closed.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-medium">Declined and cancelled</h3>
          <ul className="flex max-w-xl flex-col divide-y">
            {closed.map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
                <TypeDot typeId={t.typeId} />
                <span className="flex-1 text-muted-foreground">
                  {typeOf(t.typeId).name}, {fmtDay(t.start)}:{" "}
                  {t.history.at(-1)!.what} by {t.history.at(-1)!.by}
                </span>
                <StateBadge state={t.state} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
