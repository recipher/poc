/**
 * PROTOTYPE (#706), throwaway. Variant B: two pots. The card splits the
 * Balance into the carried-over days, with their own bar and date, and
 * this year's own; near the year's end a third row splits what's left
 * into what will carry over and what will lapse. Nothing to open: it's
 * all on the card. The form says what each pot goes from and to.
 */
import { cn } from "@poc/ui/lib/utils";

import { leftText } from "../../lib/balances";
import { shortDayText } from "../../lib/days";
import { daysText } from "../../lib/policies";
import { dayMonth, nextUseBy, type Seen } from "./model";
import type { VariantProps } from "./prototype";
import { amber, FormBox, PlainCard, TypeName } from "./shared";

/** The two pots of `seen`: carried days are used first, by date. */
function pots(seen: Seen) {
  const carriedLeft = seen.expired ? 0 : seen.carriedUnused;
  const standing = seen.taken + seen.booked + seen.awaiting;
  const ownOf = seen.scenario.allowance - seen.deficitIn;
  const ownUsed = standing - seen.carriedUsed;
  return { carriedLeft, ownOf, ownUsed, ownLeft: ownOf - ownUsed };
}

function Row({
  label,
  detail,
  figure,
  warn,
  children,
}: {
  label: string;
  detail?: string;
  figure: string;
  warn?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span>
          <span className="font-medium">{label}</span>
          {detail && (
            <span
              className={cn("ml-1", warn ? amber : "text-muted-foreground")}
            >
              {detail}
            </span>
          )}
        </span>
        <span className="text-muted-foreground">{figure}</span>
      </div>
      {children}
    </div>
  );
}

function Pot({ parts }: { parts: { days: number; className: string }[] }) {
  const whole = parts.reduce((total, { days }) => total + days, 0);
  return (
    <span
      aria-hidden
      className="flex h-2 overflow-hidden rounded-full bg-muted"
    >
      {parts.map(({ days, className }, index) => (
        <span
          key={index}
          className={className}
          style={{ width: whole === 0 ? "0%" : `${(days / whole) * 100}%` }}
        />
      ))}
    </span>
  );
}

const stripes =
  "bg-[repeating-linear-gradient(135deg,var(--color-zinc-400)_0_3px,transparent_3px_6px)]";

