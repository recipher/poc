/**
 * PROTOTYPE (#659) variant A, "Calendar": the leave year is the page. Twelve
 * months show every Working day, Holiday, Closure and piece of time off,
 * Half days as half cells. Asking starts on the calendar: click a first day
 * and a last, and the panel beside it becomes the request. Click time off
 * and the panel becomes that time off, with what may be done to it.
 * Balances are a strip above.
 */
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Iso,
  type TimeOff,
  addDays,
  balances,
  dayKind,
  eachDay,
  fmtFull,
  fmtMonth,
  held,
  typeOf,
  types,
  weekdayOf,
  yearOf,
} from "./model";
import {
  BalanceBar,
  Detail,
  HalfDays,
  Outcome,
  TypeDot,
  TypeSelect,
  blankDraft,
  submitLabel,
  typeColour,
  useDraft,
  useStore,
} from "./shared";

type Selection =
  | { kind: "none" }
  | { kind: "range"; start: Iso; end: Iso | null }
  | { kind: "timeOff"; id: string };

export default function VariantA() {
  const { all, today } = useStore();
  const [year, setYear] = useState(yearOf(today));
  const [selection, setSelection] = useState<Selection>({ kind: "none" });
  const holders = held(all, today);
  const selected =
    selection.kind === "timeOff"
      ? all.find((t) => t.id === selection.id)
      : undefined;

  const clickDay = (day: Iso) => {
    const holder = holders.get(`${day}:am`) ?? holders.get(`${day}:pm`);
    // A day that's wholly held opens its time off; any other starts or ends
    // a range.
    if (holder && holders.get(`${day}:am`) && holders.get(`${day}:pm`)) {
      setSelection({ kind: "timeOff", id: holder.id });
    } else if (selection.kind === "range" && selection.end === null) {
      setSelection(
        day < selection.start
          ? { kind: "range", start: day, end: selection.start }
          : { ...selection, end: day },
      );
    } else {
      setSelection({ kind: "range", start: day, end: null });
    }
  };
  const inRange = (day: Iso) =>
    selection.kind === "range" &&
    day >= selection.start &&
    day <= (selection.end ?? selection.start);

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">My time</h1>
        <div className="flex items-center gap-1">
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
        </div>
      </header>

      <section
        aria-label="Balances"
        className="flex flex-wrap gap-x-10 gap-y-3"
      >
        {balances(year, all, today).map((balance) => (
          <div key={balance.type.id} className="flex w-64 flex-col gap-1.5">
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
            <p className="-mt-1 pl-4.5 text-xs text-muted-foreground">
              1 Jan – 31 Dec {year}
            </p>
            <BalanceBar balance={balance} />
            <p className="text-xs text-muted-foreground">
              {balance.taken} taken · {balance.booked} booked
              {balance.pending > 0 &&
                ` · ${balance.pending} awaiting a decision`}
            </p>
          </div>
        ))}
      </section>

      <div className="flex flex-col gap-6 xl:flex-row">
        <section
          aria-label={`${year}`}
          className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-6 gap-y-5"
        >
          {Array.from({ length: 12 }, (_, month) => (
            <Month
              key={month}
              year={year}
              month={month}
              today={today}
              holders={holders}
              inRange={inRange}
              selectedId={selected?.id}
              onDay={clickDay}
            />
          ))}
        </section>

        <aside className="xl:w-80 xl:shrink-0">
          <div className="flex flex-col gap-4 rounded-xl border p-4 xl:sticky xl:top-6">
            {selected ? (
              <Detail
                timeOff={selected}
                onDone={() => setSelection({ kind: "none" })}
              />
            ) : selection.kind === "range" ? (
              <Composer
                key={`${selection.start}:${selection.end}`}
                start={selection.start}
                end={selection.end ?? selection.start}
                picking={selection.end === null}
                onDone={(entered) =>
                  setSelection(
                    entered
                      ? { kind: "timeOff", id: entered.id }
                      : { kind: "none" },
                  )
                }
              />
            ) : (
              <>
                <p className="font-medium">Ask for time off</p>
                <p className="text-sm text-muted-foreground">
                  Click the first day on the calendar, then the last. Or click
                  time off you already have to see it, change it or cancel it.
                </p>
              </>
            )}
            <Legend />
          </div>
        </aside>
      </div>
    </main>
  );
}

