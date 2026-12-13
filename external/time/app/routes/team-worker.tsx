import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { askFga } from "@poc/fga/react-router.server";
import { ShellLink } from "@poc/frame/react-router";
import { useNudges } from "@poc/nudge/react-router";
import { RecordHeader } from "@poc/ui/components/record-header";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@poc/ui/components/sheet";
import { useCallback } from "react";
import { data, Link, useLocation, useSearchParams } from "react-router";

import { BalancesStrip } from "../components/balances-strip";
import { DeclinedAndCancelled } from "../components/declined-and-cancelled";
import { LeaveYears } from "../components/leave-years";
import { TimeOffDetail } from "../components/time-off-detail";
import { workerIdentity } from "../components/worker-identity";
import { CalendarKey, YearCalendar } from "../components/year-calendar";
import { Decide, type Decider, RequestCard } from "../components/request-card";
import { approverTimeOffAction } from "../data/time-off-actions.server";
import { timeDataContext } from "../data/workers.server";
import { shortDayText } from "../lib/days";
import { keepTeamSearch } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";
import { medium, useMatches } from "../lib/use-matches";
import { workerLinks } from "../lib/worker-links.server";
import { requestsToDecideOf } from "../lib/requests-to-decide.server";
import { workerYearOf } from "../lib/worker-year.server";

import type { Route } from "./+types/team-worker";

/**
 * A Worker's page in Team, for the Leave year `:year` starts in: their
 * header, and their Leave year as `workerYearOf` reads it, every Type's
 * Time off included, and whether they're the User's own Worker. Not found
 * for a Worker whose time the User may not manage (`can_manage_time` on
 * `worker:<id>`), or that Time's Copy doesn't hold; a 503 when FGA doesn't
 * answer. An Archived Worker's page opens, with their existing Time off.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { workerId } = params;
  const [manages, decides] = await askFga(context, (asker) =>
    Promise.all([
      asker.check(`worker:${workerId}`, "can_manage_time"),
      asker.check(`worker:${workerId}`, "can_decide_time"),
    ]),
  );
  if (!manages) throw data(null, { status: 404 });
  const worker = await context.get(timeDataContext).findWorker(workerId);
  if (!worker) throw data(null, { status: 404 });
  const [links, year, { myTime }] = await Promise.all([
    workerLinks(context, worker),
    workerYearOf(context, request, {
      workerId,
      year: params.year,
      path: `${sectionPaths.team}/${workerId}`,
    }),
    sectionsOf(context),
  ]);
  const own = myTime === workerId;
  const requests = await requestsToDecideOf(context, year);
  const decider: Decider = own ? "own" : decides ? "decide" : "neither";
  return { worker, links, own, decider, requests, ...year.view };
}

/**
 * Decides a request of the Worker's, for a User who may decide their time
 * (`can_decide_time`, asked afresh): nobody decides their own.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  return approverTimeOffAction(request, context, params.workerId);
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Worker" }];
}

/**
 * The Worker's header, with a way back to Team's list keeping its search,
 * and Open in Worker; their Balances for the Leave year shown, the Leave
 * year as twelve months with a switch to the year before or after, the
 * key, and the year's Declined and Cancelled Time off beneath. Clicking
 * Time off, or one in the list, opens it in a sheet (`?timeoff=<id>`).
 * Each Requested request is a card above the calendar, to approve or
 * decline there or in the sheet. On the User's own page, it says it isn't
 * theirs to decide or record.
 */
export default function TeamWorker({ loaderData }: Route.ComponentProps) {
  const {
    worker,
    links,
    own,
    decider,
    requests,
    year,
    bounds,
    balances,
    today,
    calendar,
    timeOff,
    keyTypes,
    declinedAndCancelled,
    opened,
  } = loaderData;
  // Their request arriving, or decided elsewhere (ADR 0068).
  useNudges({ kinds: ["worker"], id: worker.id });
  const search = keepTeamSearch(useLocation().search);
  const isMedium = useMatches(medium);
  const [, setSearchParams] = useSearchParams();
  const open = useCallback(
    (id: string | undefined) =>
      setSearchParams(
        (params) => {
          if (id) params.set("timeoff", id);
          else params.delete("timeoff");
          return params;
        },
        { preventScrollReset: true },
      ),
    [setSearchParams],
  );
  const myTimeOf = (id?: string) =>
    `${sectionPaths.myTime}/${year}${id ? `?timeoff=${id}` : ""}`;

  return (
    <article className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <Link
          to={{ pathname: sectionPaths.team, search }}
          aria-label="Back to Team"
          className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted"
        >
          <ArrowLeftIcon aria-hidden className="size-5" />
        </Link>
        <RecordHeader
          {...workerIdentity(worker, links)}
          // ADR 0013: a link into another App needs no Check; Worker's own
          // gate answers.
          actions={
            <ShellLink
              app="worker"
              to={`/workers/${worker.id}`}
              className="inline-flex shrink-0 items-center gap-1 text-sm underline"
            >
              Open in Worker
              <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
            </ShellLink>
          }
        />
      </div>
      {own && (
        <p className="rounded-md border bg-muted/40 p-3 text-sm">
          This is you. Your requests aren’t yours to decide, and your Leave
          isn’t yours to record: another Approver does that. Ask for your own
          time off on{" "}
          <Link to={myTimeOf()} className="font-medium underline">
            My time
          </Link>
          .
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          Leave year {shortDayText(bounds.start)} – {shortDayText(bounds.end)}
        </p>
        <LeaveYears
          year={year}
          pathOf={(to) => ({
            pathname: `${sectionPaths.team}/${worker.id}/${to}`,
            search,
          })}
        />
      </div>
      <BalancesStrip
        balances={balances.filter((balance) => balance.year === year)}
      />
      {requests.length > 0 && (
        <section aria-labelledby="to-decide" className="flex flex-col gap-3">
          <h2 id="to-decide" className="font-medium">
            To decide
          </h2>
          {requests.map((request) => (
            <RequestCard
              key={request.id}
              request={request}
              workerName={worker.name}
              decider={decider}
            />
          ))}
        </section>
      )}
      <YearCalendar
        bounds={bounds}
        today={today}
        calendar={calendar}
        timeOff={timeOff}
        onPickDay={(_, held) => {
          if (held) open(held);
        }}
      />
      <CalendarKey types={keyTypes} />
      <DeclinedAndCancelled timeOff={declinedAndCancelled} />
      <Sheet
        open={opened !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) open(undefined);
        }}
      >
        <SheetContent
          side={isMedium ? "right" : "bottom"}
          className="overflow-y-auto p-4"
        >
          <SheetHeader className="p-0">
            <SheetTitle>Time off</SheetTitle>
            <SheetDescription>
              {worker.name}’s time off: what it is and what happened to it.
            </SheetDescription>
          </SheetHeader>
          {opened && (
            <TimeOffDetail
              key={opened.id}
              timeOff={opened}
              calendar={calendar}
              today={today}
              onClose={() => open(undefined)}
            >
              {own ? (
                <p className="text-xs text-muted-foreground">
                  It’s yours, so another Approver decides it. Open it on{" "}
                  <Link to={myTimeOf(opened.id)} className="underline">
                    My time
                  </Link>
                  .
                </p>
              ) : (
                opened.state === "requested" &&
                decider === "decide" && (
                  <Decide
                    key={opened.id}
                    id={opened.id}
                    workerName={worker.name}
                  />
                )
              )}
            </TimeOffDetail>
          )}
        </SheetContent>
      </Sheet>
    </article>
  );
}
