/** PROTOTYPE, throwaway: what's chosen in the address, and what every variant says. */
import { useSearchParams } from "react-router";

import { shortDayText } from "../../lib/days";
import type { CardExtra } from "../balances-strip";
import {
  current,
  lengthText,
  type Person,
  people,
  today,
  type Year,
  yearsOf,
} from "./model";

export type View = "mine" | "team" | "worker";
export function usePage() {
  const [params, setParams] = useSearchParams();
  const person =
    people.find(({ key }) => key === params.get("who")) ?? people[0]!;
  const years = yearsOf(person);
  const picked =
    years.find(({ id }) => id === params.get("from")) ??
    years.find(({ year }) => year === person.opens) ??
    current(years);
  const set = (patch: Record<string, string | undefined>) =>
    setParams(
      (was) => {
        const next = new URLSearchParams(was);
        for (const [key, value] of Object.entries(patch)) {
          if (value === undefined) next.delete(key);
          else next.set(key, value);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  return {
    person,
    years,
    year: picked,
    /** Every Leave year the picked one's `:year` names, in date order. */
    named: years.filter(({ year }) => year === picked.year),
    view: (params.get("view") ?? "mine") as View,
    booking: params.get("book") === "1",
    set,
    go: (year: Year) => set({ from: year.id }),
  };
}
export type Page = ReturnType<typeof usePage>;

export const span = ({ start, end }: { start: string; end: string }) =>
  `${shortDayText(start)} – ${shortDayText(end)}`;
/** "Your" to the Worker, "Their" to an Approver. */
export const whose = (view: View) => (view === "mine" ? "Your" : "Their");
export const they = (view: View) => (view === "mine" ? "you" : "they");

/** Why a Leave year's Allowance is what it is, in a sentence. */
export function whyText(person: Person, year: Year, view: View) {
  const { step } = year;
  if (!step) return undefined;
  const reach = step.on > today ? "reach" : "reached";
  return `${whose(view)} Allowance is ${step.amount} days because ${they(view)} ${reach} ${lengthText(step.months)}’ service on ${shortDayText(step.on)}${
    year.within ? ", and it counts for the whole of this Leave year" : ""
  }.${person.serviceDate ? ` Service counts from ${shortDayText(person.serviceDate)}, before the Start date.` : ""}`;
}
export const cutText = (year: Year) =>
  `When the Policy changed, this Leave year was cut down to start the day after the last one that had ended, ${shortDayText(year.start)}. That leaves part of the Allowance.`;

/** What every variant says when a card is opened. */
export function madeUp(person: Person, year: Year, view: View): CardExtra {
  const why = whyText(person, year, view);
  return {
    madeUp: [...(why ? [why] : [])],
    ...(year.cutFrom
      ? {
          rewrite: (sentence) =>
            sentence.startsWith("The Start date") ||
            sentence.startsWith("the Start date")
              ? `${cutText(year)} It comes to ${year.balance.entitlement.days} days, rounded up to the nearest half day.`
              : sentence,
        }
      : {}),
  };
}
