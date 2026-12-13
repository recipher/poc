import { searchOf } from "@poc/ui/lib/search-string";
import { Link, useLocation } from "react-router";

import { shortDayText } from "../lib/days";
import { spanText, stateNames } from "../lib/time-off";

/**
 * The Leave year's Declined and Cancelled Time off, each opening in the
 * panel as Time off on the calendar does, keeping the rest of the query. Time's own, for My time and a
 * Worker's page in Team.
 */
export function DeclinedAndCancelled({
  timeOff,
}: {
  timeOff: readonly {
    id: string;
    typeName: string;
    state: keyof typeof stateNames;
    firstDay: string;
    lastDay: string | null;
    startsAfternoon: boolean;
    endsMorning: boolean;
  }[];
}) {
  const { search } = useLocation();
  const opening = (id: string) => {
    const params = new URLSearchParams(search);
    params.set("timeoff", id);
    return searchOf(params);
  };
  return (
    <section
      aria-labelledby="declined-and-cancelled"
      className="flex flex-col gap-2"
    >
      <h2 id="declined-and-cancelled" className="text-sm font-medium">
        Declined and cancelled
      </h2>
      {timeOff.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          None in this Leave year.
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {timeOff.map((piece) => (
            <li key={piece.id}>
              <Link
                to={{ search: opening(piece.id) }}
                preventScrollReset
                className="hover:underline"
              >
                {piece.typeName},{" "}
                {piece.lastDay === null
                  ? `from ${shortDayText(piece.firstDay)}`
                  : spanText({ ...piece, lastDay: piece.lastDay })}{" "}
                <span className="text-muted-foreground">
                  ({stateNames[piece.state]})
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
