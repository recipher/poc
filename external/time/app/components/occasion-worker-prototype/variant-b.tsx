/**
 * PROTOTYPE, throwaway. B: what happened comes first. The form asks it in
 * plain words, a step at a time; one card a Type, its Occasions as rows;
 * a request opens on what there is to check, before and after.
 */
import { ChevronRightIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { DatePicker } from "@poc/ui/components/date-picker";
import { cn } from "@poc/ui/lib/utils";
import { useId, useState } from "react";

import { datesText, shortDayText } from "../../lib/days";
import { Field } from "../time-off-form";
import {
  type CaseDef,
  effectOf,
  occasionView,
  occasionViews,
  type PType,
  rollingView,
  text,
  today,
  totals,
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

/** Rows shown before "and N more". */
const mostRows = 3;

/** Cards as wide and as plain as today's, to sit in one strip with them. */
export function StripB({ person, state, team, year }: StripProps) {
  return (
    <>
      {person.types.map((type) => {
        const t = (n: number) => text(n, type.unit);
        const heading = (
          <span className="flex items-baseline justify-between gap-2">
            <span className="flex items-center gap-2 font-medium">
              <Dot type={type} />
              {type.name}
            </span>
            <span className={muted}>in {type.unit}</span>
          </span>
        );
        if (type.counting.per === "leaveYear") return null;
        if (type.counting.per === "occasion") {
          const views = occasionViews(person, state).filter(
            (v) =>
              v.type.id === type.id &&
              v.days.length > 0 &&
              (!year || v.occasion.date.startsWith(String(year))),
          );
          if (views.length === 0) return null;
          return (
            <li
              key={type.id}
              className="flex w-80 flex-col gap-1.5 p-1 text-sm"
            >
              {heading}
              <span className={muted}>A fresh amount each time</span>
              <ul className="flex flex-col gap-3">
                {views.map((view) => (
                  <li key={view.occasion.id} className="flex flex-col gap-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span>{view.name}</span>
                      <strong
                        className={cn(
                          "shrink-0 font-semibold",
                          (view.left ?? 0) < 0 && "text-destructive",
                          !view.left && "font-normal text-muted-foreground",
                        )}
                      >
                        {leftWords(view)}
                      </strong>
                    </span>
                    <Bar
                      of={view.allowance}
                      total={view.totals}
                      colour={type.colour}
                    />
                    <span className={muted}>
                      {[
                        shortDayText(view.occasion.date),
                        totalsText(view.totals, type.unit),
                        (view.left ?? 0) > 0 && deadlineWords(view),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        }
        const view = rollingView(person, state, type);
        const backward = view.counting.direction === "backward";
        const left = view.leftOn(today);
        const current = view.periods.find(
          (p) => p.start <= today && p.end >= today,
        );
        const rows = backward
          ? view.changes.map((c) => ({
              date: c.date,
              left: c.left,
              why: c.adjusted
                ? `${t(c.adjusted.amount)} added stops counting`
                : c.by > 0
                  ? `${t(c.by)} back`
                  : `${t(-c.by)} fewer`,
            }))
          : view.periods
              .filter((p) => p.start > today)
              .map((p) => ({
                date: p.start,
                left: p.left,
                why: "a new 12 months",
              }));
        const counted = view.days.filter(
          (d) => backward || (current && d.date <= current.end),
        );
        const row = (one: (typeof rows)[number]) => (
          <tr key={one.date}>
            <th className="py-0.5 text-left font-normal">
              {shortDayText(one.date)}
            </th>
            <td
              className={cn("text-right", one.left < 0 && "text-destructive")}
            >
              {one.left < 0 ? `${t(-one.left)} over` : `${t(one.left)} left`}
            </td>
            <td className="pl-3 text-muted-foreground">{one.why}</td>
          </tr>
        );
        return (
          <li key={type.id} className="flex w-80 flex-col gap-1.5 p-1 text-sm">
            {heading}
            <span>
              <strong
                className={cn(
                  "text-2xl font-semibold",
                  left < 0 && "text-destructive",
                )}
              >
                {left < 0 ? `${t(-left)} over` : `${t(left)} left`}
              </strong>
              {left >= 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  of {t(view.capOn(today))}
                </span>
              )}
            </span>
            <span className={muted}>
              {backward
                ? `Today, in any 12 months`
                : current
                  ? `${shortDayText(current.start)} – ${shortDayText(current.end)}`
                  : `12 months start with the first day ${team ? "they" : "you"} take`}
            </span>
            <Bar
              of={view.capOn(today)}
              total={totals(counted)}
              colour={type.colour}
            />
            <span className={muted}>
              {totalsText(totals(counted), type.unit)}
            </span>
            {rows.length > 0 && (
              <table className="w-full text-xs">
                <caption className="text-left font-medium">
                  {backward ? "When that changes" : "After that"}
                </caption>
                <tbody>{rows.slice(0, mostRows).map(row)}</tbody>
              </table>
            )}
            {rows.length > mostRows && (
              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground">
                  and {rows.length - mostRows} more
                </summary>
                <table className="w-full">
                  <tbody>{rows.slice(mostRows).map(row)}</tbody>
                </table>
              </details>
            )}
          </li>
        );
      })}
    </>
  );
}

function Pick({
  title,
  detail,
  onClick,
}: {
  title: string;
  detail?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="flex-1">
        {title}
        {detail && <span className={cn("block", muted)}>{detail}</span>}
      </span>
      <ChevronRightIcon className="size-4 text-muted-foreground" />
    </button>
  );
}
const givesText = (
  setting: Pick<CaseDef, "allowance" | "deadline">,
  type: PType,
) =>
  [
    setting.allowance === null
      ? "As long as it takes"
      : text(setting.allowance, type.unit),
    setting.deadline &&
      `${setting.deadline.kind} within ${setting.deadline.weeks} weeks`,
  ]
    .filter(Boolean)
    .join(", ");

export function FormB(props: FormProps) {
  const { person, state, team, onSend, onCancel } = props;
  const id = useId();
  const ask = useAsk(props, false);
  const [step, setStep] = useState<"what" | "when">("what");
  const { effect } = ask;
  const pick = (type: PType, which: string, caseName = "") => {
    ask.setType(type.id);
    ask.setWhich(which);
    ask.setCaseName(caseName);
    setStep("when");
  };
  const known = occasionViews(person, state);
  if (step === "what")
    return (
      <div className="flex flex-col gap-4 text-sm">
        <div className="divide-y rounded-md border">
          {person.types
            .filter((type) => type.counting.per === "leaveYear")
            .map((type) => (
              <Pick
                key={type.id}
                title={type.name}
                onClick={() => pick(type, "")}
              />
            ))}
        </div>
        {known.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">
              More time for something already here
            </h3>
            <div className="divide-y rounded-md border">
              {known.map((v) => (
                <Pick
                  key={v.occasion.id}
                  title={`${v.name}, ${shortDayText(v.occasion.date)}`}
                  detail={`${totalsText(v.totals, v.type.unit)} · ${leftWords(v)}`}
                  onClick={() => pick(v.type, v.occasion.id)}
                />
              ))}
            </div>
          </section>
        )}
        <section className="flex flex-col gap-1.5">
          <h3 className="font-medium">
            {known.length > 0 ? "Something new" : "What is it for?"}
          </h3>
          <div className="divide-y rounded-md border">
            {person.types.flatMap((type) => {
              const k = type.counting;
              if (k.per === "leaveYear") return [];
              return k.per === "rolling"
                ? [
                    <Pick
                      key={type.id}
                      title={type.name}
                      detail={`${text(k.allowance, type.unit)} in ${k.direction === "backward" ? "any " : ""}12 months`}
                      onClick={() => pick(type, "")}
                    />,
                  ]
                : "single" in k
                  ? [
                      <Pick
                        key={type.id}
                        title={type.name}
                        detail={givesText(k.single, type)}
                        onClick={() => pick(type, isNew)}
                      />,
                    ]
                  : k.cases.map((c) => (
                      <Pick
                        key={type.id + c.name}
                        title={c.name}
                        detail={givesText(c, type)}
                        onClick={() => pick(type, isNew, c.name)}
                      />
                    ));
            })}
          </div>
        </section>
        <p className="rounded-md bg-muted/60 p-2 text-xs">
          Only {team ? `${person.name} and their` : "you and your"} Approvers
          see what it’s for. Pick the closest: it can be put right until it’s
          Approved, and there’s no need to explain.
        </p>
        <div className="flex justify-end">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    );
  const chosen = ask.existing.find((o) => o.id === ask.which);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex items-start justify-between gap-2 rounded-md bg-muted/60 p-3">
        <span>
          <span className="font-medium">
            {(chosen?.caseName ?? ask.caseName) || ask.type?.name}
          </span>
          {chosen && `, ${shortDayText(chosen.date)}`}
          <span className={cn("block", muted)}>
            {chosen
              ? leftWords(occasionView(person, state, chosen))
              : ask.setting && ask.type && givesText(ask.setting, ask.type)}
          </span>
        </span>
        <Button size="sm" variant="ghost" onClick={() => setStep("what")}>
          Change
        </Button>
      </div>
      {ask.makingNew && (
        <Field id={`${id}-date`} label="When did it happen, or when will it?">
          <DatePicker
            id={`${id}-date`}
            name="date"
            value={ask.date}
            onValueChange={ask.setDate}
          />
        </Field>
      )}
      <fieldset>
        <legend className="mb-1.5 font-medium">
          When {team ? "were they" : "do you want to be"} off?
        </legend>
        <div className="grid grid-cols-2 gap-3">
          <DatePicker
            id={`${id}-first`}
            name="firstDay"
            aria-label="First day"
            value={ask.span.firstDay}
            onValueChange={ask.setFirst}
          />
          <DatePicker
            id={`${id}-last`}
            name="lastDay"
            aria-label="Last day"
            value={ask.span.lastDay}
            onValueChange={ask.setLast}
          />
        </div>
      </fieldset>
      {effect && (
        <section className="flex flex-col gap-1">
          <p>
            <strong className="font-semibold">
              {text(effect.counted, effect.type.unit)}.
            </strong>{" "}
            {effect.leaves}
          </p>
          {effect.notes.map((n) => (
            <p key={n} className={muted}>
              {n}
            </p>
          ))}
          {effect.warnings.length > 0 && (
            <div className="mt-1 rounded-md border border-amber-500/50 bg-amber-500/5 p-3">
              <p className="font-medium">
                {team
                  ? "You can still record it."
                  : "You can still ask. Your Approver will see this too:"}
              </p>
              <ul className="list-disc pl-4">
                {effect.warnings.map((w) => (
                  <li key={w.text}>{w.text}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => setStep("what")}>
          Back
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

export function DecideB({ person, state, piece, onDecide }: DecideProps) {
  const effect = effectOf(person, state, piece);
  const { view, type, warnings } = effect;
  const t = (n: number | null) =>
    n === null
      ? "–"
      : n < 0
        ? `${text(-n, type.unit)} over`
        : text(n, type.unit);
  const others = view
    ? occasionViews(person, state).filter(
        (v) => v.occasion.id !== view.occasion.id && v.type.id === type.id,
      )
    : [];
  const alike = others.filter(
    (v) => v.occasion.caseName === view?.occasion.caseName,
  );
  return (
    <article className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-base font-medium">
          {view ? view.name : type.name}
          {view && (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {shortDayText(view.occasion.date)}
            </span>
          )}
        </p>
        {view && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Dot type={type} />
            {type.name}
          </p>
        )}
      </div>
      <p>
        Asks for{" "}
        <strong className="font-semibold">
          {text(effect.counted, type.unit)}
        </strong>
        , {datesText(piece.firstDay, piece.lastDay)}
      </p>
      <div
        className={cn(
          "rounded-md border p-3",
          warnings.length > 0
            ? "border-amber-500/50 bg-amber-500/5"
            : "bg-muted/40",
        )}
      >
        <p className={cn("font-medium", warnings.length > 0 && amber)}>
          {warnings.length === 0
            ? "Within what they have"
            : `${warnings.length} thing${warnings.length === 1 ? "" : "s"} approving it agrees to`}
        </p>
        <ul className={cn(warnings.length > 0 && "list-disc pl-4")}>
          {warnings.map((w) => (
            <li key={w.text}>{w.text}</li>
          ))}
        </ul>
        {effect.leftBefore !== null && (
          <p className="mt-1 text-muted-foreground">
            Left{!view && ` on ${shortDayText(piece.firstDay)}`}:{" "}
            {t(effect.leftBefore)} → {t(effect.leftAfter)}
          </p>
        )}
        {effect.notes.map((n) => (
          <p key={n} className={muted}>
            {n}
          </p>
        ))}
      </div>
      {alike.length > 0 && (
        <p>
          Is this new, or more of{" "}
          {alike
            .map(
              (v) =>
                `the one from ${shortDayText(v.occasion.date)} (${totalsText(v.totals, type.unit)})`,
            )
            .join(" or ")}
          ? If it’s the same, decline it and ask them to choose that one.
        </p>
      )}
      {others.length > alike.length && (
        <details className="text-muted-foreground">
          <summary className="cursor-pointer">
            {others.length - alike.length} other
            {others.length - alike.length === 1 ? "" : "s"} of this Type
          </summary>
          {others
            .filter((v) => !alike.includes(v))
            .map((v) => (
              <p key={v.occasion.id} className="pl-4 text-xs">
                {v.name}, {shortDayText(v.occasion.date)}:{" "}
                {totalsText(v.totals, type.unit)}
              </p>
            ))}
        </details>
      )}
      <DecideButtons piece={piece} onDecide={onDecide} />
    </article>
  );
}
