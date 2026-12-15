/**
 * PROTOTYPE, throwaway (#803). B: each Arrival is a panel of its own on the
 * page, headed by what and when, with every Type it may be taken in as a
 * line on its own Window. Leave is asked for inside the panel, drawn on the
 * line as it's entered. The Approver decides on the same panel.
 */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import { dayNumber, shortDayText } from "../../lib/days";
import { typeColour } from "../../lib/type-colours";
import { HostPage } from "./host";
import {
  allowanceOf,
  amountText,
  type Arrival,
  arrivalText,
  arrivalTypes,
  type ArrivalType,
  dateOf,
  judge,
  leftOf,
  outsideWindow,
  shown,
  standingOf,
} from "./model";
import {
  ActualDate,
  amber,
  ArrivalFields,
  DecideButtons,
  Dot,
  emptyArrival,
  JudgedLines,
  LeftText,
  muted,
  SpanFields,
  WhichArrival,
  WhoSees,
} from "./parts";
import { newId, type NewArrival, useStore } from "./store";

/** A Type's Window as a line: its Leave, the Arrival's date and today. */
function WindowLine({
  arrival,
  type,
  draft,
}: {
  arrival: Arrival;
  type: ArrivalType;
  draft?: { firstDay: string; lastDay: string } | undefined;
}) {
  const { leave, today } = useStore();
  const { window } = leftOf(arrival, type, leave, today);
  const held = standingOf(arrival, type, leave);
  const drawn = [...held, ...(draft ? [draft] : [])];
  const min = [window.opens, ...drawn.map((l) => l.firstDay)].sort()[0]!;
  const max = [window.closes, ...drawn.map((l) => l.lastDay)].sort().at(-1)!;
  const whole = dayNumber(max) - dayNumber(min) + 1;
  const at = (d: string) => ((dayNumber(d) - dayNumber(min)) / whole) * 100;
  const box = (first: string, last: string) => ({
    left: `${at(first)}%`,
    width: `max(4px, ${((dayNumber(last) - dayNumber(first) + 1) / whole) * 100}%)`,
  });
  const mark = (d: string, className: string, label: string) =>
    d >= min && d <= max ? (
      <span
        title={label}
        className={cn("absolute -inset-y-1 w-0.5", className)}
        style={{ left: `${at(d)}%` }}
      />
    ) : null;
  const colour = typeColour(type.colour);
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-4">
        <span
          className="absolute inset-y-0 rounded bg-muted"
          style={box(window.opens, window.closes)}
        />
        {held.map((l) => (
          <span
            key={l.id}
            title={`${shortDayText(l.firstDay)} – ${shortDayText(l.lastDay)}`}
            className={cn(
              "absolute inset-y-0 rounded",
              l.state === "requested"
                ? cn("border border-dashed", colour.pale)
                : colour.solid,
            )}
            style={box(l.firstDay, l.lastDay)}
          />
        ))}
        {draft && (
          <span
            className="absolute inset-y-0 rounded border-2 border-foreground"
            style={box(draft.firstDay, draft.lastDay)}
          />
        )}
        {mark(dateOf(arrival), "bg-foreground", "The arrival")}
        {mark(today, "bg-red-500", "Today")}
      </div>
      <div className={cn("flex justify-between text-xs", muted)}>
        <span>from {shortDayText(window.opens)}</span>
        <span>to {shortDayText(window.closes)}</span>
      </div>
    </div>
  );
}

