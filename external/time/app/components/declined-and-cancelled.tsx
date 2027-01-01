import { formatDate } from "@poc/ui/lib/date";
import { searchOf } from "@poc/ui/lib/search-string";
import { TimeOffStateBadge } from "@poc/ui/patterns/time-off-state-badge";
import { Link, useLocation } from "react-router";

import { spanText, type stateNames } from "../lib/time-off";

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
        Declined and Cancelled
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
                  ? `from ${formatDate(piece.firstDay)}`
                  : spanText({ ...piece, lastDay: piece.lastDay })}{" "}
                <TimeOffStateBadge state={piece.state} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
