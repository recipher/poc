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
  /** The Session, or undefined if it has no Page views. */
  session: Session | undefined;
  /** Its Page views, in time order. */
  pageViews: PageView[];
  /** The User whose Session it is. */
  user: NamedUser | undefined;
  /** The Impersonator, if the Session has an Impersonation. */
  impersonatedBy: NamedUser | undefined;
}

/** A Session's start and end, by the browser's clock, in UTC. */
const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

/** The day a Page view happened, by the browser's clock, in UTC. */
const rowDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** The time of day a Page view happened, by the browser's clock, in UTC. */
const rowClock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

/** When a Page view happened, as "20 Dec 10:00:00", with no comma. */
function rowTime(time: Date) {
  return `${rowDay.format(time)} ${rowClock.format(time)}`;
}

/**
 * When the Session ended: at its `Session ended` once signed out, at its
 * last Page view once expired, and not yet while live.
 */
function end(session: Session) {
  if (session.status === "live") return "now";
  return dateTime.format(session.ended ?? session.lastViewed);
}

/**
 * A Session's Trail (ADR 0037): a header with the User, as an `h2` under
 * Service's App header, the Session id, start to end and how it ended, then
 * its Page views in time order, each with its App, how the User got there,
 * its title and its Location.
 */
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

/**
 * The Page views in time order, one row each, in lanes: a column per
 * browser tab, in order of first use, each Page view in its own tab's.
 */
function TabLanes({ pageViews }: { pageViews: PageView[] }) {
  const lanes = lanesOf(pageViews);
  // Each lane's last Page view, which has no line below it.
  const lastInLane = new Map(pageViews.map((view) => [view.tab, view.id]));
  // Each lane's first Page view, which has a line above it unless it's the
  // Session's first.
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
              // Across every lane: the User stepped away from them all.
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

/**
 * A Page view in its lane, as the cells of its row. One whose App isn't a
 * Platform App is leaving the Shell for an Unmigrated Application: its
 * Location is the Unmigrated Application's address, a plain link.
 */
function PageViewCard({
  view,
  lane,
  lineAbove,
  last,
}: {
  view: PageView;
  lane: string;
  /** Whether it's its lane's first but not the Session's, with a line above it. */
  lineAbove: boolean;
  /** Whether it's its lane's last, with no line below it. */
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
