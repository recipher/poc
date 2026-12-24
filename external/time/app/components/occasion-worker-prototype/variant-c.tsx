/**
 * PROTOTYPE, throwaway. C: drawn along time. Each Occasion or Rolling
 * period is a line of days; the form is two panes, what it does redrawn
 * as it's filled in; the Approver opens a Case to read it.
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
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";

import {
  addDays,
  addMonths,
  datesText,
  dayNumber,
  isIsoDate,
  isoOf,
  shortDayText,
} from "../../lib/days";
import { typeColour } from "../../lib/type-colours";
import { Field } from "../time-off-form";
import {
  type Effect,
  effectOf,
  occasionViews,
  type OccasionView,
  type RollingView,
  rollingView,
  text,
  today,
} from "./model";
import {
  amber,
  bandsOf,
  deadlineWords,
  type DecideProps,
  DecideButtons,
  Dot,
  type FormProps,
  isNew,
  leftWords,
  muted,
  sendLabel,
  type StripProps,
  Timeline,
  totalsText,
  useAsk,
} from "./parts";

const from = "2026-01-01";
const to = "2027-12-31";

/** What could be taken on each day to come, drag to read one. */
function Reader({ view }: { view: RollingView }) {
  const [on, setOn] = useState(today);
  const first = dayNumber(today);
  const days = Array.from({ length: 106 }, (_, i) => isoOf(first + i * 4));
  const lefts = days.map((d) => view.leftOn(d));
  const most = Math.max(view.counting.allowance, ...lefts);
  const left = view.leftOn(on);
  const t = (n: number) => text(n, view.type.unit);
  return (
    <div className="flex flex-col gap-1">
      <p>
        On{" "}
        <strong className="font-semibold">
          {on === today ? "today" : shortDayText(on)}
        </strong>
        :{" "}
        <strong className={cn("font-semibold", left < 0 && "text-destructive")}>
          {left < 0 ? `${t(-left)} over` : `${t(left)} could be taken`}
        </strong>
      </p>
      <div aria-hidden className="flex h-10 items-end gap-px">
        {days.map((d, i) => (
          <span
            key={d}
            className={cn(
              "flex-1",
              lefts[i]! < 0
                ? "bg-destructive"
                : typeColour(view.type.colour).solid,
              on >= d && on < addDays(d, 4) ? "" : "opacity-40",
            )}
            style={{
              height: `${Math.max(4, (Math.max(0, lefts[i]!) / most) * 100)}%`,
            }}
          />
        ))}
      </div>
      <input
        type="range"
        aria-label="Read what could be taken on a day"
        min={first}
        max={first + 423}
        value={dayNumber(on)}
        onChange={(e) => setOn(isoOf(Number(e.target.value)))}
        className="w-full"
      />
    </div>
  );
}

function OccasionLine({ view, team }: { view: OccasionView; team: boolean }) {
  const [shown, setShown] = useState(!team);
  const { occasion, type } = view;
  return (
    <li className="grid gap-x-6 gap-y-1 py-3 md:grid-cols-[18rem_1fr_9rem]">
      <span>
        <span className="flex items-center gap-2 font-medium">
          <Dot type={type} />
          {type.name}
        </span>
        <span className={cn("block", muted)}>
          {shortDayText(occasion.date)}
          {occasion.caseName &&
            (shown ? (
              `: ${occasion.caseName}`
            ) : (
              <>
                {" · "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => setShown(true)}
                >
                  Show what it’s for
                </button>
              </>
            ))}
        </span>
      </span>
      <Timeline
        days={view.days}
        colour={type.colour}
        from={from}
        to={to}
        shade={[{ start: occasion.date, end: view.lastDay ?? to }]}
      />
      <span className="md:text-right">
        <strong
          className={cn(
            "font-semibold",
            (view.left ?? 0) < 0 && "text-destructive",
          )}
        >
          {leftWords(view)}
        </strong>
        <span className={cn("block", muted)}>
          {deadlineWords(view) ?? "No Deadline"}
        </span>
      </span>
    </li>
  );
}

