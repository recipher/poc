/* eslint-disable react-refresh/only-export-components */
/**
 * PROTOTYPE (#659), throwaway: what the three My time variants share. The
 * in-memory store, a draft and its check, the small controls a request is
 * made of and what a Worker may do to time off. Each variant lays them out
 * its own way.
 */
import { Badge } from "@poc/ui/components/badge";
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
import { cn } from "@poc/ui/lib/utils";
import {
  type ReactNode,
  createContext,
  useContext,
  useMemo,
  useState,
} from "react";

import {
  type Action,
  type Balance,
  type Draft,
  type Family,
  type Iso,
  type State,
  type TimeOff,
  actionsFor,
  addDays,
  approver,
  check,
  checkGiveBack,
  countOf,
  days,
  fmtDay,
  initialTimeOff,
  initialToday,
  isLive,
  rangeText,
  skipped,
  typeOf,
  types,
  worker,
} from "./model";

type Store = {
  today: Iso;
  all: TimeOff[];
  setToday: (today: Iso) => void;
  enter: (draft: Draft) => TimeOff;
  change: (id: string, draft: Draft, what: string) => void;
  setState: (id: string, state: State, by: string, what: string) => void;
  reset: () => void;
};
const StoreContext = createContext<Store | null>(null);
export const useStore = () => useContext(StoreContext)!;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [today, setTodayRaw] = useState(initialToday);
  const [all, setAll] = useState(initialTimeOff);
  const [next, setNext] = useState(100);
  const store = useMemo<Store>(
    () => ({
      today,
      all,
      setToday: setTodayRaw,
      enter(draft) {
        const type = typeOf(draft.typeId);
        const entered: TimeOff = {
          ...draft,
          id: `n${next}`,
          state: type.approval ? "Requested" : "Recorded",
          history: [
            {
              on: today,
              by: worker.name,
              what: type.approval ? "Requested" : "Reported",
            },
          ],
        };
        setNext(next + 1);
        setAll([...all, entered]);
        return entered;
      },
      change(id, draft, what) {
        setAll(
          all.map((t) =>
            t.id === id
              ? {
                  ...t,
                  ...draft,
                  history: [...t.history, { on: today, by: worker.name, what }],
                }
              : t,
          ),
        );
      },
      setState(id, state, by, what) {
        setAll(
          all.map((t) =>
            t.id === id
              ? {
                  ...t,
                  state,
                  history: [...t.history, { on: today, by, what }],
                }
              : t,
          ),
        );
      },
      reset() {
        setAll(initialTimeOff);
        setTodayRaw(initialToday);
      },
    }),
    [today, all, next],
  );
  return <StoreContext value={store}>{children}</StoreContext>;
}

/** Each Type's colour: solid for what's settled, soft for what's Requested. */
export const typeColour: Record<
  string,
  { solid: string; soft: string; dot: string; text: string }
> = {
  annual: {
    solid: "bg-emerald-500",
    soft: "bg-emerald-500/25",
    dot: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-400",
  },
  study: {
    solid: "bg-sky-500",
    soft: "bg-sky-500/25",
    dot: "bg-sky-500",
    text: "text-sky-700 dark:text-sky-400",
  },
  unpaid: {
    solid: "bg-violet-500",
    soft: "bg-violet-500/25",
    dot: "bg-violet-500",
    text: "text-violet-700 dark:text-violet-400",
  },
  sick: {
    solid: "bg-rose-500",
    soft: "bg-rose-500/25",
    dot: "bg-rose-500",
    text: "text-rose-700 dark:text-rose-400",
  },
  appointment: {
    solid: "bg-orange-500",
    soft: "bg-orange-500/25",
    dot: "bg-orange-500",
    text: "text-orange-700 dark:text-orange-400",
  },
};

export function TypeDot({
  typeId,
  className,
}: {
  typeId: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2.5 shrink-0 rounded-full",
        typeColour[typeId]!.dot,
        className,
      )}
    />
  );
}

const stateStyle: Record<State, string> = {
  Requested:
    "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  Approved:
    "border-emerald-500/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  Recorded: "border-border bg-muted text-foreground",
  Declined: "border-destructive/40 bg-destructive/10 text-destructive",
  Cancelled: "border-border text-muted-foreground line-through",
};
export function StateBadge({ state }: { state: State }) {
  return (
    <Badge variant="outline" className={stateStyle[state]}>
      {state}
    </Badge>
  );
}

