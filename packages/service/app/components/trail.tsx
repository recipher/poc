import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { findApp, findUnmigrated } from "@poc/chrome/apps";
import { ShellLink } from "@poc/frame/react-router";
import { Badge } from "@poc/ui/components/badge";
import { cn } from "@poc/ui/lib/utils";

import type { NamedUser, PageView, Session } from "../data/service.server";
import { Fragment } from "react";

import {
  gapBetween,
  lanes as lanesOf,
  statusLabels,
  viaLabel,
} from "../lib/trail";

export interface TrailProps {
  sid: string;
  session: Session | undefined;
  pageViews: PageView[];
  user: NamedUser | undefined;
  impersonatedBy: NamedUser | undefined;
}

const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

const rowDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const rowClock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

function rowTime(time: Date) {
  return `${rowDay.format(time)} ${rowClock.format(time)}`;
}

function end(session: Session) {
  if (session.status === "live") return "now";
  return dateTime.format(session.ended ?? session.lastViewed);
}

/** A Session's Trail (ADR 0037). */
export function Trail({
  sid,
  session,
  pageViews,
  user,
  impersonatedBy,
}: TrailProps) {
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Session" className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">{user?.name ?? "Trail"}</h2>
        <p className="text-sm text-muted-foreground">
          Session <code className="text-foreground">{sid}</code>
        </p>
        {session && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              {dateTime.format(session.started)} to {end(session)}
            </span>
            <Badge
              variant={session.status === "live" ? "default" : "outline"}
              className={cn(
                session.status === "live" &&
                  "bg-green-600 text-white dark:bg-green-500",
              )}
            >
              {statusLabels[session.status]}
            </Badge>
            {impersonatedBy && (
              <Badge variant="destructive">
                Impersonated by {impersonatedBy.name}
              </Badge>
            )}
          </p>
        )}
      </section>
      {pageViews.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No Page views in this Session.
        </p>
      ) : (
        <TabLanes pageViews={pageViews} />
      )}
    </div>
  );
}

function TabLanes({ pageViews }: { pageViews: PageView[] }) {
  const lanes = lanesOf(pageViews);
  const lastInLane = new Map(pageViews.map((view) => [view.tab, view.id]));
  const firstInLane = new Map(
    [...pageViews].reverse().map((view) => [view.tab, view.id]),
  );
  return (
    <div
      role="table"
      aria-label="Trail"
      className="grid gap-x-3 text-sm"
      style={{
        gridTemplateColumns: `auto repeat(${lanes.length}, minmax(14rem, 1fr))`,
      }}
    >
      <div role="row" className="col-span-full grid grid-cols-subgrid border-b">
        <span role="columnheader" className="pb-1 font-semibold">
          Time (UTC)
        </span>
        {lanes.map(({ tab, label }) => (
          <span key={tab} role="columnheader" className="pb-1 font-semibold">
            {label}
          </span>
        ))}
      </div>
      {pageViews.map((view, index) => {
        const gap =
          index > 0
            ? gapBetween(pageViews[index - 1].time, view.time)
            : undefined;
        return (
          <Fragment key={view.id}>
            {gap !== undefined && (
              <div
                role="row"
                className="col-span-full my-2 border-y border-dashed py-1 text-center text-xs text-muted-foreground"
              >
                {gap} min gap
              </div>
            )}
            <div role="row" className="col-span-full grid grid-cols-subgrid">
              <span
                role="cell"
                className="py-2 font-mono text-xs text-muted-foreground"
              >
                {rowTime(view.time)}
              </span>
              {lanes.map(({ tab, label }) => (
                <div key={tab} className="min-w-0 border-l pl-2">
                  {tab === view.tab && (
                    <PageViewCard
                      view={view}
                      lane={label}
                      lineAbove={index > 0 && firstInLane.get(tab) === view.id}
                      last={lastInLane.get(tab) === view.id}
                    />
                  )}
                </div>
              ))}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

/** Non-Platform Apps are Unmigrated Applications whose Location is an external URL. */
function PageViewCard({
  view,
  lane,
  lineAbove,
  last,
}: {
  view: PageView;
  lane: string;
  lineAbove: boolean;
  last: boolean;
}) {
  const app = findApp(view.app);
  return (
    <div
      role="group"
      aria-label={lane}
      className={cn(
        "flex min-w-0 flex-col gap-0.5 py-2",
        lineAbove && "border-t pt-2.5",
        !last && "border-b pb-2.5",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span role="cell" className="flex items-center gap-1 font-medium">
          {app ? (
            app.label
          ) : (
            <>
              {findUnmigrated(view.app)?.label ?? view.app}{" "}
              <span className="inline-flex items-center gap-0.5 text-xs font-normal text-muted-foreground">
                <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
                left the Shell
              </span>
            </>
          )}
        </span>
        <Badge role="cell" variant="secondary">
          {viaLabel(view.via)}
        </Badge>
      </div>
      <span role="cell">{view.title}</span>
      <span role="cell" className="truncate font-mono text-xs">
        {app ? (
          <ShellLink app={view.app} to={view.location} className="underline">
            {view.location}
          </ShellLink>
        ) : (
          <a
            href={view.location}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            {view.location}
          </a>
        )}
      </span>
    </div>
  );
}
