/**
 * PROTOTYPE (#706), throwaway. Variant A: one Balance, as today. The
 * Carry-over is inside the Entitlement; the card gains one line, only
 * when there is something to say, and the popover's sentences say the
 * rest. The form adds sentences to the ones it has.
 */
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";

import { shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";
import { dayMonth, madeUp, nextUseBy, yearEndText, type Seen } from "./model";
import type { VariantProps } from "./prototype";
import {
  amber,
  Bar,
  CardHead,
  FormBox,
  leavesSentence,
  PlainCard,
} from "./shared";

/** The card's one extra line: what's time-bound, or nothing. */
function line(seen: Seen): { text: string; warn: boolean } | undefined {
  const { scenario, carriedIn, carriedUnused, deficitIn, useBy } = seen;
  if (scenario.closed) {
    const { carried, lapsed } = scenario.closed;
    return {
      text: `${daysText(carried)} carried over · ${daysText(lapsed)} lapsed`,
      warn: false,
    };
  }
  if (seen.yearEndNear && seen.leftAtYearEnd !== 0) {
    const end = dayMonth(scenario.bounds.end);
    if (seen.leftAtYearEnd < 0) {
      return seen.willWriteOff > 0
        ? { text: `Written off on ${end}`, warn: false }
        : {
            text: `${daysText(-seen.willCarry)} over will come off next year`,
            warn: true,
          };
    }
    return seen.willLapse > 0
      ? {
          text:
            seen.willCarry > 0
              ? `${daysText(seen.willCarry)} will carry over · ${daysText(seen.willLapse)} will lapse on ${end}`
              : `${daysText(seen.willLapse)} will lapse on ${end}`,
          warn: true,
        }
      : {
          text: `All ${daysText(seen.willCarry)} will carry over`,
          warn: false,
        };
  }
  if (deficitIn > 0) {
    return {
      text: `${daysText(deficitIn)} taken off from last year`,
      warn: false,
    };
  }
  if (carriedIn === 0) return undefined;
  if (useBy === null) {
    return {
      text: `Includes ${daysText(carriedIn)} carried over`,
      warn: false,
    };
  }
  if (seen.expired) {
    return carriedUnused > 0
      ? {
          text: `${daysText(carriedUnused)} carried over lapsed on ${dayMonth(useBy)}`,
          warn: false,
        }
      : undefined;
  }
  return carriedUnused > 0
    ? {
        text: `${daysText(carriedUnused)} carried over will lapse after ${dayMonth(useBy)}`,
        warn: true,
      }
    : {
        text: `Includes ${daysText(carriedIn)} carried over, all in use`,
        warn: false,
      };
}

export function VariantA({ seen, asked, form }: VariantProps) {
  const extra = line(seen);
  const yearEnd = yearEndText(seen);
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
                  {extra && (
                    <span
                      className={
                        extra.warn
                          ? `text-xs ${amber}`
                          : "text-xs text-muted-foreground"
                      }
                    >
                      {extra.text}
                    </span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="gap-2">
                <p className="font-medium">How this Entitlement is made up</p>
                {madeUp(seen).map((sentence) => (
                  <p key={sentence}>{sentence}</p>
                ))}
                <p>
                  That’s an Entitlement of{" "}
                  <strong>{daysText(seen.entitlement)}</strong> from{" "}
                  {shortDayText(seen.scenario.bounds.start)} to{" "}
                  {shortDayText(seen.scenario.bounds.end)}.
                </p>
                {yearEnd && (
                  <>
                    <p className="font-medium">When the Leave year ends</p>
                    <p>{yearEnd}</p>
                  </>
                )}
              </PopoverContent>
            </Popover>
          </li>
          <PlainCard />
        </ul>
      </section>
      <FormBox form={form}>
        {asked ? <Sentences asked={asked} /> : <p>Nothing to ask for.</p>}
      </FormBox>
    </>
  );
}

function Sentences({ asked }: { asked: NonNullable<VariantProps["asked"]> }) {
  const { before, after } = asked;
  const { useBy } = before;
  const said: { text: string; warn?: boolean }[] = [
    { text: `Counts ${daysText(asked.days)}.` },
    { text: leavesSentence(after.left) },
  ];
  if (before.carriedIn > 0 && useBy !== null && !before.expired) {
    if (asked.usesCarried > 0) {
      said.push({
        text:
          after.carriedUnused > 0
            ? `Uses ${daysText(asked.usesCarried)} carried over, leaving ${daysText(after.carriedUnused)} to use by ${shortDayText(useBy)}.`
            : `Uses the last ${daysText(asked.usesCarried)} carried over: nothing will lapse on ${shortDayText(useBy)}.`,
      });
    } else if (before.carriedUnused > 0) {
      said.push({
        text:
          asked.beforeExpiry === 0
            ? `These days are after ${shortDayText(useBy)}, so they don’t use the ${daysText(before.carriedUnused)} carried over, which will lapse then.`
            : `The ${daysText(before.carriedUnused)} carried over will still lapse after ${shortDayText(useBy)}.`,
        warn: true,
      });
    }
  }
  if (before.yearEndNear && after.leftAtYearEnd > 0) {
    const next = nextUseBy(before.scenario);
    said.push({
      text:
        after.willLapse > 0
          ? `At the Leave year’s end, ${after.willCarry > 0 ? `${daysText(after.willCarry)} will carry over and ` : ""}${daysText(after.willLapse)} will lapse.`
          : `At the Leave year’s end, all ${daysText(after.willCarry)} left will carry over${next ? `, to use by ${shortDayText(next)}` : ""}.`,
    });
  }
  if (after.left < 0) {
    said.push({
      text: `That’s ${daysText(Math.min(asked.days, -after.left))} more Annual leave than is left.`,
      warn: true,
    });
  }
  return said.map(({ text, warn }) => (
    <p key={text} className={warn ? amber : "text-muted-foreground"}>
      {text}
    </p>
  ));
}