export function VariantB({ seen, asked, form }: VariantProps) {
  const { scenario, carriedIn, carriedUsed, carriedUnused, useBy } = seen;
  const { carriedLeft, ownOf, ownUsed, ownLeft } = pots(seen);
  const next = nextUseBy(scenario);
  return (
    <>
      <section aria-label="Balances">
        <ul className="flex flex-wrap gap-x-10 gap-y-4">
          <li className="w-80">
            <div className="flex flex-col gap-2.5 p-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <TypeName name="Annual leave" dot="bg-emerald-500" />
                <strong
                  className={cn(
                    "font-semibold",
                    seen.left < 0 && "text-destructive",
                  )}
                >
                  {leftText(seen.left)}
                </strong>
              </div>
              {carriedIn > 0 && (
                <Row
                  label="Carried over"
                  detail={
                    useBy === null
                      ? "never expire"
                      : seen.expired
                        ? carriedUnused > 0
                          ? `${daysText(carriedUnused)} lapsed on ${dayMonth(useBy)}`
                          : `all used by ${dayMonth(useBy)}`
                        : carriedUnused > 0
                          ? `use by ${dayMonth(useBy)}${seen.daysToExpiry! <= 14 ? `, ${daysText(seen.daysToExpiry!)} away` : ""}`
                          : "all in use"
                  }
                  warn={!seen.expired && useBy !== null && carriedUnused > 0}
                  figure={`${carriedLeft} of ${carriedIn} left`}
                >
                  <Pot
                    parts={[
                      { days: carriedUsed, className: "bg-amber-500" },
                      {
                        days: carriedUnused,
                        className: seen.expired ? stripes : "bg-amber-500/20",
                      },
                    ]}
                  />
                </Row>
              )}
              <Row
                label={
                  carriedIn > 0 || seen.deficitIn > 0
                    ? "This year’s"
                    : "This Leave year"
                }
                detail={
                  seen.deficitIn > 0
                    ? `${scenario.allowance} less ${daysText(seen.deficitIn)} over last year`
                    : `to ${dayMonth(scenario.bounds.end)}`
                }
                figure={`${ownLeft} of ${ownOf} left`}
              >
                <Pot
                  parts={[
                    { days: Math.max(0, ownUsed), className: "bg-emerald-500" },
                    {
                      days: Math.max(0, ownLeft),
                      className: "bg-emerald-500/20",
                    },
                  ]}
                />
              </Row>
              <span className="text-xs text-muted-foreground">
                {seen.taken} taken · {seen.booked} booked · {seen.awaiting}{" "}
                awaiting a decision
              </span>
              {seen.yearEndNear && seen.leftAtYearEnd > 0 && (
                <Row
                  label={`On ${dayMonth(scenario.bounds.end)}`}
                  detail={
                    seen.willLapse > 0
                      ? `${daysText(seen.willLapse)} will lapse`
                      : undefined
                  }
                  warn
                  figure={
                    seen.willCarry > 0
                      ? `${daysText(seen.willCarry)} will carry over`
                      : "nothing carries over"
                  }
                >
                  <Pot
                    parts={[
                      { days: seen.willCarry, className: "bg-amber-500" },
                      { days: seen.willLapse, className: stripes },
                    ]}
                  />
                  {seen.willCarry > 0 && next && (
                    <span className="text-xs text-muted-foreground">
                      Carried-over days to use by {shortDayText(next)}, as the
                      Policy stands.
                    </span>
                  )}
                </Row>
              )}
              {seen.yearEndNear && seen.leftAtYearEnd < 0 && (
                <span className={cn("text-xs", amber)}>
                  {seen.willWriteOff > 0
                    ? `On ${dayMonth(scenario.bounds.end)} the ${daysText(seen.willWriteOff)} over are written off.`
                    : `On ${dayMonth(scenario.bounds.end)} the ${daysText(-seen.willCarry)} over carry into next year.`}
                </span>
              )}
              {scenario.closed && (
                <Row
                  label="When the year ended"
                  detail={`${daysText(scenario.closed.lapsed)} lapsed`}
                  figure={`${daysText(scenario.closed.carried)} carried over`}
                >
                  <Pot
                    parts={[
                      {
                        days: scenario.closed.carried,
                        className: "bg-amber-500",
                      },
                      { days: scenario.closed.lapsed, className: stripes },
                    ]}
                  />
                </Row>
              )}
            </div>
          </li>
          <PlainCard />
        </ul>
      </section>
      <FormBox form={form}>
        {asked ? <Pots asked={asked} /> : <p>Nothing to ask for.</p>}
      </FormBox>
    </>
  );
}

function Pots({ asked }: { asked: NonNullable<VariantProps["asked"]> }) {
  const before = pots(asked.before);
  const after = pots(asked.after);
  const { useBy, carriedIn, expired } = asked.before;
  const hasCarried = carriedIn > 0 && !expired;
  const own = asked.days - asked.usesCarried;
  return (
    <>
      <p className="text-muted-foreground">Counts {daysText(asked.days)}:</p>
      <table className="w-full text-left">
        <tbody>
          {hasCarried && (
            <tr>
              <td className="py-0.5">
                {asked.usesCarried} from carried over
                {useBy && (
                  <span className="text-muted-foreground">
                    {" "}
                    (use by {dayMonth(useBy)})
                  </span>
                )}
              </td>
              <td className="py-0.5 text-right text-muted-foreground">
                {before.carriedLeft} → {after.carriedLeft} left
              </td>
            </tr>
          )}
          <tr>
            <td className="py-0.5">{own} from this year’s</td>
            <td
              className={cn(
                "py-0.5 text-right",
                after.ownLeft < 0 ? amber : "text-muted-foreground",
              )}
            >
              {before.ownLeft} → {after.ownLeft} left
            </td>
          </tr>
        </tbody>
      </table>
      {hasCarried && useBy && after.carriedLeft > 0 && (
        <p className={amber}>
          {asked.beforeExpiry === 0
            ? `Days after ${shortDayText(useBy)} can’t come from carried over: `
            : ""}
          {daysText(after.carriedLeft)} carried over will lapse after{" "}
          {shortDayText(useBy)}.
        </p>
      )}
    </>
  );
}
