/**
 * PROTOTYPE (#659) variant C, "Ledger": no grid at all. The year reads top
 * to bottom as one statement, like a bank's: the Entitlement at the top,
 * then every piece of time off, Holiday and Closure in date order, each
 * counted one taking from a running balance down the right. Asking is a
 * sentence that's always there, and what it would be shows as a ghost line
 * in its place in the year before it's sent.
 */
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";

import {
  type Iso,
  type TimeOff,
  addDays,
  countedDays,
  dayKind,
  days,
  eachDay,
  fmtDay,
  fmtMonth,
  isLive,
  rangeText,
  typeOf,
  types,
  worker,
  yearOf,
} from "./model";
import {
  Detail,
  HalfDays,
  Outcome,
  StateBadge,
  TypeDot,
  TypeSelect,
  blankDraft,
  submitLabel,
  typeColour,
  useDraft,
  useStore,
} from "./shared";

type Row =
  | { kind: "timeOff"; day: Iso; timeOff: TimeOff; ghost?: boolean }
  | { kind: "day"; day: Iso; until: Iso; name: string; closure: boolean }
  | { kind: "today"; day: Iso };

export default function VariantC() {
  const store = useStore();
  const { all, today } = store;
  const year = yearOf(today);
  const counted = types.filter((type) => type.entitlement !== undefined);
  const [ledger, setLedger] = useState(counted[0]!.id);
  const [open, setOpen] = useState<string | null>(null);
  const { draft, set, setDraft, result, type } = useDraft(
    blankDraft("annual", addDays(today, 1)),
  );
  const mayBeOpen = !type.approval && draft.start <= today;
  const ledgerType = typeOf(ledger);

  // The year's rows: time off, the ghost of the draft, Holidays and
  // Closures (runs of one name as one row), and today.
  const ghost: TimeOff = {
    ...draft,
    id: "ghost",
    state: result.becomes,
    history: [],
  };
  const rows: Row[] = [
    ...all
      .filter((t) => yearOf(t.start) === year)
      .map((timeOff) => ({
        kind: "timeOff" as const,
        day: timeOff.start,
        timeOff,
      })),
    ...(result.errors.length === 0 && yearOf(draft.start) === year
      ? [
          {
            kind: "timeOff" as const,
            day: draft.start,
            timeOff: ghost,
            ghost: true,
          },
        ]
      : []),
    { kind: "today" as const, day: today },
  ];
  for (const day of eachDay(`${year}-01-01`, `${year}-12-31`)) {
    const kind = dayKind(day);
    if (kind.kind !== "holiday" && kind.kind !== "closure") continue;
    const last = rows.at(-1)!;
    if (
      last.kind === "day" &&
      last.name === kind.name &&
      last.until === addDays(day, -1)
    ) {
      last.until = day;
    } else {
      rows.push({
        kind: "day",
        day,
        until: day,
        name: kind.name,
        closure: kind.kind === "closure",
      });
    }
  }
  const order = { day: 0, today: 1, timeOff: 2 };
  rows.sort(
    (a, b) => a.day.localeCompare(b.day) || order[a.kind] - order[b.kind],
  );

  // What each row of the ledger's Type takes from this year, and what's left.
  const everything = result.errors.length === 0 ? [...all, ghost] : all;
  let remaining = ledgerType.entitlement!;
  const running = new Map<string, { takes: number; left: number }>();
  for (const row of rows) {
    if (row.kind !== "timeOff") continue;
    const t = row.timeOff;
    if (t.typeId !== ledger || !isLive(t)) continue;
    const takes = countedDays(t, everything, today)
      .filter(({ day }) => yearOf(day) === year)
      .reduce((sum, { amount }) => sum + amount, 0);
    remaining -= takes;
    running.set(t.id, { takes, left: remaining });
  }

  let month = "";
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-6">
      <h1 className="text-2xl font-semibold">My time</h1>

      <section
        aria-label="Ask for time off"
        className="flex flex-col gap-3 rounded-xl border p-4"
      >
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>I’d like</span>
          <TypeSelect
            className="w-52"
            value={draft.typeId}
            onChange={(typeId) => set({ typeId })}
          />
          <span>from</span>
          <DatePicker
            name="start"
            aria-label="First day"
            required
            value={draft.start}
            onValueChange={(start) =>
              set({
                start,
                end:
                  draft.end !== null && draft.end < start ? start : draft.end,
              })
            }
          />
          <span>to</span>
          <DatePicker
            name="end"
            aria-label="Last day"
            required={!mayBeOpen}
            placeholder={mayBeOpen ? "I don’t know yet" : "Pick a date"}
            value={draft.end ?? ""}
            min={draft.start}
            onValueChange={(end) =>
              set({ end: end || null, untilMidday: false })
            }
          />
        </div>
        <HalfDays draft={draft} set={set} />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Outcome draft={draft} />
          <Button
            disabled={result.errors.length > 0}
            onClick={() => {
              const entered = store.enter(draft);
              setOpen(entered.id);
              setDraft(blankDraft(draft.typeId, addDays(today, 1)));
            }}
          >
            {submitLabel(draft.typeId)}
          </Button>
        </div>
      </section>

      <section aria-label={`${year}`} className="flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
          <h2 className="font-medium">
            {year}
            <span className="font-normal text-muted-foreground">
              {" "}
              · {worker.region}, {worker.countryName} · {worker.account}
            </span>
          </h2>
          <div
            className="flex gap-1"
            role="radiogroup"
            aria-label="Balance shown"
          >
            {counted.map((type) => (
              <button
                key={type.id}
                type="button"
                role="radio"
                aria-checked={type.id === ledger}
                onClick={() => setLedger(type.id)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                  type.id === ledger ? "bg-muted" : "text-muted-foreground",
                )}
              >
                <TypeDot typeId={type.id} className="size-2" />
                {type.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-baseline justify-between py-2 text-sm">
          <span className="text-muted-foreground">
            1 Jan · {ledgerType.name} for the year
          </span>
          <span className="font-semibold tabular-nums">
            {days(ledgerType.entitlement!)}
          </span>
        </div>

        {rows.map((row) => {
          const heading =
            fmtMonth(row.day) !== month && (month = fmtMonth(row.day));
          const key =
            row.kind === "timeOff" ? row.timeOff.id : `${row.kind}${row.day}`;
          return (
            <Fragment key={key}>
              {heading && (
                <h3 className="mt-4 border-b pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {heading}
                </h3>
              )}
              {row.kind === "today" && (
                <div className="flex items-center gap-2 py-1.5 text-xs font-medium text-primary">
                  <span className="h-px flex-1 bg-primary" />
                  Today, {fmtDay(row.day)}
                  <span className="h-px flex-1 bg-primary" />
                </div>
              )}
              {row.kind === "day" && (
                <div className="flex items-baseline gap-3 py-1 text-xs text-muted-foreground">
                  <span className="w-28 shrink-0">
                    {fmtDay(row.day)}
                    {row.until !== row.day &&
                      ` – ${fmtDay(row.until).slice(4)}`}
                  </span>
                  <span>
                    {row.name} ·{" "}
                    {row.closure ? `${worker.account} is closed` : "Holiday"}
                  </span>
                </div>
              )}
              {row.kind === "timeOff" && (
                <LedgerRow
                  timeOff={row.timeOff}
                  ghost={row.ghost}
                  running={running.get(row.timeOff.id)}
                  open={open === row.timeOff.id}
                  onToggle={() =>
                    setOpen(open === row.timeOff.id ? null : row.timeOff.id)
                  }
                />
              )}
            </Fragment>
          );
        })}

        <div className="mt-4 flex items-baseline justify-between border-t pt-2 text-sm">
          <span className="text-muted-foreground">
            31 Dec · {ledgerType.name} left, if everything asked for is approved
          </span>
          <span className="font-semibold tabular-nums">{days(remaining)}</span>
        </div>
      </section>
    </main>
  );
}

function LedgerRow({
  timeOff,
  ghost,
  running,
  open,
  onToggle,
}: {
  timeOff: TimeOff;
  ghost: boolean | undefined;
  running: { takes: number; left: number } | undefined;
  open: boolean;
  onToggle: () => void;
}) {
  const live = isLive(timeOff);
  const requested = timeOff.state === "Requested";
  return (
    <div
      className={cn(
        "border-l-4 pl-3",
        ghost
          ? "border-dashed border-primary bg-primary/5"
          : cn("border-transparent", live && typeColour[timeOff.typeId]!.text),
      )}
      style={ghost || !live ? undefined : { borderLeftColor: "currentColor" }}
    >
      <button
        type="button"
        disabled={ghost}
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-3 py-2 text-left text-sm text-foreground enabled:hover:bg-muted/50"
      >
        <span
          className={cn(
            "min-w-0 flex-1",
            !live && "text-muted-foreground line-through",
          )}
        >
          <span className="font-medium">{typeOf(timeOff.typeId).name}</span>
          <span className="text-muted-foreground"> · {rangeText(timeOff)}</span>
        </span>
        {ghost ? (
          <span className="text-xs font-medium text-primary">
            What you’re asking for
          </span>
        ) : (
          <StateBadge state={timeOff.state} />
        )}
        <span
          className={cn(
            "w-14 shrink-0 text-right tabular-nums",
            (requested || ghost) && "text-muted-foreground italic",
          )}
        >
          {running ? `−${running.takes}` : ""}
        </span>
        <span
          className={cn(
            "w-16 shrink-0 text-right font-medium tabular-nums",
            (requested || ghost) && "text-muted-foreground italic",
            running && running.left < 0 && "text-destructive",
          )}
        >
          {running ? `${running.left} left` : ""}
        </span>
      </button>
      {open && !ghost && (
        <div className="pb-3 text-foreground">
          <Detail timeOff={timeOff} />
        </div>
      )}
    </div>
  );
}
