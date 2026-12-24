/**
 * PROTOTYPE, throwaway. A: as an Arrival is shown today. A card for each
 * Occasion, one long form, amber lines on the request card; the Case is
 * shown to an Approver everywhere on the Worker's page.
 */
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { useId } from "react";

import { datesText, shortDayText } from "../../lib/days";
import { Field } from "../time-off-form";
import {
  effectOf,
  occasionView,
  occasionViews,
  rollingView,
  text,
  today,
} from "./model";
import {
  amber,
  Bar,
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
  totalsText,
  useAsk,
} from "./parts";

export function StripA({ person, state }: StripProps) {
  return (
    <ul className="flex flex-wrap gap-x-10 gap-y-4">
      {person.types.map((type) => {
        if (type.counting.per !== "rolling") return null;
        const view = rollingView(person, state, type);
        const { direction, allowance } = view.counting;
        const left = view.leftOn(today);
        const t = (n: number) => text(n, type.unit);
        const current = view.periods.find(
          (p) => p.start <= today && p.end >= today,
        );
        const later = view.periods.filter((p) => p.start > today);
        const back = view.changes.filter((c) => c.by > 0);
        const extra = view.adjustments.reduce(
          (n, a) => n + a.adjustment.amount,
          0,
        );
        const counted = view.days.filter((d) => d.date > "2025-12-24");
        return (
          <li key={type.id} className="flex w-80 flex-col gap-1.5 p-1 text-sm">
            <span className="flex items-center gap-2 font-medium">
              <Dot type={type} />
              {type.name}
            </span>
            <span>
              <strong
                className={cn(
                  "text-2xl font-semibold",
                  left < 0 && "text-destructive",
                )}
              >
                {left < 0 ? `${t(-left)} over` : `${t(left)} left`}
              </strong>{" "}
              <span className="text-muted-foreground">
                of {t(allowance + (direction === "backward" ? extra : 0))}
              </span>
            </span>
            <span className={muted}>
              {direction === "backward"
                ? "If taken today, in any 12 months"
                : current
                  ? `${shortDayText(current.start)} – ${shortDayText(current.end)}`
                  : "12 months start with the first day taken"}
            </span>
            <Bar
              of={allowance + extra}
              colour={type.colour}
              total={
                current?.totals ?? {
                  taken: counted
                    .filter((d) => d.date <= today)
                    .reduce((n, d) => n + d.amount, 0),
                  booked: counted
                    .filter((d) => d.date > today && d.state !== "requested")
                    .reduce((n, d) => n + d.amount, 0),
                  awaiting: counted
                    .filter((d) => d.state === "requested")
                    .reduce((n, d) => n + d.amount, 0),
                }
              }
            />
            {back.length > 0 && (
              <span className="text-xs">
                <span className="font-medium">Next back:</span>{" "}
                {back
                  .slice(0, 3)
                  .map((c) => `${t(c.by)} on ${shortDayText(c.date)}`)
                  .join(", ")}
              </span>
            )}
            {later.map((p) => (
              <span key={p.start} className="text-xs">
                <span className="font-medium">
                  From {shortDayText(p.start)}, a new 12 months:
                </span>{" "}
                {t(Math.max(0, p.left))} left
              </span>
            ))}
            {view.adjustments.map(({ adjustment, until }) => (
              <span key={adjustment.date} className={muted}>
                {t(adjustment.amount)} added, counting until{" "}
                {shortDayText(until)}: “{adjustment.reason}”.
              </span>
            ))}
          </li>
        );
      })}
      {occasionViews(person, state)
        .filter((v) => v.days.length > 0)
        .map((view) => (
          <li
            key={view.occasion.id}
            className="flex w-64 flex-col gap-1.5 p-1 text-sm"
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                <Dot type={view.type} />
                {view.type.name}
              </span>
              <strong
                className={cn(
                  "shrink-0 font-semibold",
                  (view.left ?? 0) < 0 && "text-destructive",
                  view.left === null && "font-normal",
                )}
              >
                {leftWords(view)}
              </strong>
            </span>
            <span className={muted}>
              {view.occasion.caseName && `${view.occasion.caseName}, `}
              {shortDayText(view.occasion.date)}
            </span>
            <Bar
              of={view.allowance}
              total={view.totals}
              colour={view.type.colour}
            />
            <span className={muted}>
              {totalsText(view.totals, view.type.unit)}
            </span>
            {deadlineWords(view) && (
              <span className={muted}>{deadlineWords(view)}</span>
            )}
          </li>
        ))}
    </ul>
  );
}

