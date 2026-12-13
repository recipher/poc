/**
 * PROTOTYPE (#659) variant B, "Balances and list": the page answers "how
 * much have I got, and what's coming up". Balances lead as cards. Asking is
 * two buttons, Request leave and Report absence, each a dialog with date
 * pickers. Time off is a list in sections (awaiting a decision, now, coming
 * up, gone by), each row opening in place to its History and actions. The
 * calendar is a small companion: this month and the next two.
 */
import { CalendarDaysIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@poc/ui/components/card";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { EmptyState } from "@poc/ui/components/empty-state";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  type Family,
  type Iso,
  type TimeOff,
  addDays,
  balances,
  countOf,
  dayKind,
  days,
  eachDay,
  fmtMonth,
  held,
  rangeText,
  typeOf,
  weekdayOf,
  worker,
  yearOf,
} from "./model";
import {
  BalanceBar,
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
  whenOf,
} from "./shared";

export default function VariantB() {
  const { all, today } = useStore();
  const [asking, setAsking] = useState<Family | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const year = yearOf(today);
  const by = (when: ReturnType<typeof whenOf>, requested: boolean) =>
    all
      .filter(
        (t) =>
          (t.state === "Requested") === requested &&
          (requested || whenOf(t, today) === when),
      )
      .sort((a, b) => a.start.localeCompare(b.start));
  const sections = [
    { title: "Awaiting a decision", items: by("upcoming", true) },
    { title: "Now", items: by("now", false) },
    { title: "Coming up", items: by("upcoming", false) },
    { title: "Gone by", items: by("past", false).reverse() },
    { title: "Declined and cancelled", items: by("closed", false).reverse() },
  ].filter((section) => section.items.length > 0);

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">My time</h1>
          <p className="text-sm text-muted-foreground">
            {worker.name} · {worker.account} · {worker.countryName}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setAsking("Absence")}>
            Report absence
          </Button>
          <Button onClick={() => setAsking("Leave")}>Request leave</Button>
        </div>
      </header>

      <section
        aria-label="Balances"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {balances(year, all, today).map((balance) => (
          <Card key={balance.type.id} size="sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TypeDot typeId={balance.type.id} />
                {balance.type.name}
              </CardTitle>
              <CardDescription>1 Jan – 31 Dec {year}</CardDescription>
            </CardHeader>
            <CardContent>
              <p>
                <span className="text-3xl font-semibold tabular-nums">
                  {balance.remaining}
                </span>{" "}
                <span className="text-muted-foreground">
                  days left of {balance.entitlement}
                </span>
              </p>
              <BalanceBar balance={balance} />
              <dl className="grid grid-cols-3 gap-2 text-xs">
                {(
                  [
                    ["Taken", balance.taken],
                    ["Booked", balance.booked],
                    ["Awaiting a decision", balance.pending],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-sm font-medium tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="flex flex-col gap-8 lg:flex-row">
        <section
          aria-label="Time off"
          className="flex min-w-0 flex-1 flex-col gap-6"
        >
          {sections.length === 0 && (
            <EmptyState icon={CalendarDaysIcon}>No time off yet.</EmptyState>
          )}
          {sections.map((section) => (
            <div key={section.title}>
              <h2 className="mb-2 text-sm font-medium text-muted-foreground">
                {section.title}
              </h2>
              <ul className="divide-y rounded-lg border">
                {section.items.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      aria-expanded={open === t.id}
                      onClick={() => setOpen(open === t.id ? null : t.id)}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted/50"
                    >
                      <TypeDot typeId={t.typeId} />
                      <span className="w-40 shrink-0 font-medium">
                        {typeOf(t.typeId).name}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {rangeText(t)}
                      </span>
                      <span className="w-16 shrink-0 text-right text-muted-foreground tabular-nums">
                        {days(countOf(t, all, today))}
                      </span>
                      <span className="flex w-24 shrink-0 justify-end">
                        <StateBadge state={t.state} />
                      </span>
                    </button>
                    {open === t.id && (
                      <div className="border-t bg-muted/20 px-3 py-3 pl-8">
                        <Detail timeOff={t} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <aside
          aria-label="Calendar"
          className="flex flex-col gap-5 lg:w-60 lg:shrink-0"
        >
          {[0, 1, 2].map((offset) => (
            <MiniMonth key={offset} today={today} offset={offset} all={all} />
          ))}
          <p className="text-xs text-muted-foreground">
            Greyed days are weekends, Holidays in {worker.region} and{" "}
            {worker.account}’s Closures: they don’t count.
          </p>
        </aside>
      </div>

      {asking && <Ask family={asking} onClose={() => setAsking(null)} />}
    </main>
  );
}

function MiniMonth({
  today,
  offset,
  all,
}: {
  today: Iso;
  offset: number;
  all: TimeOff[];
}) {
  const index = yearOf(today) * 12 + Number(today.slice(5, 7)) - 1 + offset;
  const pad = (n: number) => String(n).padStart(2, "0");
  const first = `${Math.floor(index / 12)}-${pad((index % 12) + 1)}-01`;
  const last = addDays(
    `${Math.floor((index + 1) / 12)}-${pad(((index + 1) % 12) + 1)}-01`,
    -1,
  );
  const holders = held(all, today);
  return (
    <div>
      <h2 className="mb-1 text-sm font-medium">
        {fmtMonth(first)} {first.slice(0, 4)}
      </h2>
      <div className="grid grid-cols-7 text-center text-xs">
        {Array.from({ length: weekdayOf(first) }, (_, pad) => (
          <span key={`pad${pad}`} />
        ))}
        {eachDay(first, last).map((day) => {
          const kind = dayKind(day);
          const t = holders.get(`${day}:am`) ?? holders.get(`${day}:pm`);
          return (
            <span
              key={day}
              title={
                kind.kind === "holiday" || kind.kind === "closure"
                  ? kind.name
                  : t && `${typeOf(t.typeId).name} (${t.state})`
              }
              className={cn(
                "m-px rounded py-1 tabular-nums",
                kind.kind !== "working" && "bg-muted text-muted-foreground/60",
                t &&
                  kind.kind === "working" &&
                  (t.state === "Requested"
                    ? cn(
                        typeColour[t.typeId]!.soft,
                        "outline outline-amber-500 outline-dashed",
                      )
                    : cn(typeColour[t.typeId]!.solid, "text-white")),
                day === today && "font-bold underline",
              )}
            >
              {Number(day.slice(8))}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Request leave or Report absence: a dialog, the Family fixed by the button. */
function Ask({ family, onClose }: { family: Family; onClose: () => void }) {
  const store = useStore();
  const { today } = store;
  const leave = family === "Leave";
  const { draft, set, result, type } = useDraft(
    blankDraft(leave ? "annual" : "sick", leave ? addDays(today, 1) : today),
  );
  const mayBeOpen = !type.approval && draft.start <= today;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {leave ? "Request leave" : "Report absence"}
          </DialogTitle>
          <DialogDescription>
            {leave
              ? "Time off you’re planning, asked for before you take it."
              : "Time off that wasn’t planned, like being ill. Tell us when it started."}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Type
            <TypeSelect
              family={family}
              value={draft.typeId}
              onChange={(typeId) => set({ typeId })}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              First day
              <DatePicker
                name="start"
                required
                value={draft.start}
                onValueChange={(start) =>
                  set({
                    start,
                    end:
                      draft.end !== null && draft.end < start
                        ? start
                        : draft.end,
                  })
                }
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Last day
              <DatePicker
                name="end"
                required={!mayBeOpen}
                placeholder={mayBeOpen ? "Not sure yet" : "Pick a date"}
                value={draft.end ?? ""}
                min={draft.start}
                onValueChange={(end) =>
                  set({
                    end: end || null,
                    untilMidday: end ? draft.untilMidday : false,
                  })
                }
              />
            </label>
          </div>
          {mayBeOpen && draft.end !== null && (
            <p className="-mt-2 text-xs text-muted-foreground">
              Still off? Clear the last day and end it when you’re back.
            </p>
          )}
          <HalfDays draft={draft} set={set} />
          <div className="rounded-md bg-muted/50 p-3">
            <Outcome draft={draft} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Never mind
          </Button>
          <Button
            disabled={result.errors.length > 0}
            onClick={() => {
              store.enter(draft);
              onClose();
            }}
          >
            {submitLabel(draft.typeId)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
