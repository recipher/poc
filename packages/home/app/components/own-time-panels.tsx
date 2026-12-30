import type { ApproverKind, WorkerSummary } from "@poc/tools/time-home";
import { Badge } from "@poc/ui/components/badge";
import { formatDate } from "@poc/ui/lib/date";

import type { TimePart } from "../lib/time-part";
import { amountText, spanText } from "../lib/time-text";
import { BriefingColumns, BriefingPanel } from "./briefing";
import { LoadingLines, WakingUp } from "./app-notice";
import { TimeNotice } from "./time-notice";

export function OwnTimePanels({ own }: { own: TimePart<WorkerSummary> }) {
  if (own.kind === "absent") return null;
  if (own.kind === "maintenance" || own.kind === "failed") {
    return <TimeNotice part={own} />;
  }
  const summary = own.kind === "data" ? own.data : undefined;
  return (
    <BriefingColumns
      rail={
        <>
          <BriefingPanel
            title="Balances"
            detail="This Leave year"
            link={{
              app: "time",
              to: "/my-time-off",
              label: "View My time off",
            }}
          >
            {summary ? (
              <Balances balances={summary.balances} />
            ) : (
              <LoadingLines />
            )}
          </BriefingPanel>
          {summary?.timesheet !== null && (
            <BriefingPanel
              title="Timesheet"
              detail="This week"
              link={{
                app: "time",
                to: "/my-timesheet",
                label: "View My timesheet",
              }}
            >
              {summary?.timesheet ? (
                <Timesheet timesheet={summary.timesheet} />
              ) : (
                <LoadingLines />
              )}
            </BriefingPanel>
          )}
        </>
      }
    >
      <BriefingPanel
        title="Coming up"
        detail="Next 60 days"
        link={{ app: "time", to: "/my-time-off", label: "View all in Time" }}
      >
        {summary ? (
          <ComingUp comingUp={summary.comingUp} />
        ) : (
          <>
            <LoadingLines lines={3} />
            {own.kind === "waiting" && own.slow && <WakingUp app="Time" />}
          </>
        )}
      </BriefingPanel>
    </BriefingColumns>
  );
}

type Item = WorkerSummary["comingUp"]["items"][number];

function ComingUp({
  comingUp: { items, hasMore },
}: {
  comingUp: WorkerSummary["comingUp"];
}) {
  if (items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing coming up in the next 60 days.
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-border/80">
        {items.map((item) => {
          const { key, title, dates, badge, waiting } = shown(item);
          return (
            <li
              key={key}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-sm"
            >
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="font-medium">{title}</span>
                {badge}
                {waiting && (
                  <span className="text-xs text-muted-foreground">
                    {waiting}
                  </span>
                )}
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {dates}
              </span>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <p className="text-xs text-muted-foreground">
          The first {items.length}. More are in Time.
        </p>
      )}
    </>
  );
}

function shown(item: Item) {
  if (item.kind === "timeOff") {
    return {
      key: item.id,
      title: item.typeName,
      dates: spanText(item),
      badge: stateBadges[item.state],
      waiting:
        item.state === "requested" && item.waitsFor?.length
          ? waitingText(item.waitsFor)
          : undefined,
    };
  }
  const { kind, date, name } = item;
  return {
    key: `${kind} ${date} ${name}`,
    title: name ?? "Closed",
    dates: formatDate(date),
    badge: (
      <Badge variant="outline">
        {kind === "holiday" ? "Holiday" : "Closure"}
      </Badge>
    ),
  };
}

const approverNames: Record<ApproverKind, string> = {
  workforce_manager: "a Workforce manager",
  hr_manager: "an HR manager",
  account_owner: "the Account Owner",
  hr_team: "the HR team",
};

const anyOf = new Intl.ListFormat("en-GB", { type: "disjunction" });

const waitingText = (kinds: readonly ApproverKind[]) =>
  `Waiting for ${anyOf.format(kinds.map((kind) => approverNames[kind]))}`;

const stateBadges = {
  requested: (
    <Badge
      variant="outline"
      className="border-amber-500/40 text-amber-700 dark:text-amber-400"
    >
      Requested
    </Badge>
  ),
  approved: <Badge variant="secondary">Approved</Badge>,
  recorded: <Badge variant="secondary">Recorded</Badge>,
} as const;

function Balances({ balances }: Pick<WorkerSummary, "balances">) {
  if (balances.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No Balances in this Leave year.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border/70">
      {balances.map(
        ({ typeId, typeName, unit, remaining, booked, requested }) => {
          const taken = [
            booked > 0 && `${amountText(booked, unit)} booked`,
            requested > 0 && `${amountText(requested, unit)} Requested`,
          ].filter((each) => each !== false);
          return (
            <li
              key={typeId}
              className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">{typeName}</span>
                {taken.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {taken.join(" · ")}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums">
                {amountText(remaining, unit)} {remaining < 0 ? "over" : "left"}
              </span>
            </li>
          );
        },
      )}
    </ul>
  );
}

const todayLabels = {
  recorded: "Recorded",
  notWorked: "Not worked",
  notRecorded: "Not recorded yet",
  nothingExpected: "Nothing Expected",
} as const;

function Timesheet({
  timesheet: { recordedDays, expectedDays, missingDays, today },
}: {
  timesheet: NonNullable<WorkerSummary["timesheet"]>;
}) {
  return (
    <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
      <p>
        <span className="text-2xl font-semibold text-foreground tabular-nums">
          {recordedDays}
        </span>{" "}
        {recordedDays === 1 ? "day" : "days"} recorded · {expectedDays} Expected
        {missingDays > 0 && (
          <>
            {" · "}
            <span className="font-medium text-amber-700 dark:text-amber-400">
              {missingDays} Missing
            </span>
          </>
        )}
      </p>
      <p>Today: {todayLabels[today]}</p>
    </div>
  );
}