function TypeRow({
  arrival,
  type,
  approver,
  onSent,
}: {
  arrival: Arrival;
  type: ArrivalType;
  approver: boolean;
  /** For a new Arrival, makes it with this first Leave. */
  onSent?: (() => void) | undefined;
}) {
  const { leave, today, add } = useStore();
  const [asking, setAsking] = useState(false);
  const [[firstDay, lastDay], setSpan] = useState(["", ""]);
  const held = standingOf(arrival, type, leave);
  const draft =
    asking && firstDay && lastDay ? { firstDay, lastDay } : undefined;
  const judged = draft
    ? judge(arrival, { typeId: type.id, ...draft }, leave, today)
    : undefined;
  const allowance = allowanceOf(arrival, type);
  return (
    <div className="flex flex-col gap-2 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <Dot type={type} />
          {type.name}
        </span>
        <span className="flex items-center gap-3">
          {held.length > 0 ? (
            <LeftText arrival={arrival} type={type} />
          ) : (
            <span className={muted}>
              {allowance === null
                ? "No limit"
                : `${amountText(type, allowance)}, none asked for`}
            </span>
          )}
          {!asking && (
            <Button size="sm" variant="outline" onClick={() => setAsking(true)}>
              {approver ? "Record" : "Ask for leave"}
            </Button>
          )}
        </span>
      </div>
      <WindowLine arrival={arrival} type={type} draft={draft} />
      {asking && (
        <div className="flex max-w-xl flex-col gap-3 rounded-md border bg-muted/30 p-3">
          <SpanFields
            type={type}
            firstDay={firstDay}
            lastDay={lastDay}
            onChange={(a, b) => setSpan([a, b])}
          />
          {judged && <JudgedLines judged={judged} approver={approver} />}
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!judged || judged.refusals.length > 0}
              onClick={() => {
                const { id, ...rest } = arrival;
                add(
                  id === newId ? (rest as NewArrival) : id,
                  [{ typeId: type.id, firstDay, lastDay }],
                  approver ? "approved" : "requested",
                );
                setAsking(false);
                setSpan(["", ""]);
                onSent?.();
              }}
            >
              {approver ? "Record leave" : "Request leave"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
              Never mind
            </Button>
          </div>
        </div>
      )}
      {approver &&
        held
          .filter((l) => l.state === "requested")
          .map((l) => (
            <div
              key={l.id}
              className="flex flex-col gap-2 rounded-md border border-amber-500/50 bg-amber-500/5 p-3 text-sm"
            >
              <p className="font-medium">
                Asked for {shortDayText(l.firstDay)} – {shortDayText(l.lastDay)}
              </p>
              <JudgedLines
                approver
                judged={judge(
                  arrival,
                  l,
                  leave.filter((o) => o.id !== l.id),
                  today,
                )}
              />
              <DecideButtons ids={[l.id]} />
            </div>
          ))}
    </div>
  );
}

function ArrivalPanel({
  arrival,
  approver,
}: {
  arrival: Arrival;
  approver: boolean;
}) {
  const { leave, today } = useStore();
  const due = !arrival.actual && arrival.expected <= today;
  return (
    <section className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{arrivalText(arrival)}</h2>
        <ActualDate arrival={arrival} approver={approver} prominent={due} />
      </div>
      {outsideWindow(arrival, leave).map((n) => (
        <p key={n} className={`text-sm ${amber}`}>
          {n}
        </p>
      ))}
      {arrivalTypes.map((t) => (
        <TypeRow key={t.id} arrival={arrival} type={t} approver={approver} />
      ))}
    </section>
  );
}

function NewPanel({
  approver,
  onDone,
}: {
  approver: boolean;
  onDone: () => void;
}) {
  const { arrivals, leave } = useStore();
  const hidden = arrivals.filter((a) => !shown(a, leave));
  const [which, setWhich] = useState(newId);
  const [fresh, setFresh] = useState(emptyArrival);
  const arrival: Arrival =
    which === newId
      ? { ...fresh, id: newId }
      : arrivals.find((a) => a.id === which)!;
  return (
    <section className="flex flex-col gap-3 rounded-xl border-2 border-dashed p-4">
      <h2 className="font-medium">Leave for an arrival</h2>
      <div className="flex max-w-xl flex-col gap-3">
        {hidden.length > 0 && (
          <WhichArrival value={which} onChange={setWhich} />
        )}
        {which === newId && (
          <>
            <ArrivalFields value={fresh} onChange={setFresh} />
            <WhoSees approver={approver} />
          </>
        )}
      </div>
      {arrival.expected ? (
        arrivalTypes.map((t) => (
          <TypeRow
            key={t.id}
            arrival={arrival}
            type={t}
            approver={approver}
            onSent={onDone}
          />
        ))
      ) : (
        <p className={`text-sm ${muted}`}>
          Give the date to see what leave there is, and when it can be taken.
        </p>
      )}
      <div>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

export function VariantB({ approver }: { approver: boolean }) {
  const { arrivals, leave } = useStore();
  const [adding, setAdding] = useState(false);
  return (
    <HostPage
      approver={approver}
      action={
        <span className="flex gap-2">
          <Button variant="outline" onClick={() => setAdding(true)}>
            Leave for a new arrival
          </Button>
          <Button disabled title="As today, for every other Type">
            {approver ? "Record time off" : "Request time off"}
          </Button>
        </span>
      }
    >
      {adding && (
        <NewPanel approver={approver} onDone={() => setAdding(false)} />
      )}
      {arrivals
        .filter((a) => shown(a, leave))
        .map((a) => (
          <ArrivalPanel key={a.id} arrival={a} approver={approver} />
        ))}
    </HostPage>
  );
}
