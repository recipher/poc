/* eslint-disable react-refresh/only-export-components */
/**
 * PROTOTYPE (#660), throwaway: what the three Team variants share. The
 * in-memory store and who's looking, a day's cell (My time's, #659), the
 * controls an Approver decides, corrects, cancels and records with, and what
 * a request clashes with. Each variant lays them out its own way.
 */
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { Textarea } from "@poc/ui/components/textarea";
import { cn } from "@poc/ui/lib/utils";
import {
  type ReactNode,
  createContext,
  useContext,
  useMemo,
  useState,
} from "react";

import {
  type Draft,
  type Iso,
  addDays,
  days,
  fmtDay,
  fmtFull,
  rangeText,
  typeOf,
  types,
} from "../my-time-prototype/model";
import {
  BalanceBar,
  HalfDays,
  StateBadge,
  TypeDot,
  TypeSelect,
  typeColour,
} from "../my-time-prototype/shared";
import {
  type TeamDraft,
  type TimeOff,
  type Viewer,
  type Worker,
  accountName,
  balancesOf,
  check,
  clashesOf,
  countOf,
  dayKind,
  groupsOf,
  initialTimeOff,
  initialToday,
  isLive,
  mayDecide,
  teamOf,
  viewers,
  workerOf,
} from "./model";

/** Whether declining or cancelling carries a reason: each variant tries one. */
export type ReasonMode = "none" | "optional" | "required";

type Store = {
  today: Iso;
  /** The viewer's team's time off only. */
  all: TimeOff[];
  viewer: Viewer;
  team: Worker[];
  groups: ReturnType<typeof groupsOf>;
  /** Requested, soonest first: what awaits a decision. */
  waiting: TimeOff[];
  setViewer: (id: string) => void;
  setToday: (today: Iso) => void;
  decide: (id: string, state: "Approved" | "Declined", reason?: string) => void;
  cancel: (id: string, reason?: string) => void;
  correct: (id: string, draft: Draft, what: string) => void;
  record: (draft: TeamDraft) => TimeOff;
  reset: () => void;
};
const StoreContext = createContext<Store | null>(null);
export const useTeam = () => useContext(StoreContext)!;

const withReason = (what: string, reason?: string) =>
  reason?.trim() ? `${what} (“${reason.trim()}”)` : what;

export function TeamProvider({ children }: { children: ReactNode }) {
  const [today, setToday] = useState(initialToday);
  const [everything, setAll] = useState(initialTimeOff);
  const [viewerId, setViewer] = useState(viewers[0]!.id);
  const [next, setNext] = useState(100);
  const store = useMemo<Store>(() => {
    const viewer = viewers.find(({ id }) => id === viewerId)!;
    const team = teamOf(viewer);
    const all = everything.filter((t) =>
      team.some((worker) => worker.id === t.workerId),
    );
    const log = (id: string, patch: Partial<TimeOff>, what: string) =>
      setAll(
        everything.map((t) =>
          t.id === id
            ? {
                ...t,
                ...patch,
                history: [...t.history, { on: today, by: viewer.name, what }],
              }
            : t,
        ),
      );
    return {
      today,
      all,
      viewer,
      team,
      groups: groupsOf(viewer),
      waiting: all
        .filter((t) => t.state === "Requested")
        .sort((a, b) => a.start.localeCompare(b.start)),
      setViewer,
      setToday,
      decide: (id, state, reason) =>
        log(id, { state }, withReason(state, reason)),
      cancel: (id, reason) =>
        log(id, { state: "Cancelled" }, withReason("Cancelled", reason)),
      correct: (id, draft, what) => log(id, draft, what),
      record(draft) {
        const type = typeOf(draft.typeId);
        const recorded: TimeOff = {
          ...draft,
          id: `n${next}`,
          state: type.approval ? "Approved" : "Recorded",
          history: [
            {
              on: today,
              by: viewer.name,
              what: type.approval
                ? "Recorded, approved as recorded"
                : "Recorded",
            },
          ],
        };
        setNext(next + 1);
        setAll([...everything, recorded]);
        return recorded;
      },
      reset() {
        setAll(initialTimeOff);
        setToday(initialToday);
      },
    };
  }, [today, everything, viewerId, next]);
  return <StoreContext value={store}>{children}</StoreContext>;
}

