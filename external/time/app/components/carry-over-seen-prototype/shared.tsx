/* eslint-disable react-refresh/only-export-components */
/**
 * PROTOTYPE (#706), throwaway: the little the variants share: the card
 * beside the fake one, the bar, and the form's frame.
 */
import { cn } from "@poc/ui/lib/utils";

import { leftText } from "../../lib/balances";
import { shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";
import type { Seen } from "./model";

export const amber = "font-medium text-amber-700 dark:text-amber-400";

/** A Type's name with its dot, as the real card heads itself. */
export function TypeName({ name, dot }: { name: string; dot: string }) {
  return (
    <span className="flex items-center gap-2 font-medium">
      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", dot)} />
      <span>{name}</span>
    </span>
  );
}

/** The real card's bar: taken, booked, awaiting, as shares of `whole`. */
export function Bar({
  seen,
  whole = Math.max(seen.entitlement, seen.taken + seen.booked + seen.awaiting),
  children,
}: {
  seen: Pick<Seen, "taken" | "booked" | "awaiting" | "entitlement">;
  whole?: number;
  children?: React.ReactNode;
}) {
  const width = (days: number) =>
    whole === 0 ? "0%" : `${(days / whole) * 100}%`;
  return (
    <span
      aria-hidden
      className="relative flex h-2 overflow-hidden rounded-full bg-muted"
    >
      <span className="bg-emerald-500" style={{ width: width(seen.taken) }} />
      <span
        className="bg-emerald-500 opacity-60"
        style={{ width: width(seen.booked) }}
      />
      <span
        className="bg-[repeating-linear-gradient(135deg,var(--color-amber-500)_0_3px,transparent_3px_6px)]"
        style={{ width: width(seen.awaiting) }}
      />
      {children}
    </span>
  );
}

/** The head of the real card: the Type, what's left, the year's dates. */
export function CardHead({ seen }: { seen: Seen }) {
  const { bounds } = seen.scenario;
  return (
    <>
      <span className="flex items-baseline justify-between gap-2 text-sm">
        <TypeName name="Annual leave" dot="bg-emerald-500" />
        <span className="text-right">
          <strong
            className={cn("font-semibold", seen.left < 0 && "text-destructive")}
          >
            {leftText(seen.left)}
          </strong>
          {seen.left >= 0 && (
            <span className="text-muted-foreground">
              {" "}
              of {daysText(seen.entitlement)}
            </span>
          )}
        </span>
      </span>
      <span className="text-xs text-muted-foreground">
        {shortDayText(bounds.start)} – {shortDayText(bounds.end)}
      </span>
    </>
  );
}

/** A second Balance with no Carry-over, as the real card draws one. */
export function PlainCard() {
  const study = { taken: 1, booked: 1, awaiting: 0, entitlement: 5 };
  return (
    <li className="w-64">
      <div className="flex w-full flex-col gap-1.5 p-1 text-left">
        <span className="flex items-baseline justify-between gap-2 text-sm">
          <TypeName name="Study leave" dot="bg-sky-500" />
          <span>
            <strong className="font-semibold">3 days left</strong>
            <span className="text-muted-foreground"> of 5 days</span>
          </span>
        </span>
        <span className="text-xs text-muted-foreground">
          1 Jan 2027 – 31 Dec 2027
        </span>
        <span
          aria-hidden
          className="flex h-2 overflow-hidden rounded-full bg-muted"
        >
          <span className="bg-sky-500" style={{ width: "20%" }} />
          <span className="bg-sky-500 opacity-60" style={{ width: "20%" }} />
        </span>
        <span className="text-xs text-muted-foreground">
          {study.taken} taken · {study.booked} booked · {study.awaiting}{" "}
          awaiting a decision
        </span>
      </div>
    </li>
  );
}

/** The request form's summary, as the real dialog frames it. */
export function FormBox({
  form,
  children,
}: {
  form: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label="Request form"
      className="flex max-w-lg flex-col gap-3 rounded-xl border p-4"
    >
      <p className="text-sm font-medium">
        Request time off{" "}
        <span className="font-normal text-muted-foreground">
          (what the form’s summary would say)
        </span>
      </p>
      {form}
      <div className="flex flex-col gap-1 rounded-md bg-muted/50 p-3 text-sm">
        {children}
      </div>
    </section>
  );
}

/** The sentence the form says today, of what a request leaves. */
export const leavesSentence = (left: number) =>
  left < 0
    ? `Leaves Annual leave ${daysText(-left)} over.`
    : `Leaves ${daysText(left)} of Annual leave.`;
