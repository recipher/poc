import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { Link, useFetcher, useSearchParams } from "react-router";

import type { RequestGroup } from "../lib/open-requests.server";
import { requestAddress } from "../lib/search";
import type { TimeOffFormResult } from "../lib/time-off-forms";
import { typeColour } from "../lib/type-colours";

type Row = RequestGroup["rows"][number];

/**
 * Team's requests, in groups by who each waits for, every one opening in its
 * Worker's page. Those that wait for the User can be ticked and approved
 * together, each sent as it was shown when ticked: one that has changed
 * since is no longer ticked, and one that changes on the way is refused and
 * said. `kept` is Team's own search.
 */
export function TeamRequests({
  groups,
  unsure,
  kept,
  emptyMessage,
}: {
  groups: readonly RequestGroup[];
  /** Whether FGA didn't say who else can decide some of them. */
  unsure: boolean;
  kept: string;
  /** What to say where there are none at all. */
  emptyMessage: React.ReactNode;
}) {
  const fetcher = useFetcher<TimeOffFormResult>();
  const [params] = useSearchParams();
  // What each was shown as when it was ticked, by its id.
  const [ticked, setTicked] = useState<Record<string, string>>({});
  const chosen = groups
    .flatMap(({ key, rows }) => (key === "you" ? rows : []))
    .filter(({ id, shown }) => ticked[id] === shown);
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const undecided = (result && "ok" in result && result.undecided) || [];
  const tick = ({ id, shown }: Row, on: boolean) =>
    setTicked((others) => ({ ...others, [id]: on ? shown : "" }));
  return (
    <div className="flex flex-col gap-4">
      {undecided.length > 0 && (
        <div
          role="status"
          className="rounded-md border border-amber-500/50 bg-amber-500/5 p-3 text-sm font-medium text-amber-700 dark:text-amber-400"
        >
          {undecided.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </div>
      )}
      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        groups[0]!.key !== "you" && (
          <p className="px-3 text-sm text-muted-foreground">
            Nothing waits for you.
          </p>
        )
      )}
      {groups.map(({ key, name, count, rows }) => (
        <section key={key} className="flex flex-col gap-1">
          <h2 className="px-3 text-xs font-medium text-muted-foreground">
            {name} ({count})
          </h2>
          <ul aria-label={`${name} (${count})`} className="flex flex-col gap-1">
            {rows.map((row) => (
              <li
                key={row.id}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 hover:bg-muted",
                  params.get("timeoff") === row.id && "bg-muted",
                )}
              >
                {key === "you" && (
                  <input
                    type="checkbox"
                    aria-label={`Choose ${row.workerName}, ${row.typeName}, ${row.dates}`}
                    checked={ticked[row.id] === row.shown}
                    onChange={(event) => tick(row, event.target.checked)}
                  />
                )}
                <Link
                  to={requestAddress(row, kept)}
                  aria-current={
                    params.get("timeoff") === row.id ? "page" : undefined
                  }
                  className="flex min-w-0 flex-1 flex-col py-2 text-sm"
                >
                  <span className="truncate text-base font-medium">
                    {row.workerName}
                  </span>
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className={cn(
                        "size-2.5 shrink-0 rounded-full",
                        typeColour(row.colour).solid,
                      )}
                    />
                    <span className="min-w-0">
                      {row.typeName}, {row.dates} · {row.daysText}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {row.accountName ?? "Unallocated"}
                    {key !== "you" && ` · Waiting for ${row.waitsForText}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {key === "you" && chosen.length > 0 && (
            <fetcher.Form
              method="post"
              className="flex flex-col items-start gap-2 px-3"
            >
              <input type="hidden" name="intent" value="approve-requests" />
              <input
                type="hidden"
                name="requests"
                value={JSON.stringify(
                  chosen.map(({ id, workerId, shown, occasionVersion }) => ({
                    id,
                    workerId,
                    shown,
                    occasionVersion,
                  })),
                )}
              />
              {chosen.some(({ mayAcceptArrival }) => mayAcceptArrival) && (
                <p className="text-xs text-muted-foreground">
                  Approving leave for an Arrival accepts the Arrival too, so
                  check any certificate first.
                </p>
              )}
              <Button
                size="sm"
                type="submit"
                disabled={fetcher.state !== "idle"}
              >
                Approve {chosen.length}
              </Button>
            </fetcher.Form>
          )}
        </section>
      ))}
      {unsure && (
        <p role="status" className="px-3 text-xs text-muted-foreground">
          Time couldn’t check whether anyone else can decide some of these.
          Reload to try again.
        </p>
      )}
    </div>
  );
}
