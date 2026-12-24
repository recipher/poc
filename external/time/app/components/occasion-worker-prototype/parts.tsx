/* eslint-disable react-refresh/only-export-components -- a throwaway prototype keeps its shared pieces in one file */
/** PROTOTYPE, throwaway: what the three variants share. */
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";

import {
  addMonths,
  dayNumber,
  isIsoDate,
  shortDayText,
  shortMonthText,
} from "../../lib/days";
import { typeColour } from "../../lib/type-colours";
import {
  type CaseDef,
  type Day,
  effectOf,
  type Occasion,
  type OccasionView,
  type Person,
  type Piece,
  type PType,
  type RollingView,
  type State,
  text,
  today,
  type Totals,
} from "./model";

export const amber = "font-medium text-amber-700 dark:text-amber-400";
export const muted = "text-xs text-muted-foreground";

export interface StripProps {
  person: Person;
  state: State;
  /** Whether an Approver reads it, in Team. */
  team: boolean;
  /** Only the Occasions whose date this Leave year holds (D). */
  year?: number;
}
export interface FormProps {
  person: Person;
  state: State;
  team: boolean;
  initial: { firstDay: string; lastDay: string };
  onSend: (piece: Piece, occasion?: Occasion) => void;
  onCancel: () => void;
  /** D: the form never says "Occasion" or "Case". */
  plain?: boolean;
}
export interface DecideProps {
  person: Person;
  state: State;
  piece: Piece;
  onDecide: (id: string, state: "approved" | "declined") => void;
}

export function Dot({ type }: { type: PType }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2.5 shrink-0 rounded-full",
        typeColour(type.colour).solid,
      )}
    />
  );
}
/** Taken solid, booked paler, awaiting a decision striped, as today's bars. */
export function Bar({
  of,
  total,
  colour,
}: {
  of: number | null;
  total: Totals;
  colour: number;
}) {
  const whole = Math.max(of ?? 0, total.taken + total.booked + total.awaiting);
  const width = (n: number) => (whole === 0 ? "0%" : `${(n / whole) * 100}%`);
  const { solid } = typeColour(colour);
  return (
    <span
      aria-hidden
      className="flex h-2 overflow-hidden rounded-full bg-muted"
    >
      <span className={solid} style={{ width: width(total.taken) }} />
      <span
        className={cn(solid, "opacity-60")}
        style={{ width: width(total.booked) }}
      />
      <span
        className="bg-[repeating-linear-gradient(135deg,var(--color-amber-500)_0_3px,transparent_3px_6px)]"
        style={{ width: width(total.awaiting) }}
      />
    </span>
  );
}
export const totalsText = (total: Totals, unit: PType["unit"]) =>
  [
    total.taken && `${text(total.taken, unit)} taken`,
    total.booked && `${text(total.booked, unit)} booked`,
    total.awaiting && `${text(total.awaiting, unit)} awaiting a decision`,
  ]
    .filter(Boolean)
    .join(" · ") || "None taken";