function Month({
  year,
  month,
  today,
  holders,
  inRange,
  selectedId,
  onDay,
}: {
  year: number;
  month: number;
  today: Iso;
  holders: Map<string, TimeOff>;
  inRange: (day: Iso) => boolean;
  selectedId: string | undefined;
  onDay: (day: Iso) => void;
}) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const first = `${year}-${pad(month + 1)}-01`;
  const last = addDays(
    month === 11 ? `${year + 1}-01-01` : `${year}-${pad(month + 2)}-01`,
    -1,
  );
  return (
    <div>
      <h2 className="mb-1.5 text-sm font-medium">{fmtMonth(first)}</h2>
      <div className="grid grid-cols-7 gap-px text-center text-xs">
        {["M", "T", "W", "T", "F", "S", "S"].map((letter, index) => (
          <span key={index} className="pb-1 text-muted-foreground">
            {letter}
          </span>
        ))}
        {Array.from({ length: weekdayOf(first) }, (_, index) => (
          <span key={`pad${index}`} />
        ))}
        {eachDay(first, last).map((day) => {
          const kind = dayKind(day);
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
                  t.id === selectedId && "shadow-[inset_0_-3px_0_var(--color-foreground)]",
                )}
              />
            );
          const settled = (t: TimeOff | undefined) =>
            t && t.state !== "Requested";
          return (
            <button
              key={day}
              type="button"
              onClick={() => onDay(day)}
              title={[
                fmtFull(day),
                kind.kind === "holiday" || kind.kind === "closure"
                  ? kind.name
                  : kind.kind === "working"
                    ? kind.note
                    : undefined,
                am && `${typeOf(am.typeId).name} (${am.state})`,
                pm && pm !== am && `${typeOf(pm.typeId).name} (${pm.state})`,
              ]
                .filter(Boolean)
                .join(" · ")}
              className={cn(
                "relative h-8 text-xs tabular-nums hover:bg-muted",
                kind.kind === "weekend" && "text-muted-foreground/50",
                kind.kind === "holiday" && "bg-muted text-muted-foreground",
                kind.kind === "closure" &&
                  "bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_4px,transparent_4px_8px)] text-muted-foreground",
                inRange(day) && "bg-primary/20 hover:bg-primary/30",
              )}
            >
              {half(am, "left-0")}
              {half(pm, "right-0")}
              <span
                className={cn(
                  "relative",
                  settled(am) &&
                    settled(pm) &&
                    kind.kind === "working" &&
                    "font-medium text-white",
                  day === today &&
                    "rounded-full px-1.5 py-0.5 ring-2 ring-primary",
                )}
              >
                {Number(day.slice(8))}
              </span>
              {kind.kind === "holiday" && (
                <span className="absolute top-0.5 right-0.5 size-1 rounded-full bg-foreground/50" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The request the selected days make, in the panel. */
function Composer({
  start,
  end,
  picking,
  onDone,
}: {
  start: Iso;
  end: Iso;
  picking: boolean;
  onDone: (entered?: TimeOff) => void;
}) {
  const store = useStore();
  const { draft, set, result } = useDraft(
    // Days gone can only be Absence.
    blankDraft(start < store.today ? "sick" : "annual", start, end),
  );
  const type = typeOf(draft.typeId);
  const mayBeOpen = !type.approval && draft.start <= store.today;
  return (
    <div className="flex flex-col gap-3">
      <p className="font-medium">
        {start === end ? fmtFull(start) : `${fmtFull(start)} – ${fmtFull(end)}`}
      </p>
      {picking && (
        <p className="text-xs text-muted-foreground">
          Click a last day on the calendar for more than one day.
        </p>
      )}
      <TypeSelect value={draft.typeId} onChange={(typeId) => set({ typeId })} />
      <HalfDays draft={draft} set={set} />
      {mayBeOpen && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.end === null}
            onChange={(event) =>
              set({
                end: event.target.checked ? null : end,
                untilMidday: false,
              })
            }
          />
          I don’t know when I’ll be back
        </label>
      )}
      <Outcome draft={draft} />
      <div className="flex gap-2">
        <Button
          disabled={result.errors.length > 0}
          onClick={() => onDone(store.enter(draft))}
        >
          {submitLabel(draft.typeId)}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          Clear
        </Button>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <ul className="flex flex-col gap-1.5 border-t pt-3 text-xs text-muted-foreground">
      {types.map((type) => (
        <li key={type.id} className="flex items-center gap-2">
          <TypeDot typeId={type.id} />
          {type.name}
        </li>
      ))}
      <li className="flex items-center gap-2">
        <span className="h-2.5 w-4 border-y border-dashed border-amber-500 bg-emerald-500/25" />
        Requested, awaiting a decision
      </li>
      <li className="flex items-center gap-2">
        <span className="relative h-2.5 w-4 bg-muted">
          <span className="absolute top-0 right-0 size-1 rounded-full bg-foreground/50" />
        </span>
        Holiday
      </li>
      <li className="flex items-center gap-2">
        <span className="h-2.5 w-4 bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_4px,transparent_4px_8px)] ring-1 ring-border" />
        Closure
      </li>
      <li>Half days fill half a cell.</li>
    </ul>
  );
}
