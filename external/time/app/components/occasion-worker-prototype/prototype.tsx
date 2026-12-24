/**
 * PROTOTYPE, throwaway: four variants of what a Worker and their
 * Approvers see of per-Occasion and rolling leave, `?variant=A|B|C|D`, on
 * stand-ins for My time off and a Worker's page in Team, with
 * `?person=es|gb|nl`, `?view=worker|team` and `?asked=0|1` (a request
 * waiting). In memory only.
 */
import { Button } from "@poc/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { useState } from "react";
import { useSearchParams } from "react-router";

import { datesText, shortDayText } from "../../lib/days";
import { PrototypeSwitcher } from "../prototype-switcher";
import { BalancesStrip, type ShownBalance } from "../balances-strip";
import type { ShownArrivalCard } from "../arrival-card";
import { StateBadge } from "../state-badge";
import { CalendarKey, YearCalendar } from "../year-calendar";
import {
  occasionView,
  type Occasion,
  people,
  type Person,
  type Piece,
  rollingView,
  standing,
  type State,
  text,
  today,
  totals,
  typeOf,
  yearDays,
} from "./model";
import { amber, Dot, muted } from "./parts";
import { DecideA, FormA, StripA } from "./variant-a";
import { DecideB, FormB, StripB } from "./variant-b";
import { DecideC, FormC, StripC } from "./variant-c";

const variants = [
  { key: "A", name: "As an Arrival is today" },
  { key: "B", name: "What happened first" },
  { key: "C", name: "Drawn along time" },
  { key: "D", name: "B’s cards, A’s form" },
];
const parts = {
  A: { Strip: StripA, Form: FormA, Decide: DecideA },
  B: { Strip: StripB, Form: FormB, Decide: DecideB },
  C: { Strip: StripC, Form: FormC, Decide: DecideC },
  D: { Strip: StripB, Form: FormA, Decide: DecideB },
};

function annualBalance(
  person: Person,
  state: State,
  year: number,
): ShownBalance {
  const type = typeOf(person, "annual");
  const { allowance } = type.counting as { allowance: number };
  const total = totals(yearDays(person, state, type, String(year)));
  return {
    type: { id: type.id, name: type.name, family: "leave" },
    unit: "days",
    year,
    bounds: { start: `${year}-01-01`, end: `${year}-12-31` },
    entitlement: { days: allowance, allowance } as ShownBalance["entitlement"],
    ...total,
    left: allowance - total.taken - total.booked - total.awaiting,
    colour: type.colour,
    strip: [],
  };
}
const birthCard = {
  arrivalId: "birth",
  first: true,
  typeId: "partner",
  typeName: "Partner leave",
  colour: 3,
  arrival: "Birth, 2 Nov 2026",
  unit: "weeks",
  allowance: 5,
  taken: 2,
  booked: 1,
  awaiting: 0,
  left: 2,
  ended: false,
  figure: "2 weeks left",
  of: "of 5",
  when: "Birth, 2 Nov 2026 · by 1 May 2027",
  split: "2 taken · 1 booked · 0 awaiting a decision",
  warning: undefined,
  adjusted: [],
} as unknown as ShownArrivalCard;