/** "1 day left", "1 day over", "2 days lapsed" or "No fixed amount". */
export function leftWords(view: OccasionView) {
  const { left, type, passed } = view;
  if (left === null) return "No fixed amount";
  if (left < 0) return `${text(-left, type.unit)} over`;
  if (left === 0) return "All used";
  return `${text(left, type.unit)} ${passed ? "lapsed" : "left"}`;
}
export function deadlineWords(view: OccasionView) {
  const { lastDay, occasion, passed } = view;
  if (!lastDay) return undefined;
  const verb = occasion.setting.deadline!.kind === "start" ? "start" : "take";
  return `${passed ? "Last day to" : ""} ${verb} it ${passed ? "was" : "by"} ${shortDayText(lastDay)}`
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

/**
 * Counted days along a line of months, those over in red; `shade` bands
 * what counts together.
 */
export function Timeline({
  days,
  colour,
  from,
  to,
  shade = [],
  mark,
  asked,
}: {
  days: Day[];
  colour: number;
  from: string;
  to: string;
  shade?: { start: string; end: string; label?: string }[];
  mark?: string;
  asked?: string;
}) {
  const start = dayNumber(from);
  const span = dayNumber(to) - start;
  const at = (iso: string) =>
    `${Math.min(100, Math.max(0, ((dayNumber(iso) - start) / span) * 100))}%`;
  const width = (a: string, b: string) => `calc(${at(b)} - ${at(a)})`;
  const { solid } = typeColour(colour);
  const months: string[] = [];
  for (let m = `${from.slice(0, 7)}-01`; m <= to; m = addMonths(m, 1))
    if (m >= from) months.push(m);
  return (
    <div className="flex flex-col gap-0.5" aria-hidden>
      <div className="relative h-9 rounded bg-muted/50">
        {shade.map((band) => (
          <span
            key={band.start}
            className="absolute inset-y-0 overflow-hidden rounded border border-foreground/20 bg-foreground/10 px-1 text-[10px] whitespace-nowrap text-muted-foreground"
            style={{ left: at(band.start), width: width(band.start, band.end) }}
          >
            {band.label}
          </span>
        ))}
        {days
          .filter(({ date }) => date >= from && date <= to)
          .map((day) => (
            <span
              key={day.date + day.pieceId}
              title={shortDayText(day.date)}
              className={cn(
                "absolute bottom-0 w-1 rounded-t-sm",
                day.over > 0 || day.late ? "bg-destructive" : solid,
                day.state === "requested" ? "h-4" : "h-5",
                day.state === "requested" && "opacity-70",
                day.pieceId === asked && "ring-1 ring-foreground",
              )}
              style={{ left: at(day.date) }}
            />
          ))}
        <span
          className="absolute inset-y-0 w-px bg-primary"
          style={{ left: at(mark ?? today) }}
        />
      </div>
      <div className="relative h-3 text-[10px] text-muted-foreground">
        {months.map((m, i) =>
          i % 3 === 0 ? (
            <span key={m} className="absolute" style={{ left: at(m) }}>
              {shortMonthText(m)}
              {(i === 0 || m.slice(5, 7) <= "03") && ` ${m.slice(0, 4)}`}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
export const bandsOf = (rolling: RollingView, on = today) =>
  rolling.counting.direction === "forward"
    ? rolling.periods.map(({ start, end }) => ({ start, end }))
    : [{ start: addMonths(on, -rolling.counting.months), end: on }];

export const isNew = "new";
/** The form's answers, and what they'd do, however a variant asks them. */
export function useAsk(
  { person, state, initial, team }: FormProps,
  preset = true,
) {
  const [typeId, setTypeId] = useState(
    preset || person.types.length === 1 ? person.types[0]!.id : "",
  );
  const [which, setWhich] = useState("");
  const [caseName, setCaseName] = useState("");
  const [date, setDate] = useState("");
  const [span, setSpan] = useState(initial);
  const type = person.types.find((t) => t.id === typeId);
  const per = type?.counting.per === "occasion" ? type.counting : undefined;
  const cases: CaseDef[] = per && "cases" in per ? per.cases : [];
  const existing = state.occasions.filter((o) => o.typeId === typeId);
  const chosen = existing.find((o) => o.id === which);
  const makingNew =
    per !== undefined && !chosen && (existing.length === 0 || which === isNew);
  const setting =
    per &&
    ("single" in per ? per.single : cases.find((c) => c.name === caseName));
  const fresh: Occasion | undefined =
    makingNew && setting && isIsoDate(date)
      ? {
          id: `n${state.pieces.length}`,
          typeId,
          caseName: caseName || undefined,
          date,
          setting: {
            allowance: setting.allowance,
            deadline: setting.deadline,
            mostBlocks: setting.mostBlocks,
          },
        }
      : undefined;
  const occasion = chosen ?? fresh;
  const dated =
    isIsoDate(span.firstDay) &&
    isIsoDate(span.lastDay) &&
    span.lastDay >= span.firstDay;
  const piece: Piece | undefined =
    type && dated && (!per || occasion)
      ? {
          id: `a${state.pieces.length}`,
          typeId,
          occasionId: occasion?.id,
          ...span,
          state:
            team || !type.approval
              ? type.approval
                ? "approved"
                : "recorded"
              : "requested",
        }
      : undefined;
  const effect =
    piece &&
    effectOf(
      person,
      fresh ? { ...state, occasions: [...state.occasions, fresh] } : state,
      piece,
    );
  return {
    type,
    setType: (id: string) => {
      setTypeId(id);
      setWhich("");
      setCaseName("");
    },
    per,
    cases,
    existing,
    which,
    setWhich,
    makingNew,
    setting,
    caseName,
    setCaseName,
    date,
    setDate,
    span,
    setFirst: (firstDay: string) =>
      setSpan((was) => ({
        firstDay,
        lastDay: was.lastDay >= firstDay ? was.lastDay : firstDay,
      })),
    setLast: (lastDay: string) => setSpan((was) => ({ ...was, lastDay })),
    occasion,
    fresh,
    piece,
    effect,
  };
}
export type Ask = ReturnType<typeof useAsk>;

export const sendLabel = (type: PType | undefined, team: boolean) =>
  team
    ? "Record leave"
    : type?.approval === false
      ? "Record leave"
      : "Request leave";

export function DecideButtons({
  piece,
  onDecide,
}: Pick<DecideProps, "piece" | "onDecide">) {
  return (
    <div className="flex gap-2">
      <Button size="sm" onClick={() => onDecide(piece.id, "approved")}>
        Approve
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => onDecide(piece.id, "declined")}
      >
        Decline
      </Button>
    </div>
  );
}