/** When time off is, to the Worker, beyond its state: it follows from the dates. */
export function whenOf(t: TimeOff, today: Iso) {
  if (!isLive(t)) return "closed" as const;
  if (t.end !== null && t.end < today) return "past" as const;
  return t.start <= today ? ("now" as const) : ("upcoming" as const);
}

export const blankDraft = (
  typeId: string,
  start: Iso,
  end: Iso | null = start,
): Draft => ({
  typeId,
  start,
  end,
  fromAfternoon: false,
  untilMidday: false,
});

/** A draft, and what the model says of it as it stands. */
export function useDraft(initial: Draft, replacing?: string) {
  const { all, today } = useStore();
  const [draft, setDraft] = useState(initial);
  const set = (patch: Partial<Draft>) =>
    setDraft((draft) => ({ ...draft, ...patch }));
  return {
    draft,
    set,
    setDraft,
    type: typeOf(draft.typeId),
    result: check(draft, all, today, replacing),
  };
}

/** The Types the Worker's Effective Policy offers, grouped by Family. */
export function TypeSelect({
  value,
  onChange,
  family,
  className,
}: {
  value: string;
  onChange: (typeId: string) => void;
  family?: Family;
  className?: string;
}) {
  const families: Family[] = family ? [family] : ["Leave", "Absence"];
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn("w-full", className)} aria-label="Type">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {families.map((family) => (
          <SelectGroup key={family}>
            <SelectLabel>{family}</SelectLabel>
            {types
              .filter((type) => type.family === family)
              .map((type) => (
                <SelectItem key={type.id} value={type.id}>
                  <TypeDot typeId={type.id} />
                  {type.name}
                </SelectItem>
              ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A small either/or, as the Half day choices are. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-md border p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded px-2 py-1 text-xs font-medium",
            option.value === value
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The Half day choice a draft's dates allow: one day, or a first and last. */
export function HalfDays({
  draft,
  set,
}: {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
}) {
  if (draft.end === draft.start) {
    const value = draft.fromAfternoon ? "pm" : draft.untilMidday ? "am" : "all";
    return (
      <Segmented
        label="How much of the day"
        value={value}
        onChange={(value) =>
          set({ fromAfternoon: value === "pm", untilMidday: value === "am" })
        }
        options={[
          { value: "all", label: "All day" },
          { value: "am", label: "Morning" },
          { value: "pm", label: "Afternoon" },
        ]}
      />
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Segmented
        label="The first day"
        value={draft.fromAfternoon ? "pm" : "all"}
        onChange={(value) => set({ fromAfternoon: value === "pm" })}
        options={[
          { value: "all", label: "From the morning" },
          { value: "pm", label: "From the afternoon" },
        ]}
      />
      {draft.end !== null && (
        <Segmented
          label="The last day"
          value={draft.untilMidday ? "am" : "all"}
          onChange={(value) => set({ untilMidday: value === "am" })}
          options={[
            { value: "all", label: "To the end of the day" },
            { value: "am", label: "To midday" },
          ]}
        />
      )}
    </div>
  );
}

/** What a draft comes to: its count, what it skips, what it leaves, what's wrong. */
export function Outcome({
  draft,
  replacing,
}: {
  draft: Draft;
  replacing?: string;
}) {
  const { all, today } = useStore();
  const result = check(draft, all, today, replacing);
  const type = typeOf(draft.typeId);
  if (result.errors.length > 0) {
    return (
      <ul className="flex flex-col gap-1 text-sm font-medium text-destructive">
        {result.errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
    );
  }
  const skips = skipped(draft, today);
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p>
        <strong className="text-base font-semibold">
          {days(result.count)}
        </strong>
        {draft.end === null &&
          " so far, growing each Working day until you end it"}
        {result.perYear.length > 1 &&
          ` (${result.perYear.map((entry) => `${entry.count} in ${entry.year}`).join(", ")})`}
      </p>
      {skips.length > 0 && (
        <p className="text-muted-foreground">
          Not counted: {skips.join(", ")}.
        </p>
      )}
      {type.entitlement !== undefined ? (
        result.perYear.map((entry) => (
          <p key={entry.year} className="text-muted-foreground">
            Leaves {days(entry.remainingAfter!)} of {type.name} in {entry.year}.
          </p>
        ))
      ) : (
        <p className="text-muted-foreground">
          {type.name} doesn’t count against an Entitlement.
        </p>
      )}
      {result.warnings.map((warning) => (
        <p
          key={warning}
          className="font-medium text-amber-700 dark:text-amber-400"
        >
          {warning}
        </p>
      ))}
      <p className="text-muted-foreground">
        {type.approval
          ? `Goes to ${approver} to approve or decline.`
          : "Recorded straight away: nobody needs to approve it."}
      </p>
    </div>
  );
}

/** "Request leave" or "Report absence", by the Type's Family. */
export const submitLabel = (typeId: string) =>
  typeOf(typeId).family === "Leave" ? "Request leave" : "Report absence";

const actionLabel: Record<Action, string> = {
  change: "Change dates",
  withdraw: "Withdraw request",
  cancel: "Cancel",
  giveBack: "Give back days",
  end: "I’m back: end it",
};

/**
 * What the Worker may do to a piece of their time off, each with the small
 * editor it needs, inline. Nothing here when there's nothing they may do.
 */
export function Actions({
  timeOff,
  onDone,
}: {
  timeOff: TimeOff;
  onDone?: () => void;
}) {
  const store = useStore();
  const { today, all } = store;
  const [editing, setEditing] = useState<Action | null>(null);
  const [draft, setDraft] = useState<Draft>(timeOff);
  const actions = actionsFor(timeOff, today);
  const type = typeOf(timeOff.typeId);
  if (actions.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {isLive(timeOff)
          ? `Only ${approver} or another Approver can change this now.`
          : "Nothing more can happen to this. Ask again with a new request."}
      </p>
    );
  }
  const start = (action: Action) => {
    if (action === "withdraw" || action === "cancel") {
      store.setState(
        timeOff.id,
        "Cancelled",
        worker.name,
        action === "withdraw" ? "Withdrawn" : "Cancelled",
      );
      onDone?.();
      return;
    }
    setDraft(
      action === "end"
        ? { ...timeOff, end: today }
        : action === "giveBack" && timeOff.start <= today
          ? {
              ...timeOff,
              end: today > timeOff.start ? addDays(today, -1) : today,
            }
          : timeOff,
    );
    setEditing(action);
  };
  if (editing === null) {
    return (
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button
            key={action}
            size="sm"
            variant={
              action === "withdraw" || action === "cancel"
                ? "destructive"
                : "outline"
            }
            onClick={() => start(action)}
          >
            {actionLabel[action]}
          </Button>
        ))}
      </div>
    );
  }
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const gaveBack =
    editing === "giveBack"
      ? checkGiveBack(timeOff, draft, all, today)
      : undefined;
  const errors =
    gaveBack?.errors ?? check(draft, all, today, timeOff.id).errors;
  const begun = timeOff.start <= today;
  return (
    <div className="flex flex-col gap-3 rounded-md border bg-muted/40 p-3">
      <p className="text-sm font-medium">{actionLabel[editing]}</p>
      <div className="flex flex-wrap items-center gap-2">
        {editing !== "end" && !(editing === "giveBack" && begun) && (
          <DatePicker
            name="start"
            aria-label="First day"
            required
            value={draft.start}
            onValueChange={(start) => set({ start })}
            min={editing === "giveBack" ? timeOff.start : undefined}
            max={editing === "giveBack" ? timeOff.end! : undefined}
          />
        )}
        <span className="text-sm text-muted-foreground">
          {editing === "end" || (editing === "giveBack" && begun)
            ? "Last day"
            : "to"}
        </span>
        <DatePicker
          name="end"
          aria-label="Last day"
          required
          value={draft.end ?? ""}
          onValueChange={(end) => set({ end })}
          min={editing === "giveBack" ? timeOff.start : draft.start}
          max={editing === "giveBack" ? timeOff.end! : undefined}
        />
      </div>
      <HalfDays draft={draft} set={set} />
      {gaveBack
        ? gaveBack.errors.length === 0 && (
            <p className="text-sm">
              Gives back <strong>{days(gaveBack.givenBack)}</strong>, leaving{" "}
              {days(gaveBack.count)} booked. No approval needed.
            </p>
          )
        : errors.length === 0 && (
            <Outcome draft={draft} replacing={timeOff.id} />
          )}
      {errors.length > 0 && (
        <ul className="text-sm font-medium text-destructive">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={errors.length > 0}
          onClick={() => {
            store.change(
              timeOff.id,
              draft,
              editing === "end"
                ? `Ended on ${fmtDay(draft.end!)}`
                : editing === "giveBack"
                  ? `Gave back ${days(gaveBack!.givenBack)}`
                  : `Changed to ${rangeText(draft)}`,
            );
            setEditing(null);
            onDone?.();
          }}
        >
          {editing === "giveBack" ? "Give back" : "Save"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
          Never mind
        </Button>
      </div>
      {editing === "change" && type.approval && (
        <p className="text-xs text-muted-foreground">It stays Requested.</p>
      )}
    </div>
  );
}

/** One piece of time off in full: what, when, how much, its History, its actions. */
export function Detail({
  timeOff,
  onDone,
}: {
  timeOff: TimeOff;
  onDone?: () => void;
}) {
  const { all, today } = useStore();
  const type = typeOf(timeOff.typeId);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <TypeDot typeId={type.id} />
          {type.name}
        </span>
        <StateBadge state={timeOff.state} />
      </div>
      <p className="text-sm">
        {rangeText(timeOff)}
        <span className="text-muted-foreground">
          {" · "}
          {days(countOf(timeOff, all, today))}
          {timeOff.end === null && " so far"}
        </span>
      </p>
      <ol className="flex flex-col gap-0.5 border-l pl-3 text-xs text-muted-foreground">
        {timeOff.history.map((entry, index) => (
          <li key={index}>
            {entry.what} by {entry.by}, {fmtDay(entry.on)}
          </li>
        ))}
      </ol>
      <Actions
        key={timeOff.id + timeOff.state}
        timeOff={timeOff}
        onDone={onDone}
      />
    </div>
  );
}

/** A counted Type's leave year as one bar: taken, booked, pending, what's left. */
export function BalanceBar({
  balance,
  className,
}: {
  balance: Balance;
  className?: string;
}) {
  const part = (n: number) =>
    `${(Math.max(n, 0) / balance.entitlement) * 100}%`;
  const colour = typeColour[balance.type.id]!;
  return (
    <div
      className={cn(
        "flex h-2 overflow-hidden rounded-full bg-muted",
        className,
      )}
      title={`${balance.taken} taken, ${balance.booked} booked, ${balance.pending} awaiting a decision, ${balance.remaining} left`}
    >
      <span className={colour.solid} style={{ width: part(balance.taken) }} />
      <span
        className={cn(colour.solid, "opacity-60")}
        style={{ width: part(balance.booked) }}
      />
      <span
        className="bg-[repeating-linear-gradient(135deg,var(--color-amber-500)_0_3px,transparent_3px_6px)]"
        style={{ width: part(balance.pending) }}
      />
    </div>
  );
}

/**
 * PROTOTYPE controls, not part of any design: move today, play the Approver
 * on what's Requested, and see the raw state.
 */
export function PrototypePanel() {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const requested = store.all.filter((t) => t.state === "Requested");
  return (
    <div className="fixed bottom-4 left-4 z-50 max-w-sm rounded-lg bg-black p-2 text-xs text-white shadow-lg">
      <div className="flex items-center gap-2">
        <span className="font-semibold">PROTOTYPE</span>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 hover:bg-white/20"
          onClick={() => store.setToday(addDays(store.today, -1))}
        >
          −1d
        </button>
        <span>today is {fmtDay(store.today)}</span>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 hover:bg-white/20"
          onClick={() => store.setToday(addDays(store.today, 1))}
        >
          +1d
        </button>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 hover:bg-white/20"
          onClick={() => store.setToday(addDays(store.today, 7))}
        >
          +1w
        </button>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 hover:bg-white/20"
          onClick={store.reset}
        >
          Reset
        </button>
        <button
          type="button"
          className="rounded px-1.5 py-0.5 hover:bg-white/20"
          onClick={() => setOpen(!open)}
        >
          {open ? "Hide" : "State"}
        </button>
      </div>
      {requested.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 border-t border-white/20 pt-2">
          {requested.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2">
              <span className="truncate">
                As {approver}: {typeOf(t.typeId).name}, {fmtDay(t.start)}
              </span>
              <span className="flex shrink-0 gap-1">
                <button
                  type="button"
                  className="rounded bg-emerald-600 px-1.5 py-0.5"
                  onClick={() =>
                    store.setState(t.id, "Approved", approver, "Approved")
                  }
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="rounded bg-rose-600 px-1.5 py-0.5"
                  onClick={() =>
                    store.setState(t.id, "Declined", approver, "Declined")
                  }
                >
                  Decline
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <pre className="mt-2 max-h-64 overflow-auto border-t border-white/20 pt-2 font-mono text-[10px] leading-tight">
          {store.all
            .map(
              (t) =>
                `${t.id.padEnd(4)} ${t.state.padEnd(9)} ${t.typeId.padEnd(11)} ${t.start}${t.fromAfternoon ? "pm" : "  "} → ${t.end ?? "open      "}${t.untilMidday ? "am" : "  "} ${countOf(t, store.all, store.today)}d`,
            )
            .join("\n")}
        </pre>
      )}
    </div>
  );
}
