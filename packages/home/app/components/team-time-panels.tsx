// What Time shows of the Workers a User manages.
import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { Badge } from "@poc/ui/components/badge";

import type { TimePart } from "../lib/time-part";
import type { ManagerSummary } from "../lib/time-summary.server";
import { amountText, spanText } from "../lib/time-text";
import { BriefingPanel, PanelHeading } from "./briefing";
import { QuickLink } from "./section";
import { LoadingLines, TimeNotice, WakingUp } from "./time-notice";

interface TeamPanelProps {
  team: TimePart<ManagerSummary>;
  /** The Account to open Team at, or `null` for them all. */
  account: string | null;
  /** Whether they're all one Account's, so their rows don't say whose. */
  scoped: boolean;
}

const rowClass =
  "-mx-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md px-2 text-sm outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50";

/** The requests that start soonest, each to decide on in Time. */
export function LeaveToDecide({ team, account, scoped }: TeamPanelProps) {
  const queue = team.kind === "data" ? team.data.leaveToDecide : undefined;
  const all = team.kind === "data" ? team.data.attention.requestedLeave : 0;
  return (
    <BriefingPanel
      title="Leave to decide"
      detail={
        queue?.hasMore ? `First ${queue.items.length} of ${all}` : undefined
      }
      link={{
        app: "time",
        to:
          account === null
            ? "/team?decide=1"
            : `/team?decide=1&account=${account}`,
        label: "View all in Time",
      }}
    >
      {queue ? (
        <ul className="divide-y divide-border/80">
          {queue.items.map((request) => (
            <li key={request.id}>
              <ShellLink
                app="time"
                to={`/team/${request.workerId}/time-off`}
                className={`${rowClass} py-3`}
              >
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-medium">{request.workerName}</span>
                  <span className="text-xs text-muted-foreground">
                    {request.typeName}
                  </span>
                  {!scoped && (
                    <Badge variant="outline">{request.account.name}</Badge>
                  )}
                  {request.warnings.map((warning) => (
                    <Badge
                      key={warning}
                      variant="outline"
                      className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                    >
                      <ExclamationTriangleIcon
                        aria-hidden
                        data-icon="inline-start"
                      />
                      {warningLabels[warning]}
                    </Badge>
                  ))}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular-nums">
                  <span className="font-medium text-foreground">
                    {spanText(request)}
                  </span>
                  <span>{amountText(request.amount, request.unit)}</span>
                </span>
              </ShellLink>
            </li>
          ))}
        </ul>
      ) : (
        <LoadingLines lines={3} />
      )}
    </BriefingPanel>
  );
}

const warningLabels = {
  limit: "Breaks a Limit",
  deficit: "Over Balance",
} as const;

/**
 * Who's off today and soon; or, in its place, why Time's panels aren't
 * here, once for the section.
 */
export function WhosOff({ team, account, scoped }: TeamPanelProps) {
  if (team.kind === "absent") return null;
  if (team.kind === "maintenance" || team.kind === "failed") {
    return <TimeNotice part={team} />;
  }
  const teamPage = account === null ? "/team" : `/team?account=${account}`;
  return (
    <BriefingPanel
      title="Who’s off"
      detail="Today and next 14 days"
      link={{ app: "time", to: teamPage, label: "View Team" }}
    >
      {team.kind === "waiting" ? (
        <>
          <LoadingLines lines={3} />
          {team.slow && <WakingUp />}
        </>
      ) : (
        <Off whosOff={team.data.whosOff} teamPage={teamPage} scoped={scoped} />
      )}
    </BriefingPanel>
  );
}

function Off({
  whosOff: { today, upcoming },
  teamPage,
  scoped,
}: {
  whosOff: ManagerSummary["whosOff"];
  teamPage: string;
  scoped: boolean;
}) {
  if (today.length === 0 && upcoming.items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No one is off over the next 14 days.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <OffList title="Off today" items={today} scoped={scoped} />
      <OffList title="Next 14 days" items={upcoming.items} scoped={scoped} />
      {upcoming.hasMore && (
        <QuickLink app="time" to={teamPage} className="self-start">
          View all in Time
        </QuickLink>
      )}
    </div>
  );
}

function OffList({
  title,
  items,
  scoped,
}: {
  title: string;
  items: ManagerSummary["whosOff"]["today"];
  scoped: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <PanelHeading
        sub
        className="text-xs font-medium tracking-wider text-muted-foreground uppercase"
      >
        {title}
      </PanelHeading>
      <ul aria-label={title} className="divide-y divide-border/70">
        {items.map((item) => (
          <li key={item.id}>
            <ShellLink
              app="time"
              to={`/team/${item.workerId}/time-off`}
              className={`${rowClass} py-2`}
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium">{item.workerName}</span>
                <span className="text-xs text-muted-foreground">
                  {item.typeName}
                </span>
                {!scoped && (
                  <Badge variant="outline">{item.account.name}</Badge>
                )}
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {spanText(item)}
              </span>
            </ShellLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