function Detail({
  person,
  state,
  piece,
  team,
}: {
  person: Person;
  state: State;
  piece: Piece;
  team: boolean;
}) {
  const type = typeOf(person, piece.typeId);
  const occasion = state.occasions.find(({ id }) => id === piece.occasionId);
  const view = occasion && occasionView(person, state, occasion);
  const days = (
    view
      ? view.days
      : type.counting.per === "rolling"
        ? rollingView(person, state, type).days
        : yearDays(person, state, type, piece.firstDay.slice(0, 4))
  ).filter((d) => d.pieceId === piece.id);
  const over = days.reduce((n, d) => n + d.over, 0);
  const approved = state.pieces.some(
    (p) =>
      p.occasionId === occasion?.id &&
      (p.state === "approved" || p.state === "recorded"),
  );
  const may = team || !approved || !type.approval;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 font-medium">
          <Dot type={type} />
          {type.name}
        </span>
        <StateBadge state={piece.state} />
      </div>
      <p>
        {datesText(piece.firstDay, piece.lastDay)}
        <span className="text-muted-foreground">
          {" · "}
          {text(
            days.reduce((n, d) => n + d.amount, 0),
            type.unit,
          )}
        </span>
      </p>
      {view && (
        <div className="flex items-center justify-between gap-2 rounded-md bg-muted/60 p-2">
          <span>
            {view.name}, {shortDayText(view.occasion.date)}
          </span>
          {may ? (
            <Button size="sm" variant="ghost">
              Put it right
            </Button>
          ) : (
            <span className={muted}>
              Approved: an Approver can put it right
            </span>
          )}
        </div>
      )}
      {over > 0 && (
        <p className={amber}>{text(over, type.unit)} of it over the amount.</p>
      )}
      {days.some((d) => d.late) && (
        <p className={amber}>
          After {shortDayText(view!.lastDay!)}, its Deadline.
        </p>
      )}
    </div>
  );
}

