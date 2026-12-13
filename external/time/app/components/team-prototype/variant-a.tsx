/**
 * PROTOTYPE (#660) variant A, "Timeline": the month is the page, a row for
 * each Worker and a column for each day, so a clash is a column with colour
 * in several rows, and the foot of the grid counts who's off. The panel
 * beside it is My time's: the requests awaiting a decision until something
 * is clicked, then that time off, that Worker, or a record being made.
 * Recording starts on the grid: click a first and a last day in a Worker's
 * row. Several Accounts narrow by chips and group the rows. A reason is
 * optional on declining and cancelling.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";

import {
  type Iso,
  addDays,
  eachDay,
  fmtFull,
  fmtMonth,
  weekdayOf,
} from "../my-time-prototype/model";
import { type TimeOff, held, isLive, offOn, workerOf } from "./model";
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

type Selection =
  | { kind: "none" }
  | { kind: "timeOff"; id: string }
  | { kind: "worker"; id: string }
  | { kind: "range"; workerId: string; start: Iso; end: Iso | null }
  | { kind: "record" };

const monthOf = (iso: Iso) => `${iso.slice(0, 7)}-01`;
const shiftMonth = (first: Iso, by: number) =>
  monthOf(addDays(first, by > 0 ? 32 : -1));

export default function VariantA() {
  const { all, today, team, groups, waiting } = useTeam();
  const [month, setMonth] = useState(monthOf(today));
  const [narrowed, setNarrow] = useState<string | null | "all">("all");
  // Another viewer may not have the Account that was narrowed to.
  const narrow = groups.some((group) => group.id === narrowed)
    ? narrowed
    : "all";
  const [selection, setSelection] = useState<Selection>({ kind: "none" });
  const monthDays = eachDay(month, addDays(shiftMonth(month, 1), -1));
  const shownGroups = groups.filter(
    (group) => narrow === "all" || group.id === narrow,
  );
  const shown = shownGroups.flatMap((group) => group.workers);
  const selected =
    selection.kind === "timeOff"
      ? all.find((t) => t.id === selection.id)
      : undefined;

  const open = (t: TimeOff) => {
    setSelection({ kind: "timeOff", id: t.id });
    setMonth(monthOf(t.start));
  };
  const clickDay = (workerId: string, day: Iso, holder?: TimeOff) => {
    if (holder) {
      setSelection({ kind: "timeOff", id: holder.id });
    } else if (
      selection.kind === "range" &&
      selection.workerId === workerId &&
      selection.end === null
    ) {
      setSelection(
        day < selection.start
          ? { ...selection, start: day, end: selection.start }
          : { ...selection, end: day },
      );
    } else {
      setSelection({ kind: "range", workerId, start: day, end: null });
    }
  };

  return (
    <main className="flex flex-1 flex-col gap-5 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Team</h1>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous month"
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="w-32 text-center font-medium">
            {fmtMonth(month)} {month.slice(0, 4)}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next month"
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <ChevronRightIcon />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setMonth(monthOf(today))}
          >
            Today
          </Button>
          <Button size="sm" onClick={() => setSelection({ kind: "record" })}>
            Record time off
          </Button>
        </div>
      </header>

      {groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Accounts">
          {[
            { id: "all" as const, name: "Everyone", workers: team },
            ...groups,
          ].map((group) => {
            const count = waiting.filter((t) =>
              group.workers.some((worker) => worker.id === t.workerId),
            ).length;
            return (
              <button
                key={group.id ?? "none"}
                type="button"
                onClick={() => setNarrow(group.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm",
                  narrow === group.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "hover:bg-muted",
                )}
              >
                {group.name}
                <span className="opacity-70"> {group.workers.length}</span>
                {count > 0 && (
                  <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 text-xs text-white">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-6 xl:flex-row">
        <section className="min-w-0 flex-1 overflow-x-auto">
          <div
            className="grid items-center text-center text-xs"
            style={{
              gridTemplateColumns: `11rem repeat(${monthDays.length}, minmax(1.5rem, 1fr))`,
            }}
          >
            <span />
            {monthDays.map((day) => (
              <span
                key={day}
                className={cn(
                  "flex flex-col pb-1 text-muted-foreground",
                  weekdayOf(day) > 4 && "opacity-50",
                  day === today && "font-semibold text-primary",
                )}
              >
                <span>{"MTWTFSS"[weekdayOf(day)]}</span>
                <span className="tabular-nums">{Number(day.slice(8))}</span>
              </span>
            ))}
            {shownGroups.map((group) => (
              <Fragment key={group.id ?? "none"}>
                {shownGroups.length > 1 && (
                  <span className="col-span-full border-b pt-3 pb-1 text-left text-xs font-medium text-muted-foreground">
                    {group.name}
                  </span>
                )}
                {group.workers.map((worker) => {
                  const holders = held(worker.id, all, today);
                  const pending = waiting.filter(
                    (t) => t.workerId === worker.id,
                  ).length;
                  return (
                    <Fragment key={worker.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setSelection({ kind: "worker", id: worker.id })
                        }
                        className={cn(
                          "flex h-8 items-center gap-1.5 truncate border-b pr-2 text-left text-sm hover:underline",
                          selection.kind === "worker" &&
                            selection.id === worker.id &&
                            "font-semibold",
                        )}
                      >
                        <span className="truncate">{worker.name}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {worker.country}
                        </span>
                        {pending > 0 && (
                          <span
                            className="size-2 shrink-0 rounded-full bg-amber-500"
                            title={`${pending} awaiting a decision`}
                          />
                        )}
                      </button>
                      {monthDays.map((day) => (
                        <DayCell
                          key={day}
                          worker={worker}
                          day={day}
                          holders={holders}
                          today={today}
                          selectedId={selected?.id}
                          highlight={
                            selection.kind === "range" &&
                            selection.workerId === worker.id &&
                            day >= selection.start &&
                            day <= (selection.end ?? selection.start)
                          }
                          onClick={() =>
                            clickDay(
                              worker.id,
                              day,
                              holders.get(`${day}:am`) ??
                                holders.get(`${day}:pm`),
                            )
                          }
                          className="border-b"
                        />
                      ))}
                    </Fragment>
                  );
                })}
              </Fragment>
            ))}
            <span className="pt-2 pr-2 text-left text-xs text-muted-foreground">
              Off, of {shown.length}
            </span>
            {monthDays.map((day) => {
              const { settled, requested } = offOn(day, shown, all, today);
              const total = settled + requested;
              return (
                <span
                  key={day}
                  title={`${fmtFull(day)}: ${settled} off${requested ? `, ${requested} more asking` : ""}`}
                  className={cn(
                    "mt-2 rounded-sm py-0.5 tabular-nums",
                    total === 0 && "text-transparent",
                    total * 3 >= shown.length &&
                      "bg-amber-500/25 font-semibold text-amber-800 dark:text-amber-300",
                  )}
                >
                  {settled}
                  {requested > 0 && (
                    <span className="text-amber-600">+{requested}</span>
                  )}
                </span>
              );
            })}
          </div>
          <Legend className="mt-5" />
        </section>

        <aside className="xl:w-88 xl:shrink-0">
          <div className="flex flex-col gap-4 rounded-xl border p-4 xl:sticky xl:top-6">
            {selected ? (
              <>
                <Back onClick={() => setSelection({ kind: "none" })} />
                <TimeOffLine timeOff={selected} />
                {isLive(selected) && <BalanceEffect timeOff={selected} />}
                {isLive(selected) && <ClashNote timeOff={selected} />}
                <History timeOff={selected} />
                <Decision
                  key={selected.id + selected.state}
                  timeOff={selected}
                  reason="optional"
                />
                <button
                  type="button"
                  className="self-start text-xs underline"
                  onClick={() =>
                    setSelection({ kind: "worker", id: selected.workerId })
                  }
                >
                  All of {workerOf(selected.workerId).name}’s time
                </button>
              </>
            ) : selection.kind === "worker" ? (
              <WorkerPanel
                workerId={selection.id}
                onOpen={open}
                onBack={() => setSelection({ kind: "none" })}
                onRecord={() =>
                  setSelection({
                    kind: "range",
                    workerId: selection.id,
                    start: today,
                    end: today,
                  })
                }
              />
            ) : selection.kind === "range" || selection.kind === "record" ? (
              <>
                {selection.kind === "range" && selection.end === null && (
                  <p className="text-xs text-muted-foreground">
                    Click a last day in the same row for more than one day.
                  </p>
                )}
                <RecordForm
                  key={
                    selection.kind === "range"
                      ? `${selection.workerId}:${selection.start}:${selection.end}`
                      : "record"
                  }
                  workerId={
                    selection.kind === "range" ? selection.workerId : undefined
                  }
                  start={
                    selection.kind === "range" ? selection.start : undefined
                  }
                  end={
                    selection.kind === "range"
                      ? (selection.end ?? selection.start)
                      : undefined
                  }
                  onDone={(recorded) =>
                    recorded ? open(recorded) : setSelection({ kind: "none" })
                  }
                />
              </>
            ) : (
              <>
                <p className="font-medium">
                  Awaiting a decision
                  <span className="text-muted-foreground">
                    {" "}
                    {waiting.length}
                  </span>
                </p>
                {waiting.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    Nothing to decide. Click time off on the grid to see it, a
                    name to see a Worker, or days in a row to record for them.
                  </p>
                )}
                <ul className="flex flex-col divide-y">
                  {waiting.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => open(t)}
                        className="flex w-full flex-col gap-0.5 py-2 hover:bg-muted/50"
                      >
                        <TimeOffLine timeOff={t} />
                        {urgency(t, today) && (
                          <span className="text-left text-xs font-medium text-amber-700 dark:text-amber-400">
                            {urgency(t, today)}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 self-start text-xs text-muted-foreground hover:text-foreground"
    >
      <ChevronLeftIcon className="size-4" />
      Awaiting a decision
    </button>
  );
}

function WorkerPanel({
  workerId,
  onOpen,
  onBack,
  onRecord,
}: {
  workerId: string;
  onOpen: (t: TimeOff) => void;
  onBack: () => void;
  onRecord: () => void;
}) {
  const { all } = useTeam();
  const worker = workerOf(workerId);
  const theirs = all
    .filter((t) => t.workerId === workerId)
    .sort((a, b) => b.start.localeCompare(a.start));
  return (
    <>
      <Back onClick={onBack} />
      <div>
        <p className="font-medium">{worker.name}</p>
        <p className="text-xs text-muted-foreground">
          {worker.role} · {worker.country} · leave year 1 Jan – 31 Dec 2026
        </p>
      </div>
      <Balances workerId={workerId} />
      <ul className="flex flex-col divide-y border-t">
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
      <Button size="sm" variant="outline" onClick={onRecord}>
        Record time off for {worker.name.split(" ")[0]}
      </Button>
    </>
  );
}
