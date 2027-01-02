import { cn } from "@poc/ui/lib/utils";
import { searchOf } from "@poc/ui/lib/search-string";
import { Link, useLocation } from "react-router";

import { categoryColour } from "../lib/type-colours";

/** A Requested request of the Worker's, in words, with who it waits for. */
export interface RequestWaiting {
  id: string;
  typeName: string;
  colour: number;
  dates: string;
  daysText: string;
  /** By role: "a Workforce manager or an HR manager". */
  waitsForText: string;
}

/** The Worker's open requests, in any Leave year, each opening. */
export function OpenRequests({
  requests,
}: {
  requests: readonly RequestWaiting[];
}) {
  const { search } = useLocation();
  if (requests.length === 0) return null;
  const opening = (id: string) => {
    const params = new URLSearchParams(search);
    params.set("timeoff", id);
    return searchOf(params);
  };
  return (
    <section
      aria-labelledby="open-requests"
      className="flex max-w-3xl flex-col gap-2 text-sm"
    >
      <h2 id="open-requests" className="font-medium">
        Requested
      </h2>
      <ul className="flex flex-col gap-2">
        {requests.map((request) => (
          <li key={request.id}>
            <Link
              to={{ search: opening(request.id) }}
              preventScrollReset
              className="flex items-center gap-3 rounded-md border px-3 py-2 hover:bg-muted"
            >
              <span
                aria-hidden
                className={cn(
                  "size-2.5 shrink-0 rounded-full",
                  categoryColour(request.colour).solid,
                )}
              />
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">
                  {request.typeName}, {request.dates} · {request.daysText}
                </span>
                <span className="text-muted-foreground">
                  Waiting for {request.waitsForText}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