export function StripC({ person, state, team }: StripProps) {
  return (
    <section className="rounded-xl border px-4 text-sm">
      <ul className="divide-y">
        {person.types.map((type) => {
          if (type.counting.per !== "rolling") return null;
          const view = rollingView(person, state, type);
          return (
            <li
              key={type.id}
              className="grid gap-x-6 gap-y-3 py-3 md:grid-cols-[18rem_1fr]"
            >
              <span>
                <span className="flex items-center gap-2 font-medium">
                  <Dot type={type} />
                  {type.name}
                </span>
                <span className={cn("block", muted)}>
                  {text(view.counting.allowance, type.unit)} in{" "}
                  {view.counting.direction === "backward"
                    ? "any 12 months"
                    : "12 months from the first day taken"}
                </span>
                {view.adjustments.map(({ adjustment, until }) => (
                  <span key={until} className={cn("block", muted)}>
                    and {text(adjustment.amount, type.unit)} more until{" "}
                    {shortDayText(until)}
                  </span>
                ))}
              </span>
              <div className="flex flex-col gap-3">
                <Timeline
                  days={view.days}
                  colour={type.colour}
                  from={from}
                  to={to}
                  shade={bandsOf(view)}
                />
                <Reader view={view} />
              </div>
            </li>
          );
        })}
        {occasionViews(person, state)
          .filter((v) => v.days.length > 0)
          .map((view) => (
            <OccasionLine key={view.occasion.id} view={view} team={team} />
          ))}
      </ul>
    </section>
  );
}

/** What it does, drawn: its days among the others that count with them. */
function Drawn({
  effect,
  asked,
  on,
}: {
  effect: Effect;
  asked: string;
  on: string;
}) {
  const { view, rolling, type } = effect;
  const over = rolling?.days.filter((d) => d.over > 0).at(-1)?.date;
  return (
    <div className="flex flex-col gap-2">
      {(view ?? rolling) && (
        <Timeline
          days={(view ?? rolling)!.days}
          colour={type.colour}
          asked={asked}
          from={view ? addMonths(view.occasion.date, -1) : from}
          to={view ? addMonths(view.lastDay ?? on, 3) : to}
          shade={
            view
              ? [
                  {
                    start: view.occasion.date,
                    end: view.lastDay ?? addMonths(on, 3),
                  },
                ]
              : bandsOf(rolling!, over ?? on)
          }
        />
      )}
      <p>{effect.leaves}</p>
      {effect.notes.map((n) => (
        <p key={n} className={muted}>
          {n}
        </p>
      ))}
      {effect.warnings.map((w) => (
        <p key={w.text} className={amber}>
          {w.text}
        </p>
      ))}
    </div>
  );
}