/** How a request sits against today, for the queue. */
export function urgency(t: TimeOff, today: Iso) {
  if (t.end !== null && t.end < today) return "Its dates have passed";
  if (t.start <= today) return "Already begun";
  const away = Math.round(
    (Date.parse(t.start) - Date.parse(today)) / 86_400_000,
  );
  return away <= 14 ? `Starts in ${days(away)}` : undefined;
}

/**
 * One day of one Worker, as My time draws it: their own Holidays and
 * Closures, time off by Type, Requested pale and dashed, Half days as halves.
 */
export function DayCell({
  worker,
  day,
  holders,
  today,
  selectedId,
  highlight,
  showNumber = false,
  onClick,
  className,
}: {
  worker: Worker;
  day: Iso;
  holders: Map<string, TimeOff>;
  today: Iso;
  selectedId?: string;
  /** In a range being picked, or the request in question. */
  highlight?: boolean;
  showNumber?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const kind = dayKind(worker, day);
  const am = holders.get(`${day}:am`);
  const pm = holders.get(`${day}:pm`);
  const half = (t: TimeOff | undefined, side: string) =>
    t && (
      <span
        className={cn(
          "absolute inset-y-0.5 w-1/2",
          side,
          t.state === "Requested"
            ? cn(
                typeColour[t.typeId]!.soft,
                "border-y border-dashed border-amber-500",
              )
            : typeColour[t.typeId]!.solid,
          kind.kind !== "working" && "opacity-30",
          t.id === selectedId &&
            "shadow-[inset_0_-3px_0_var(--color-foreground)]",
        )}
      />
    );
  const settled = (t: TimeOff | undefined) => t && t.state !== "Requested";
  return (
    <button
      type="button"
      onClick={onClick}
      title={[
        `${worker.name}, ${fmtFull(day)}`,
        kind.kind === "holiday" || kind.kind === "closure"
          ? `${kind.name} (${worker.country})`
          : undefined,
        am && `${typeOf(am.typeId).name} (${am.state})`,
        pm && pm !== am && `${typeOf(pm.typeId).name} (${pm.state})`,
      ]
        .filter(Boolean)
        .join(" · ")}
      className={cn(
        "relative h-8 min-w-6 text-xs tabular-nums hover:bg-muted",
        kind.kind === "weekend" && "bg-muted/50 text-muted-foreground/50",
        kind.kind === "holiday" && "bg-muted text-muted-foreground",
        kind.kind === "closure" &&
          "bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_4px,transparent_4px_8px)] text-muted-foreground",
        highlight && "bg-primary/20 hover:bg-primary/30",
        day === today && !showNumber && "ring-1 ring-primary ring-inset",
        className,
      )}
    >
      {half(am, "left-0")}
      {half(pm, "right-0")}
      {showNumber && (
        <span
          className={cn(
            "relative",
            settled(am) &&
              settled(pm) &&
              kind.kind === "working" &&
              "font-medium text-white",
            day === today && "rounded-full px-1.5 py-0.5 ring-2 ring-primary",
          )}
        >
          {Number(day.slice(8))}
        </span>
      )}
      {kind.kind === "holiday" && (
        <span className="absolute top-0.5 right-0.5 size-1 rounded-full bg-foreground/50" />
      )}
    </button>
  );
}

/** One piece of time off on a line: whose, what, when, how much, its state. */
export function TimeOffLine({
  timeOff,
  showWorker = true,
}: {
  timeOff: TimeOff;
  showWorker?: boolean;
}) {
  const { all, today } = useTeam();
  const type = typeOf(timeOff.typeId);
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <TypeDot typeId={type.id} />
          <span className="truncate">
            {showWorker ? workerOf(timeOff.workerId).name : type.name}
          </span>
        </span>
        <StateBadge state={timeOff.state} />
      </span>
      <span className="text-xs text-muted-foreground">
        {showWorker && `${type.name} · `}
        {rangeText(timeOff)} · {days(countOf(timeOff, all, today))}
        {timeOff.end === null && " so far"}
      </span>
    </span>
  );
}