function Page({
  person,
  team,
  asked,
  variant,
}: {
  person: Person;
  team: boolean;
  asked: boolean;
  variant: "A" | "B" | "C" | "D";
}) {
  const [state, setState] = useState<State>(() => ({
    occasions: [
      ...person.start.occasions,
      ...(asked ? person.asked.occasions : []),
    ],
    pieces: [...person.start.pieces, ...(asked ? person.asked.pieces : [])],
  }));
  const [composing, setComposing] = useState<{
    firstDay: string;
    lastDay: string;
  }>();
  const [first, setFirst] = useState<string>();
  const [opened, setOpened] = useState<string>();
  const [year, setYear] = useState(2026);
  const { Strip, Form, Decide } = parts[variant];
  const send = (piece: Piece, occasion?: Occasion) => {
    setState((was) => ({
      occasions: occasion ? [...was.occasions, occasion] : was.occasions,
      pieces: [...was.pieces, piece],
    }));
    setComposing(undefined);
  };
  const waiting = state.pieces.filter((p) => p.state === "requested");
  const openedPiece = state.pieces.find(({ id }) => id === opened);
  return (
    <main className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-lg font-semibold">
          {team ? person.name : "My time off"}
        </h1>
        <Button
          size="sm"
          onClick={() => setComposing({ firstDay: "", lastDay: "" })}
        >
          {team ? "Record time off" : "Request time off"}
        </Button>
      </div>
      {/* Today's own cards, for real, and the variant's in one strip with
          them (B) or under them (A and C). */}
      <div
        className={
          variant === "B" || variant === "D"
            ? "flex list-none flex-wrap gap-x-10 gap-y-4 [&>section]:contents [&>section>ul]:contents"
            : "flex flex-col gap-6"
        }
      >
        <BalancesStrip
          balances={[annualBalance(person, state, year)]}
          arrivals={person.key === "nl" ? [birthCard] : []}
          today={today}
          forApprover={team}
        />
        <Strip
          person={person}
          state={state}
          team={team}
          year={variant === "D" ? year : undefined}
        />
      </div>
      {team && (
        <section className="flex flex-col gap-3">
          <h2 className="font-medium">To decide</h2>
          {waiting.length === 0 && (
            <p className="text-sm text-muted-foreground">Nothing waiting.</p>
          )}
          {waiting.map((piece) => (
            <Decide
              key={piece.id}
              person={person}
              state={state}
              piece={piece}
              onDecide={(id, to) =>
                setState((was) => ({
                  ...was,
                  pieces: was.pieces.map((p) =>
                    p.id === id ? { ...p, state: to } : p,
                  ),
                }))
              }
            />
          ))}
        </section>
      )}
      <div className="flex items-center gap-2 text-sm">
        {[2026, 2027].map((y) => (
          <Button
            key={y}
            size="sm"
            variant={y === year ? "secondary" : "ghost"}
            onClick={() => setYear(y)}
          >
            {y}
          </Button>
        ))}
        <span className="text-muted-foreground">
          {first
            ? "Now click the last day."
            : "Click a first and a last day, or time off to open it."}
        </span>
      </div>
      <YearCalendar
        bounds={{ start: `${year}-01-01`, end: `${year}-12-31` }}
        today={today}
        calendar={person.calendar}
        timeOff={state.pieces.filter(standing).map((p) => {
          const type = typeOf(person, p.typeId);
          return {
            ...p,
            typeName: type.name,
            colour: type.colour,
            startsAfternoon: false,
            endsMorning: false,
            unit: type.unit,
          };
        })}
        picked={first ? { firstDay: first } : undefined}
        onPickDay={(date, held) => {
          if (!first && held) return setOpened(held);
          if (!first) return setFirst(date);
          setComposing(
            date < first
              ? { firstDay: date, lastDay: first }
              : { firstDay: first, lastDay: date },
          );
          setFirst(undefined);
        }}
      />
      <CalendarKey types={person.types} />
      <Dialog
        open={composing !== undefined}
        onOpenChange={(open) => !open && setComposing(undefined)}
      >
        <DialogContent
          className={`max-h-[90vh] overflow-y-auto ${variant === "C" ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
        >
          <DialogHeader>
            <DialogTitle>
              {team ? "Record time off" : "Request time off"}
            </DialogTitle>
            <DialogDescription
              className={variant === "B" ? "sr-only" : undefined}
            >
              {variant === "A" || variant === "D"
                ? "Pick a Type and the days: the form says what they count and what happens next."
                : "What it’s for, and the days."}
            </DialogDescription>
          </DialogHeader>
          {composing && (
            <Form
              person={person}
              state={state}
              team={team}
              initial={composing}
              plain={variant === "D"}
              onSend={send}
              onCancel={() => setComposing(undefined)}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={openedPiece !== undefined}
        onOpenChange={(open) => !open && setOpened(undefined)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Time off</DialogTitle>
            <DialogDescription>
              What it is, and what it’s for.
            </DialogDescription>
          </DialogHeader>
          {openedPiece && (
            <Detail
              person={person}
              state={state}
              piece={openedPiece}
              team={team}
            />
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}

export function OccasionWorkerPrototype() {
  const [params, setParams] = useSearchParams();
  const key = params.get("variant");
  const variant = key === "B" || key === "C" || key === "D" ? key : "A";
  const person =
    people.find((p) => p.key === params.get("person")) ?? people[0]!;
  const team = params.get("view") === "team";
  const asked = (params.get("asked") ?? (team ? "1" : "0")) === "1";
  const go = (changes: Record<string, string>) =>
    setParams((was) => {
      const next = new URLSearchParams(was);
      next.delete("asked");
      Object.entries(changes).forEach(([k, v]) => next.set(k, v));
      return next;
    });
  const pill = (label: string, on: boolean, to: Record<string, string>) => (
    <Button
      key={label}
      size="sm"
      variant={on ? "default" : "outline"}
      onClick={() => go(to)}
    >
      {label}
    </Button>
  );
  return (
    <div className="flex flex-col gap-6 pb-16">
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2 text-xs">
        PROTOTYPE: made-up Workers, nothing saved, today is{" "}
        {shortDayText(today)}.
        {people.map((p) => pill(p.name, p === person, { person: p.key }))}
        <span aria-hidden>|</span>
        {pill("As the Worker", !team, { view: "worker" })}
        {pill("As their Approver", team, { view: "team" })}
        <span aria-hidden>|</span>
        {pill("A request waiting", asked, { asked: asked ? "0" : "1" })}
        <span className="basis-full text-muted-foreground">{person.place}</span>
      </div>
      <Page
        key={`${person.key}${team}${asked}${variant}`}
        person={person}
        team={team}
        asked={asked}
        variant={variant}
      />
      <PrototypeSwitcher variants={variants} />
    </div>
  );
}