export function FormA(props: FormProps) {
  const { person, state, team, onSend, onCancel, plain } = props;
  const id = useId();
  const ask = useAsk(props);
  const { type, effect } = ask;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <Field id={`${id}-type`} label="Type">
        <Select value={type?.id} onValueChange={ask.setType}>
          <SelectTrigger id={`${id}-type`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {person.types.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {ask.per && ask.existing.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 font-medium">
            {plain ? "Is it for something already here?" : "Which Occasion?"}
          </legend>
          {[...ask.existing.map((o) => o.id), isNew].map((one) => {
            const o = ask.existing.find((x) => x.id === one);
            const view = o && occasionView(person, state, o);
            return (
              <label
                key={one}
                className={cn(
                  "flex cursor-pointer gap-2 rounded-md border px-3 py-2",
                  ask.which === one && "border-primary bg-muted/50",
                )}
              >
                <input
                  type="radio"
                  name="occasion"
                  checked={ask.which === one}
                  onChange={() => ask.setWhich(one)}
                />
                <span>
                  {view
                    ? `${view.name}, ${shortDayText(view.occasion.date)}`
                    : plain
                      ? "No, something new"
                      : "A new one"}
                  {view && (
                    <span className={cn("block", muted)}>
                      {totalsText(view.totals, view.type.unit)} ·{" "}
                      {leftWords(view)}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {ask.makingNew && (
        <>
          {ask.cases.length > 0 && (
            <Field id={`${id}-case`} label={plain ? "What is it for?" : "Case"}>
              <Select value={ask.caseName} onValueChange={ask.setCaseName}>
                <SelectTrigger id={`${id}-case`} className="w-full">
                  <SelectValue
                    placeholder={plain ? "Choose" : "Choose a Case"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {ask.cases.map((c) => (
                    <SelectItem key={c.name} value={c.name}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field
            id={`${id}-date`}
            label={
              plain
                ? "The day it happens or began"
                : "Date it happened or began"
            }
          >
            <DatePicker
              id={`${id}-date`}
              name="date"
              value={ask.date}
              onValueChange={ask.setDate}
            />
          </Field>
          <p className="rounded-md bg-muted/60 p-2 text-xs">
            {plain
              ? `${team ? `${person.name} and all their Approvers` : "All your Approvers"} will see what this is for and its date.${team ? "" : " That’s your Account Owner and Workforce managers, and our Administrators."} Nobody else will.`
              : team
                ? `${person.name} and all their Approvers will see this Occasion. Nobody else will.`
                : "All your Approvers will see this Occasion: its Case and date. That’s your Account Owner and Workforce managers, and our Administrators. Nobody else will."}
          </p>
        </>
      )}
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
      <section className="flex flex-col gap-1 rounded-md border p-3 text-xs">
        {effect ? (
          <>
            <p className="text-sm font-medium">
              {text(effect.counted, effect.type.unit)}
            </p>
            <p>{effect.leaves}</p>
            {effect.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
            {effect.warnings.map((w) => (
              <p key={w.text} className={amber}>
                {w.text}
              </p>
            ))}
          </>
        ) : (
          <p className="text-muted-foreground">
            What it counts and leaves shows here.
          </p>
        )}
      </section>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          disabled={!ask.piece}
          onClick={() => onSend(ask.piece!, ask.fresh)}
        >
          {sendLabel(type, team)}
        </Button>
      </div>
    </div>
  );
}

export function DecideA({ person, state, piece, onDecide }: DecideProps) {
  const effect = effectOf(person, state, piece);
  const { view, type } = effect;
  const others = view
    ? occasionViews(person, state).filter(
        (v) => v.occasion.id !== view.occasion.id && v.type.id === type.id,
      )
    : [];
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/5 p-4 text-sm">
      <div className="flex flex-col gap-0.5">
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
        {view && (
          <p>
            {view.name}, {shortDayText(view.occasion.date)}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground">{effect.leaves}</p>
        {effect.notes.map((n) => (
          <p key={n} className="text-muted-foreground">
            {n}
          </p>
        ))}
        {effect.warnings.map((w) => (
          <p key={w.text} className={amber}>
            {w.text}
            <strong className="font-bold"> · approving it agrees to it</strong>
          </p>
        ))}
      </div>
      {others.length > 0 && (
        <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          <p className="font-medium">Their other Occasions</p>
          {others.map((v) => (
            <p key={v.occasion.id}>
              {v.name}, {shortDayText(v.occasion.date)}:{" "}
              {totalsText(v.totals, type.unit)}
            </p>
          ))}
        </div>
      )}
      <DecideButtons piece={piece} onDecide={onDecide} />
    </article>
  );
}
