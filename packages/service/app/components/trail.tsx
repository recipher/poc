import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { findApp, unmigratedApplications } from "@poc/chrome/apps";
import { ShellLink } from "@poc/frame/react-router";
import { Badge } from "@poc/ui/components/badge";

import type { PageView, Session } from "../data/service.server";
import { Fragment } from "react";

import {
  gapBetween,
  lanes as lanesOf,
  statusLabels,
  viaLabel,
} from "../lib/trail";

/** A User on the Trail: their `sub`, and their name, or the `sub` without one. */
export interface TrailUser {
  sub: string;
  name: string;
}

export interface TrailProps {
  sid: string;
  /** The Session, or undefined if it has no Page views. */
  session: Session | undefined;
  /** Its Page views, in time order. */
  pageViews: PageView[];
  /** The User whose Session it is. */
  user: TrailUser | undefined;
  /** The Impersonator, if the Session is an Impersonated Session. */
  impersonatedBy: TrailUser | undefined;
}

/** A Session's start and end, by the browser's clock, in UTC. */
const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

/** When a Page view happened, by the browser's clock, in UTC. */
const rowTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

/**
 * When the Session ended: at its `Session ended` once signed out, at its
 * last Page view once expired, and not yet while live.
 */
function end(session: Session) {
  if (session.status === "live") return "now";
  return dateTime.format(session.ended ?? session.lastViewed);
}

/**
 * A Session's Trail (ADR 0037): a header with the User, the Session id,
 * start to end and how it ended, then its Page views in time order, each
 * with its App, how the User got there, its title and its Location.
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
        <h1 className="text-xl font-semibold">{user?.name ?? "Trail"}</h1>
        <p className="text-sm text-muted-foreground">
          Session <code className="text-foreground">{sid}</code>
        </p>
        {session && (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              {dateTime.format(session.started)} to {end(session)}
            </span>
            <Badge variant={session.status === "live" ? "default" : "outline"}>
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
  return (
    <div
      role="table"
      aria-label="Trail"
      className="grid gap-x-3 text-sm"
      style={{
        gridTemplateColumns: `auto repeat(${lanes.length}, minmax(14rem, 1fr))`,
      }}
    >
      <div role="row" className="col-span-full grid grid-cols-subgrid">
        <span role="columnheader" className="border-b pb-1 font-semibold">
          Time (UTC)
        </span>
        {lanes.map(({ tab, label }) => (
          <span
            key={tab}
            role="columnheader"
            className="border-b pb-1 font-semibold"
          >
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
                {rowTime.format(view.time)}
              </span>
              {lanes.map(({ tab, label }) => (
                <div key={tab} className="min-w-0 border-l py-1 pl-2">
                  {tab === view.tab && (
                    <PageViewCard view={view} lane={label} />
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
function PageViewCard({ view, lane }: { view: PageView; lane: string }) {
  const app = findApp(view.app);
  return (
    <div
      role="group"
      aria-label={lane}
      className="flex min-w-0 flex-col gap-0.5 rounded-md border p-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span role="cell" className="flex items-center gap-1 font-medium">
          {app ? (
            app.label
          ) : (
            <>
              {unmigratedApplications.find(({ slug }) => slug === view.app)
                ?.label ?? view.app}{" "}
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
