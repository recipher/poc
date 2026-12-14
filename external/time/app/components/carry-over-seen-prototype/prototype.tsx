/**
 * PROTOTYPE (#706), throwaway: three variants of what a Worker and their
 * Approvers see of a Carry-over, switchable via `?variant=`, in place of
 * the Balances strip on the real My time off and a Worker's page in Team.
 * The page around it is real; the Balances here are fake
 * (`?scenario=`), in memory, and never saved.
 */
import { useState } from "react";
import { useSearchParams } from "react-router";

import { shortDayText } from "../../lib/days";
import { PrototypeSwitcher } from "../prototype-switcher";
import { askedOf, scenarios, seenOf, type Asked, type Seen } from "./model";
import { VariantA } from "./variant-a";
import { VariantB } from "./variant-b";
import { VariantC } from "./variant-c";

const variants = [
  { key: "A", name: "One Balance, a line and sentences" },
  { key: "B", name: "Two pots: carried over and this year’s" },
  { key: "C", name: "Balances untouched, dated notices beneath" },
];

/** What every variant is handed. */
export interface VariantProps {
  seen: Seen;
  /** The request being tried in the form, if it has days. */
  asked?: Asked;
  /** The form's own controls, for the variant to put its sentences under. */
  form: React.ReactNode;
}

export function CarryOverSeenPrototype() {
  const [params, setParams] = useSearchParams();
  const variant = params.get("variant") ?? "A";
  const scenario =
    scenarios.find(({ key }) => key === params.get("scenario")) ??
    scenarios[0]!;
  const [first, setFirst] = useState("");
  const [days, setDays] = useState(2);
  const firstDay = first || scenario.today;
  const seen = seenOf(scenario);
  const asked =
    !scenario.closed && days > 0
      ? askedOf(scenario, { first: firstDay, days, state: "requested" })
      : undefined;

  const form = (
    <div className="flex flex-wrap items-end gap-3 text-sm">
      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground">First day</span>
        <input
          type="date"
          value={firstDay}
          min={scenario.today}
          max={scenario.bounds.end}
          onChange={(event) => setFirst(event.target.value)}
          className="rounded-md border bg-background px-2 py-1"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground">Working days</span>
        <input
          type="number"
          value={days}
          min={0.5}
          step={0.5}
          onChange={(event) => setDays(Number(event.target.value))}
          className="w-20 rounded-md border bg-background px-2 py-1"
        />
      </label>
      <span className="pb-1 text-muted-foreground">of Annual leave</span>
    </div>
  );
  const props: VariantProps = { seen, asked, form };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-fuchsia-400 bg-fuchsia-50 px-3 py-2 text-sm dark:bg-fuchsia-950">
        <strong>PROTOTYPE, fake Balances.</strong>
        <label className="flex items-center gap-2">
          Scenario
          <select
            value={scenario.key}
            onChange={(event) => {
              setFirst("");
              setParams(
                (previous) => {
                  const next = new URLSearchParams(previous);
                  next.set("scenario", event.target.value);
                  return next;
                },
                { replace: true, preventScrollReset: true },
              );
            }}
            className="rounded-md border bg-background px-2 py-1"
          >
            {scenarios.map(({ key, name }) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <span className="text-muted-foreground">
          Today is {shortDayText(scenario.today)}; the Leave year is{" "}
          {shortDayText(scenario.bounds.start)} –{" "}
          {shortDayText(scenario.bounds.end)}. The calendar below is the real
          one and doesn’t follow.
        </span>
      </div>
      {variant === "B" ? (
        <VariantB {...props} />
      ) : variant === "C" ? (
        <VariantC {...props} />
      ) : (
        <VariantA {...props} />
      )}
      <PrototypeSwitcher variants={variants} />
    </div>
  );
}
