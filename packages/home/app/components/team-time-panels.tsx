import type { CoveredSummary, ManagerSummary } from "@poc/tools/time-home";
import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { Badge } from "@poc/ui/components/badge";

import { ofAccount, requestsInTeam, workerInTeam } from "../lib/account-filter";
import type { TimePart } from "../lib/time-part";
import { amountText, spanText } from "../lib/time-text";
import { BriefingPanel, PanelHeading } from "./briefing";
import { QuickLink } from "./section";
import { LoadingLines, WakingUp } from "./app-notice";
import { TimeNotice } from "./time-notice";
import { WhoseWorker } from "./whose-worker";

type Summary = ManagerSummary | CoveredSummary;
type ListedTimeOff = Summary["whosOff"]["today"][number];

/** What each row says of its Worker besides their name. */
interface Says {
  scoped: boolean;
  withCountry?: boolean;
}

interface TeamPanelProps extends Says {
  team: TimePart<Summary>;
  /** What the panel's links narrow Team to, a Worker's by `workerInTeam`: an Account, all the User's, or the Unallocated. */
  account: string | null;
}

function Whose({
  item,
  scoped,
  withCountry,
}: Says & {
  item: Pick<ListedTimeOff, "account"> & { country?: string };
}) {
  return (
    <WhoseWorker
      accountName={scoped ? undefined : (item.account?.name ?? null)}
      country={withCountry ? item.country : undefined}
    />
  );
}

const rowClass =
  "-mx-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md px-2 text-sm outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50";

export function LeaveToDecide({
  team,
  account,
  viewAll = requestsInTeam(account),
  ...says
}: TeamPanelProps & {
  /** Where Team lists them all, if not among the User's Accounts' Requests. */
  viewAll?: string;
}) {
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
        to: viewAll,
        label: "View all in Time",
      }}
    >
      {queue ? (
        <ul className="divide-y divide-border/80">
          {queue.items.map((request) => (
            <li key={request.id}>
              <ShellLink
                app="time"
                to={workerInTeam(request.workerId, account)}
                className={`${rowClass} py-3`}
              >
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-medium">{request.workerName}</span>
                  <span className="text-xs text-muted-foreground">
                    {request.typeName}
                  </span>
                  <Whose item={request} {...says} />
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

export function WhosOff({ team, account, ...says }: TeamPanelProps) {
  if (team.kind === "absent") return null;
  if (team.kind === "maintenance" || team.kind === "failed") {
    return <TimeNotice part={team} />;
  }
  const teamPage = ofAccount("/team", account);
  return (
    <BriefingPanel
      title="Who’s off"
      detail="Today and next 14 days"
      link={{ app: "time", to: teamPage, label: "View Team" }}
    >
      {team.kind === "waiting" ? (
        <>
          <LoadingLines lines={3} />
          {team.slow && <WakingUp app="Time" />}
        </>
      ) : (
        <Off
          whosOff={team.data.whosOff}
          teamPage={teamPage}
          account={account}
          {...says}
        />
      )}
    </BriefingPanel>
  );
}

function Off({
  whosOff: { today, upcoming },
  teamPage,
  ...listed
}: Says & {
  whosOff: Summary["whosOff"];
  teamPage: string;
  account: string | null;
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
      <OffList title="Off today" items={today} {...listed} />
      <OffList title="Next 14 days" items={upcoming.items} {...listed} />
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
  account,
  ...says
}: Says & {
  title: string;
  account: string | null;
  items: readonly ListedTimeOff[];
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
              to={workerInTeam(item.workerId, account)}
              className={`${rowClass} py-2`}
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium">{item.workerName}</span>
                <span className="text-xs text-muted-foreground">
                  {item.typeName}
                </span>
                <Whose item={item} {...says} />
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
