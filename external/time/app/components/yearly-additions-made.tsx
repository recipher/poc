import { Button } from "@poc/ui/components/button";
import { useState } from "react";
import { Link } from "react-router";

import { shortDayText } from "../lib/days";
import { countedText } from "../lib/units";
import type { ListedYearlyAddition } from "../lib/yearly-additions";
import {
  notCountingText,
  yearlyAdditionHref,
  yearlyYearsText,
} from "../lib/yearly-additions-text";
import { YearlyAdditionChangeDialog } from "./yearly-addition-change-dialog";

/** The Yearly additions of the Worker called `whose`, or of all those shown. */
export function YearlyAdditionsMade({
  whose,
  additions,
  moreHref,
  today,
}: {
  whose: string | undefined;
  additions: readonly ListedYearlyAddition[];
  /** Where Show more goes, where there are more. */
  moreHref: string | undefined;
  today: string;
}) {
  // As it was when it was opened, so that a change made since is refused.
  const [changing, setChanging] = useState<ListedYearlyAddition>();
  return (
    <section
      aria-labelledby="yearly-additions-made"
      className="flex flex-col gap-1"
    >
      <h3 id="yearly-additions-made" className="text-sm font-medium">
        {whose ? `${whose}’s Yearly additions` : "Yearly additions"}
      </h3>
      {additions.length === 0 ? (
        <p className="text-sm text-muted-foreground">None yet.</p>
      ) : (
        <ul className="max-w-3xl divide-y text-sm">
          {additions.map((addition) => (
            <li key={addition.id} className="flex items-baseline gap-3 py-2">
              <span className="w-20 shrink-0 font-medium tabular-nums">
                +{countedText(addition.amount, addition.unit)}
              </span>
              <span className="flex-1">
                {addition.workerName}, {addition.typeName},{" "}
                {yearlyYearsText(addition)}
                <span className="block text-xs text-muted-foreground">
                  “{addition.reason}”, {addition.madeBy.name},{" "}
                  {shortDayText(addition.madeAt.slice(0, 10))}
                </span>
                {addition.notCounting && (
                  <span className="block text-xs text-amber-700 dark:text-amber-400">
                    {notCountingText(addition.notCounting)}
                  </span>
                )}
              </span>
              <Link
                to={yearlyAdditionHref(addition.id)}
                aria-label={`History of ${addition.workerName}’s Yearly addition to ${addition.typeName}`}
                className="text-xs underline-offset-4 hover:underline"
              >
                History
              </Link>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Change ${addition.workerName}’s Yearly addition to ${addition.typeName}`}
                onClick={() => setChanging(addition)}
              >
                Change
              </Button>
            </li>
          ))}
        </ul>
      )}
      {moreHref && (
        <Link
          to={moreHref}
          preventScrollReset
          className="self-start text-sm underline-offset-4 hover:underline"
        >
          Show more
        </Link>
      )}
      {changing && (
        <YearlyAdditionChangeDialog
          addition={changing}
          today={today}
          onClose={() => setChanging(undefined)}
        />
      )}
    </section>
  );
}