export function History({ timeOff }: { timeOff: TimeOff }) {
  return (
    <ol className="flex flex-col gap-0.5 border-l pl-3 text-xs text-muted-foreground">
      {timeOff.history.map((entry, index) => (
        <li key={index}>
          {entry.what} by {entry.by}, {fmtDay(entry.on)}
        </li>
      ))}
    </ol>
  );
}

/** Who else in the Worker's Account is off while this is. */
export function ClashNote({
  timeOff,
}: {
  timeOff: TeamDraft & { id?: string };
}) {
  const { all, today } = useTeam();
  const { others, peak, groupSize, groupName } = clashesOf(timeOff, all, today);
  if (others.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nobody else in {groupName} is off then.
      </p>
    );
  }
  // The Worker themself is off too, on the peak day.
  const off = peak.off + 1;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p
        className={cn(
          "font-medium",
          off * 2 >= groupSize && "text-amber-700 dark:text-amber-400",
        )}
      >
        With this, {off} of {groupName}’s {groupSize} are off on{" "}
        {fmtDay(peak.day)}.
      </p>
      <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
        {others.map(({ worker, timeOff, days: shared }) => (
          <li key={timeOff.id} className="flex items-center gap-1.5">
            <TypeDot typeId={timeOff.typeId} className="size-2" />
            {worker.name}: {typeOf(timeOff.typeId).name} ({timeOff.state}),{" "}
            {days(shared.length)} in common
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A Worker's balances, as My time shows them, for the Approver to weigh. */
export function Balances({
  workerId,
  year,
  className,
}: {
  workerId: string;
  /** The leave year, a calendar year for now: 2026 unless said. */
  year?: number;
  className?: string;
}) {
  const { all, today } = useTeam();
  return (
    <div className={cn("flex flex-wrap gap-x-8 gap-y-3", className)}>
      {balancesOf(workerId, all, today, year).map((balance) => (
        <div key={balance.type.id} className="flex w-56 flex-col gap-1">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="flex items-center gap-2 font-medium">
              <TypeDot typeId={balance.type.id} />
              {balance.type.name}
            </span>
            <span>
              <strong className="font-semibold">{balance.remaining}</strong>
              <span className="text-muted-foreground">
                {" "}
                of {balance.entitlement} left
              </span>
            </span>
          </div>
          <BalanceBar balance={balance} />
          <p className="text-xs text-muted-foreground">
            {balance.taken} taken · {balance.booked} booked
            {balance.pending > 0 && ` · ${balance.pending} awaiting a decision`}
          </p>
        </div>
      ))}
    </div>
  );
}

/** What a request would leave of its Type, in a sentence. */
export function BalanceEffect({ timeOff }: { timeOff: TimeOff }) {
  const { all, today } = useTeam();
  const type = typeOf(timeOff.typeId);
  if (type.entitlement === undefined) {
    return (
      <p className="text-sm text-muted-foreground">
        {type.name} doesn’t count against an Entitlement.
      </p>
    );
  }
  const balance = balancesOf(timeOff.workerId, all, today).find(
    (balance) => balance.type.id === type.id,
  )!;
  const first = workerOf(timeOff.workerId).name.split(" ")[0];
  return (
    <p
      className={cn(
        "text-sm",
        balance.remaining < 0
          ? "font-medium text-amber-700 dark:text-amber-400"
          : "text-muted-foreground",
      )}
    >
      {balance.remaining < 0
        ? `${days(-balance.remaining)} more ${type.name} than ${first} has left.`
        : `Leaves ${first} ${days(balance.remaining)} of ${balance.entitlement} ${type.name}, this included.`}
    </p>
  );
}

function Dates({
  draft,
  set,
}: {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <DatePicker
        name="start"
        aria-label="First day"
        required
        value={draft.start}
        onValueChange={(start) => set({ start })}
      />
      {draft.end !== null && (
        <>
          <span className="text-sm text-muted-foreground">to</span>
          <DatePicker
            name="end"
            aria-label="Last day"
            required
            value={draft.end}
            onValueChange={(end) => set({ end })}
            min={draft.start}
          />
        </>
      )}
    </div>
  );
}

function Problems({
  errors,
  warnings,
}: {
  errors: string[];
  warnings: string[];
}) {
  return (
    <>
      {errors.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm font-medium text-destructive">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      {errors.length === 0 &&
        warnings.map((warning) => (
          <p
            key={warning}
            className="text-sm font-medium text-amber-700 dark:text-amber-400"
          >
            {warning}
          </p>
        ))}
    </>
  );
}

/**
 * What the Approver may do to a piece of their team's time off (#658):
 * approve or decline what's Requested, once; correct the dates of, cancel or
 * end what's Approved or Recorded, days gone included.
 */
export function Decision({
  timeOff,
  reason,
  onDone,
}: {
  timeOff: TimeOff;
  reason: ReasonMode;
  onDone?: (did: "decided" | "cancelled" | "corrected") => void;
}) {
  const store = useTeam();
  const { viewer, all, today } = store;
  const [mode, setMode] = useState<
    null | "approve" | "decline" | "cancel" | "correct"
  >(null);
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<Draft>(timeOff);
  const type = typeOf(timeOff.typeId);
  const first = workerOf(timeOff.workerId).name.split(" ")[0];
  const own = !mayDecide(viewer, timeOff.workerId);

  if (!isLive(timeOff)) {
    return (
      <p className="text-xs text-muted-foreground">
        Nothing more can happen to this. {first} can ask again with a new
        request.
      </p>
    );
  }
  if (own && (timeOff.state === "Requested" || type.family === "Leave")) {
    return (
      <p className="rounded-md border border-dashed p-2 text-xs text-muted-foreground">
        This is your own {type.name}: another Approver of{" "}
        {accountName(workerOf(timeOff.workerId).accountId)} or an Administrator
        decides it. Change it in My time.
      </p>
    );
  }

  const go = (action: "approve" | "decline" | "cancel") => {
    if (action === "approve") store.decide(timeOff.id, "Approved", text);
    else if (action === "decline") store.decide(timeOff.id, "Declined", text);
    else store.cancel(timeOff.id, text);
    setMode(null);
    onDone?.(action === "cancel" ? "cancelled" : "decided");
  };
  const ask = (action: "approve" | "decline" | "cancel") => {
    // Approving asks for nothing unless a reason is the rule everywhere.
    if (reason === "none" || (action === "approve" && reason !== "required")) {
      go(action);
    } else {
      setText("");
      setMode(action);
    }
  };

  if (mode === "approve" || mode === "decline" || mode === "cancel") {
    const needed = reason === "required" && mode !== "approve";
    const label =
      mode === "approve"
        ? "Approve"
        : mode === "decline"
          ? "Decline"
          : "Cancel it";
    return (
      <div className="flex flex-col gap-2 rounded-md border bg-muted/40 p-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {mode === "approve"
            ? `A note for ${first}`
            : `Why, for ${first} to read`}
          <span className="text-xs font-normal text-muted-foreground">
            {needed ? "Needed." : "Optional."} It shows in the History.
          </span>
          <Textarea
            autoFocus
            rows={2}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={mode === "approve" ? "default" : "destructive"}
            disabled={needed && text.trim() === ""}
            onClick={() => go(mode)}
          >
            {label}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
            Never mind
          </Button>
        </div>
      </div>
    );
  }

  if (mode === "correct") {
    const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
    const result = check(
      { ...draft, workerId: timeOff.workerId },
      all,
      today,
      timeOff.id,
    );
    return (
      <div className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3">
        <p className="text-sm font-medium">
          {timeOff.end === null ? "End it" : "Correct the dates"}
        </p>
        <Dates draft={draft} set={set} />
        <HalfDays draft={draft} set={set} />
        <Problems errors={result.errors} warnings={result.warnings} />
        {result.errors.length === 0 && (
          <p className="text-sm">
            <strong>{days(result.count)}</strong>
            {result.remainingAfter !== undefined &&
              `, leaving ${first} ${days(result.remainingAfter)} of ${type.name}`}
            . It stays {timeOff.state}.
          </p>
        )}
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={result.errors.length > 0}
            onClick={() => {
              store.correct(
                timeOff.id,
                draft,
                timeOff.end === null && draft.end !== null
                  ? `Ended on ${fmtDay(draft.end)}`
                  : `Corrected to ${rangeText(draft)}`,
              );
              setMode(null);
              onDone?.("corrected");
            }}
          >
            Save
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
            Never mind
          </Button>
        </div>
      </div>
    );
  }

  if (timeOff.state === "Requested") {
    return (
      <div className="flex gap-2">
        <Button size="sm" onClick={() => ask("approve")}>
          Approve
        </Button>
        <Button size="sm" variant="destructive" onClick={() => ask("decline")}>
          Decline
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setDraft(timeOff.end === null ? { ...timeOff, end: today } : timeOff);
          setMode("correct");
        }}
      >
        {timeOff.end === null ? `${first} is back: end it` : "Correct dates"}
      </Button>
      <Button size="sm" variant="destructive" onClick={() => ask("cancel")}>
        Cancel it
      </Button>
    </div>
  );
}

/** A Worker picker over the viewer's team, grouped by Account when several. */
export function WorkerSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (workerId: string) => void;
}) {
  const { groups } = useTeam();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full" aria-label="Worker">
        <SelectValue placeholder="Choose a Worker" />
      </SelectTrigger>
      <SelectContent>
        {groups.map((group) => (
          <SelectGroup key={group.id ?? "none"}>
            <SelectLabel>{group.name}</SelectLabel>
            {group.workers.map((worker) => (
              <SelectItem key={worker.id} value={worker.id}>
                {worker.name}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Recording Leave or Absence for a Worker: My time's one form, with the
 * Worker to choose, no backdating limit, and no approval to wait for.
 */
export function RecordForm({
  workerId: givenWorker,
  start,
  end,
  onDone,
}: {
  workerId?: string;
  start?: Iso;
  end?: Iso;
  onDone: (recorded?: TimeOff) => void;
}) {
  const store = useTeam();
  const { today, all, viewer } = store;
  const [workerId, setWorkerId] = useState(givenWorker ?? "");
  const from = start ?? today;
  const [draft, setDraft] = useState<Draft>({
    typeId: from < today ? "sick" : "annual",
    start: from,
    end: end ?? from,
    fromAfternoon: false,
    untilMidday: false,
  });
  const set = (patch: Partial<Draft>) =>
    setDraft((draft) => ({ ...draft, ...patch }));
  const type = typeOf(draft.typeId);
  const worker = workerId ? workerOf(workerId) : undefined;
  const first = worker?.name.split(" ")[0];
  // `can_decide_time` leaves out the Worker themself: no recording your own Leave.
  const ownLeave =
    workerId !== "" && !mayDecide(viewer, workerId) && type.family === "Leave";
  const result = workerId
    ? check({ ...draft, workerId }, all, today)
    : undefined;
  const mayBeOpen = !type.approval && draft.start <= today;
  return (
    <div className="flex flex-col gap-3">
      <p className="font-medium">
        Record time off{worker ? ` for ${worker.name}` : ""}
      </p>
      {!givenWorker && <WorkerSelect value={workerId} onChange={setWorkerId} />}
      <TypeSelect value={draft.typeId} onChange={(typeId) => set({ typeId })} />
      <Dates draft={draft} set={set} />
      <HalfDays draft={draft} set={set} />
      {mayBeOpen && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.end === null}
            onChange={(event) =>
              set({
                end: event.target.checked ? null : draft.start,
                untilMidday: false,
              })
            }
          />
          No last day yet
        </label>
      )}
      {ownLeave ? (
        <p className="text-sm font-medium text-destructive">
          You can’t record your own Leave: request it in My time.
        </p>
      ) : (
        result && (
          <>
            <Problems errors={result.errors} warnings={result.warnings} />
            {result.errors.length === 0 && (
              <div className="flex flex-col gap-1 text-sm">
                <p>
                  <strong className="text-base font-semibold">
                    {days(result.count)}
                  </strong>
                  {draft.end === null && " so far"}
                  <span className="text-muted-foreground">
                    {" "}
                    of {first}’s Working days ({worker!.country})
                  </span>
                </p>
                <p className="text-muted-foreground">
                  {result.remainingAfter !== undefined
                    ? `Leaves ${first} ${days(result.remainingAfter)} of ${type.name}.`
                    : `${type.name} doesn’t count against an Entitlement.`}
                </p>
                <p className="text-muted-foreground">
                  {type.approval
                    ? "Approved as you record it: nobody else decides."
                    : "Recorded straight away."}{" "}
                  The History shows you recorded it.
                </p>
              </div>
            )}
            {draft.end !== null && result.errors.length === 0 && (
              <ClashNote timeOff={{ ...draft, workerId }} />
            )}
          </>
        )
      )}
      <div className="flex gap-2">
        <Button
          disabled={!result || result.errors.length > 0 || ownLeave}
          onClick={() => onDone(store.record({ ...draft, workerId }))}
        >
          Record {type.family === "Leave" ? "leave" : "absence"}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          Never mind
        </Button>
      </div>
    </div>
  );
}

export function Legend({ className }: { className?: string }) {
  return (
    <ul
      className={cn(
        "flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground",
        className,
      )}
    >
      {types.map((type) => (
        <li key={type.id} className="flex items-center gap-1.5">
          <TypeDot typeId={type.id} />
          {type.name}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className="h-2.5 w-4 border-y border-dashed border-amber-500 bg-emerald-500/25" />
        Requested
      </li>
      <li className="flex items-center gap-1.5">
        <span className="relative h-2.5 w-4 bg-muted">
          <span className="absolute top-0 right-0 size-1 rounded-full bg-foreground/50" />
        </span>
        Holiday, in the Worker’s Country
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-2.5 w-4 bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_4px,transparent_4px_8px)] ring-1 ring-border" />
        Closure
      </li>
    </ul>
  );
}

/**
 * PROTOTYPE controls, not part of any design: who's looking, move today,
 * and the raw state.
 */
export function TeamPrototypePanel() {
  const store = useTeam();
  const [open, setOpen] = useState(false);
  const button = "rounded px-1.5 py-0.5 hover:bg-white/20";
  return (
    <div className="fixed bottom-4 left-4 z-50 max-w-md rounded-lg bg-black p-2 text-xs text-white shadow-lg">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">PROTOTYPE</span>
        <span>as</span>
        <select
          aria-label="Look as"
          className="rounded bg-white/15 px-1 py-0.5"
          value={store.viewer.id}
          onChange={(event) => store.setViewer(event.target.value)}
        >
          {viewers.map((viewer) => (
            <option key={viewer.id} value={viewer.id} className="text-black">
              {viewer.name}, {viewer.kind}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={button}
          onClick={() => store.setToday(addDays(store.today, -1))}
        >
          −1d
        </button>
        <span>today is {fmtDay(store.today)}</span>
        <button
          type="button"
          className={button}
          onClick={() => store.setToday(addDays(store.today, 1))}
        >
          +1d
        </button>
        <button
          type="button"
          className={button}
          onClick={() => store.setToday(addDays(store.today, 7))}
        >
          +1w
        </button>
        <button type="button" className={button} onClick={store.reset}>
          Reset
        </button>
        <button type="button" className={button} onClick={() => setOpen(!open)}>
          {open ? "Hide" : "State"}
        </button>
      </div>
      {open && (
        <pre className="mt-2 max-h-64 overflow-auto border-t border-white/20 pt-2 font-mono text-[10px] leading-tight">
          {store.all
            .map(
              (t) =>
                `${t.id.padEnd(4)} ${t.workerId.padEnd(7)} ${t.state.padEnd(9)} ${t.typeId.padEnd(11)} ${t.start}${t.fromAfternoon ? "pm" : "  "} → ${t.end ?? "open      "}${t.untilMidday ? "am" : "  "} ${countOf(t, store.all, store.today)}d${t.history.length > 1 ? `  ${t.history.at(-1)!.what}` : ""}`,
            )
            .join("\n")}
        </pre>
      )}
    </div>
  );
}
