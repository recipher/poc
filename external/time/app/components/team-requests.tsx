import { Button } from "@poc/ui/components/button";
import { Checkbox } from "@poc/ui/components/checkbox";
import { cn } from "@poc/ui/lib/utils";
import type { ListRow } from "@poc/ui/patterns/list-and-detail";
import { useState } from "react";
import { createPath, useFetcher } from "react-router";

import type { RequestGroup } from "../lib/open-requests.server";
import { requestAddress } from "../lib/search";
import type { TimeOffFormResult } from "../lib/time-off-forms";
import { categoryColour } from "../lib/type-colours";
import { Undecided } from "./undecided";

type Request = RequestGroup["rows"][number];

/**
 * Team's requests, as rows of its list, in groups by who each waits for, every
 * one opening in its Worker's page. Those that wait for the User can be ticked
 * and approved together, each sent as it was shown when ticked: one that has
 * changed since is no longer ticked, and one that changes on the way is refused
 * and said, in the `notice` above the rows. `requests` is left out while the list
 * shows something else, which forgets what was ticked and said. `kept` is Team's
 * own search.
 */
export function useTeamRequests(
  requests:
    | {
        groups: readonly RequestGroup[];
        /** Whether FGA didn't say who else can decide some of them. */
        unsure: boolean;
      }
    | undefined,
  kept: string,
): { rows: ListRow[]; notice: React.ReactNode } {
  const fetcher = useFetcher<TimeOffFormResult>();
  // What each was shown as when it was ticked, by its id.
  const [ticked, setTicked] = useState<Record<string, string>>({});
  const [forgotten, setForgotten] = useState<TimeOffFormResult>();
  if (!requests && fetcher.data !== forgotten) setForgotten(fetcher.data);
  if (!requests && Object.keys(ticked).length > 0) setTicked({});

  const groups = requests?.groups ?? [];
  const chosen = groups
    .flatMap(({ key, rows }) => (key === "you" ? rows : []))
    .filter(({ id, shown }) => ticked[id] === shown);
  const result =
    fetcher.state === "idle" && fetcher.data !== forgotten
      ? fetcher.data
      : undefined;
  const undecided = (result && "ok" in result && result.undecided) || [];
  const noneForYou = groups.length > 0 && groups[0]!.key !== "you";
  const tick = ({ id, shown }: Request, on: boolean) =>
    setTicked((others) => ({ ...others, [id]: on ? shown : "" }));

  const approve = chosen.length > 0 && (
    <fetcher.Form method="post" className="flex flex-col items-start gap-2">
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
          Approving Leave for an Arrival accepts the Arrival too, so check any
          certificate first.
        </p>
      )}
      <Button size="sm" type="submit" disabled={fetcher.state !== "idle"}>
        Approve {chosen.length}
      </Button>
    </fetcher.Form>
  );
  const rows = groups.flatMap(({ key, name, count, rows }) => {
    const group = { name, count, foot: key === "you" && approve };
    return rows.map((row) => ({
      id: row.id,
      href: createPath(requestAddress(row, kept)),
      title: row.workerName,
      details: [
        <span key="what" className="flex items-baseline gap-2">
          <span
            aria-hidden
            className={cn(
              "size-2.5 shrink-0 rounded-full",
              categoryColour(row.colour).solid,
            )}
          />
          <span className="min-w-0">
            {row.typeName}, {row.dates} · {row.daysText}
          </span>
        </span>,
        `${row.accountName ?? "Unallocated"}${
          key === "you" ? "" : ` · Waiting for ${row.waitsForText}`
        }`,
      ],
      group,
      control: key === "you" && (
        <Checkbox
          aria-label={`Choose ${row.workerName}, ${row.typeName}, ${row.dates}`}
          checked={ticked[row.id] === row.shown}
          onCheckedChange={(on) => tick(row, on === true)}
        />
      ),
    }));
  });

  const unsure = requests?.unsure ?? false;
  const notice = (undecided.length > 0 || noneForYou || unsure) && (
    <div className="flex flex-col gap-3 border-b px-6 py-3 text-sm text-muted-foreground">
      <Undecided lines={undecided} />
      {noneForYou && <p>Nothing waits for you.</p>}
      {unsure && (
        <p role="status">
          Time couldn’t check whether anyone else can decide some of these.
          Reload to try again.
        </p>
      )}
    </div>
  );
  return { rows, notice };
}
