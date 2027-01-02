import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { QueueListIcon } from "@heroicons/react/20/solid";
import { findApp, findUnmigrated } from "@poc/chrome/apps";
import { ShellLink } from "@poc/frame/react-router";
import { Badge } from "@poc/ui/components/badge";
import { Moment } from "@poc/ui/components/moment";
import { cn } from "@poc/ui/lib/utils";
import { RecordNotFound } from "@poc/ui/patterns/empty-state";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { Fragment } from "react";

import type { NamedUser, PageView, Session } from "../data/service.server";
import { trailNoun } from "../lib/noun";

import { gapBetween, lanes as lanesOf, viaLabel } from "../lib/trail";
import { SessionStatusBadge } from "./session-status-badge";

export interface TrailProps {
  sid: string;
  session: Session | undefined;
  pageViews: PageView[];
  user: NamedUser | undefined;
  impersonatedBy: NamedUser | undefined;
}

/** A Session's Trail (ADR 0037). */
export function Trail({
  sid,
  session,
  pageViews,
  user,
  impersonatedBy,
}: TrailProps) {
  if (!session) return <RecordNotFound icon={QueueListIcon} noun={trailNoun} />;
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Session">
        <RecordHeader
          title={user?.name ?? session.userSub}
          badges={
            <>
              <SessionStatusBadge status={session.status} />
              {impersonatedBy && (
                <Badge tone="warning">
                  Impersonated by {impersonatedBy.name}
                </Badge>
              )}
            </>
          }
          details={[
            { label: "Session", value: <code>{sid}</code> },
            {
              label: "Started",
              value: <Moment at={session.started} seconds />,
            },
            // Nobody hears a Session expire.
            session.ended
              ? { label: "Ended", value: <Moment at={session.ended} seconds /> }
              : {
                  label: "Last Page view",
                  value: <Moment at={session.lastViewed} seconds />,
                },
          ]}
        />
      </section>
      {/* A lane for each tab may need more width than there is. */}
      <div className="overflow-x-auto">
        <TabLanes pageViews={pageViews} />
      </div>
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
          Time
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
                className="py-2 font-mono text-xs whitespace-nowrap text-muted-foreground"
              >
                <Moment at={view.time} seconds />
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
 * A Location that's a whole URL is one the User left the Shell for, an
 * Unmigrated Application's (ADR 0041). It stays one after that application's
 * Admission makes its slug an App's.
 */
const leftTheShell = (view: PageView) => URL.canParse(view.location);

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
  const app = leftTheShell(view) ? undefined : findApp(view.app);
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
              {(findApp(view.app) ?? findUnmigrated(view.app))?.label ??
                view.app}{" "}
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
