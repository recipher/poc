/**
 * PROTOTYPE (#706), throwaway. Variant C: the Balances are untouched, the
 * card exactly as today. What's dated goes in a list of its own beneath
 * the strip, each line a date and what happens on it, soonest first, with
 * what has already happened faint at the end. The popover keeps the
 * made-up sentences. The form speaks only when the request could do
 * better, or saves days from lapsing.
 */
import { CalendarDaysIcon } from "@heroicons/react/20/solid";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { cn } from "@poc/ui/lib/utils";

import { addDays, shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";
import { madeUp, nextUseBy, type Seen } from "./model";
import type { VariantProps } from "./prototype";
import {
  amber,
  Bar,
  CardHead,
  FormBox,
  leavesSentence,
  PlainCard,
} from "./shared";

interface Dated {
  date: string;
  text: string;
  /** Something is lost unless the Worker acts. */
  warn?: boolean;
  /** Already happened. */
  past?: boolean;
}

function dated(seen: Seen): Dated[] {
  const { scenario, carriedIn, carriedUnused, deficitIn, useBy } = seen;
  const { bounds, closed } = scenario;
  const list: Dated[] = [];
  const next = nextUseBy(scenario);
  if (carriedIn > 0 || deficitIn > 0) {
    list.push({
      date: bounds.start,
      past: true,
      text:
        deficitIn > 0
          ? `Annual leave: ${daysText(deficitIn)} over from the Leave year before came off this one.`
          : `Annual leave: ${daysText(carriedIn)} carried over from the Leave year before${useBy === null ? ", and never expire" : ""}.`,
    });
  }
  if (carriedIn > 0 && useBy !== null) {
    if (seen.expired) {
      if (carriedUnused > 0) {
        list.push({
          date: addDays(useBy, 1),
          past: true,
          text: `Annual leave: ${daysText(carriedUnused)} carried over lapsed unused.`,
        });
      }
    } else {
      list.push(
        carriedUnused > 0
          ? {
              date: useBy,
              warn: true,
              text: `Annual leave: the last day to use ${daysText(carriedUnused)} carried over. Whatever isn’t taken by then lapses${seen.daysToExpiry! <= 14 ? `: that’s ${daysText(seen.daysToExpiry!)} away` : ""}.`,
            }
          : {
              date: useBy,
              text: `Annual leave: carried-over days expire. All ${daysText(carriedIn)} are in use, so nothing lapses.`,
            },
      );
    }
  }
  if (seen.yearEndNear && seen.leftAtYearEnd !== 0) {
    const until = next ? `, to use by ${shortDayText(next)}` : "";
    list.push({
      date: bounds.end,
      warn: seen.willLapse > 0 || seen.willCarry < 0,
      text:
        seen.leftAtYearEnd < 0
          ? seen.willWriteOff > 0
            ? `Annual leave: the Leave year ends. Being ${daysText(seen.willWriteOff)} over is written off.`
            : `Annual leave: the Leave year ends. The ${daysText(-seen.willCarry)} over will come off next year’s Entitlement.`
          : seen.willCarry === 0
            ? `Annual leave: the Leave year ends, and nothing carries over. ${daysText(seen.willLapse)} will lapse unless taken by then.`
            : seen.willLapse > 0
              ? `Annual leave: the Leave year ends. ${daysText(seen.willCarry)} will carry over${until}; ${daysText(seen.willLapse)} will lapse unless taken by then.`
              : `Annual leave: the Leave year ends. All ${daysText(seen.willCarry)} left will carry over${until}.`,
    });
  }
  if (closed) {
    list.push({
      date: addDays(bounds.end, 1),
      past: true,
      text: `Annual leave: the Leave year ended with ${daysText(seen.left)} left. ${daysText(closed.carried)} carried over${closed.useBy ? `, to use by ${shortDayText(closed.useBy)}` : ""}; ${daysText(closed.lapsed)} lapsed.`,
    });
  }
  return [
    ...list.filter(({ past }) => !past),
    ...list.filter(({ past }) => past).reverse(),
  ];
}

export function VariantC({ seen, asked, form }: VariantProps) {
  const list = dated(seen);
  return (
    <>
      <section aria-label="Balances">
        <ul className="flex flex-wrap gap-x-10 gap-y-4">
          <li className="w-64">
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="flex w-full flex-col gap-1.5 rounded-md p-1 text-left hover:bg-muted/50"
                >
                  <CardHead seen={seen} />
                  <Bar seen={seen} />
                  <span className="text-xs text-muted-foreground">
                    {seen.taken} taken · {seen.booked} booked · {seen.awaiting}{" "}
                    awaiting a decision
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="gap-2">
                <p className="font-medium">How this Entitlement is made up</p>
                {madeUp(seen).map((sentence) => (
                  <p key={sentence}>{sentence}</p>
                ))}
              </PopoverContent>
            </Popover>
          </li>
          <PlainCard />
        </ul>
      </section>
      {list.length > 0 && (
        <section
          aria-label="Dates to know"
          className="flex max-w-3xl flex-col gap-2 rounded-md border p-3 text-sm"
        >
          <h2 className="flex items-center gap-2 font-medium">
            <CalendarDaysIcon
              aria-hidden
              className="size-5 text-muted-foreground"
            />
            Dates to know
          </h2>
          <ul className="flex flex-col gap-1.5">
            {list.map(({ date, text, warn, past }) => (
              <li
                key={date + text}
                className={cn("flex gap-3", past && "text-muted-foreground")}
              >
                <span
                  className={cn(
                    "w-24 shrink-0 tabular-nums",
                    warn ? amber : "font-medium",
                  )}
                >
                  {shortDayText(date)}
                </span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <FormBox form={form}>
        {asked ? <Nudge asked={asked} /> : <p>Nothing to ask for.</p>}
      </FormBox>
    </>
  );
}

function Nudge({ asked }: { asked: NonNullable<VariantProps["asked"]> }) {
  const { before, after } = asked;
  const { useBy } = before;
  const atRisk = !before.expired && useBy !== null && before.carriedUnused > 0;
  return (
    <>
      <p className="text-muted-foreground">Counts {daysText(asked.days)}.</p>
      <p className="text-muted-foreground">{leavesSentence(after.left)}</p>
      {atRisk && asked.usesCarried > 0 && (
        <p className="font-medium text-emerald-700 dark:text-emerald-400">
          Saves {daysText(asked.usesCarried)} carried over from lapsing on{" "}
          {shortDayText(useBy)}
          {after.carriedUnused > 0
            ? `; ${daysText(after.carriedUnused)} more still will.`
            : "."}
        </p>
      )}
      {atRisk && asked.usesCarried === 0 && (
        <p className={amber}>
          You have {daysText(before.carriedUnused)} carried over that lapse
          after {shortDayText(useBy)}. Time off on or before then would use
          them.
        </p>
      )}
      {after.left < 0 && (
        <p className={amber}>
          That’s {daysText(Math.min(asked.days, -after.left))} more Annual leave
          than is left.
        </p>
      )}
    </>
  );
}