export function FormC(props: FormProps) {
  const { person, state, team, onSend, onCancel } = props;
  const id = useId();
  const ask = useAsk(props, false);
  const known = occasionViews(person, state);
  const [what, setWhat] = useState("");
  const choose = (value: string) => {
    setWhat(value);
    const [typeId, which, caseName] = value.split("|");
    ask.setType(typeId!);
    ask.setWhich(which!);
    ask.setCaseName(caseName ?? "");
  };
  return (
    <div className="grid gap-6 text-sm md:grid-cols-2">
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field id={`${id}-first`} label="First day">
            <DatePicker
              id={`${id}-first`}
              name="firstDay"
              value={ask.span.firstDay}
              onValueChange={ask.setFirst}
            />
          </Field>
          <Field id={`${id}-last`} label="Last day">
            <DatePicker
              id={`${id}-last`}
              name="lastDay"
              value={ask.span.lastDay}
              onValueChange={ask.setLast}
            />
          </Field>
        </div>
        <Field id={`${id}-what`} label="For">
          <Select value={what} onValueChange={choose}>
            <SelectTrigger id={`${id}-what`} className="w-full">
              <SelectValue placeholder="Choose" />
            </SelectTrigger>
            <SelectContent>
              {known.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Already here</SelectLabel>
                  {known.map((v) => (
                    <SelectItem
                      key={v.occasion.id}
                      value={`${v.type.id}|${v.occasion.id}`}
                    >
                      {v.name}, {shortDayText(v.occasion.date)} ({leftWords(v)})
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {person.types.map((type) => (
                <SelectGroup key={type.id}>
                  <SelectLabel>{type.name}</SelectLabel>
                  {type.counting.per === "occasion" &&
                  "cases" in type.counting ? (
                    type.counting.cases.map((c) => (
                      <SelectItem
                        key={c.name}
                        value={`${type.id}|${isNew}|${c.name}`}
                      >
                        {known.length > 0 && "New: "}
                        {c.name}
                      </SelectItem>
                    ))
                  ) : (
                    <SelectItem
                      value={`${type.id}|${type.counting.per === "occasion" ? isNew : ""}`}
                    >
                      {type.name}
                    </SelectItem>
                  )}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {ask.makingNew && what && (
          <Field id={`${id}-date`} label="The day it happens or began">
            <DatePicker
              id={`${id}-date`}
              name="date"
              value={ask.date}
              onValueChange={ask.setDate}
            />
          </Field>
        )}
        <p className={muted}>
          {team ? "The Worker and their" : "You and your"} Approvers see what
          it’s for. On the Approver’s page it stays closed until they open it.
        </p>
      </div>
      <section className="flex flex-col gap-2 rounded-md border bg-muted/30 p-3">
        <h3 className="font-medium">
          {ask.effect
            ? text(ask.effect.counted, ask.effect.type.unit)
            : "What it does"}
        </h3>
        {ask.effect ? (
          <Drawn
            effect={ask.effect}
            asked={ask.piece!.id}
            on={ask.span.lastDay}
          />
        ) : (
          <p className="text-muted-foreground">
            {isIsoDate(ask.span.firstDay)
              ? "Say what it’s for, and this shows the days it counts and what’s left."
              : "Give the days and what they’re for."}
          </p>
        )}
      </section>
      <div className="flex justify-end gap-2 md:col-span-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          disabled={!ask.piece}
          onClick={() => onSend(ask.piece!, ask.fresh)}
        >
          {sendLabel(ask.type, team)}
        </Button>
      </div>
    </div>
  );
}

export function DecideC({ person, state, piece, onDecide }: DecideProps) {
  const effect = effectOf(person, state, piece);
  const { view, type } = effect;
  const others = view
    ? occasionViews(person, state).filter(
        (v) => v.occasion.id !== view.occasion.id && v.type.id === type.id,
      )
    : [];
  const [shown, setShown] = useState(false);
  return (
    <article className="grid gap-4 rounded-lg border border-amber-500/50 p-4 text-sm md:grid-cols-[16rem_1fr]">
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-2 font-medium">
          <Dot type={type} />
          {type.name}
        </p>
        <p>
          {datesText(piece.firstDay, piece.lastDay)}
          <span className="text-muted-foreground">
            {" "}
            · {text(effect.counted, type.unit)}
          </span>
        </p>
        {view?.occasion.caseName &&
          (shown ? (
            <p>
              {view.name}, {shortDayText(view.occasion.date)}
            </p>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => setShown(true)}
            >
              Show what it’s for
            </Button>
          ))}
        <DecideButtons piece={piece} onDecide={onDecide} />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <Drawn effect={effect} asked={piece.id} on={piece.lastDay} />
        {shown &&
          others.map((v) => (
            <p key={v.occasion.id} className={muted}>
              Also: {v.name}, {shortDayText(v.occasion.date)},{" "}
              {totalsText(v.totals, type.unit)}
            </p>
          ))}
      </div>
    </article>
  );
}
