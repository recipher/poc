import { ClipboardDocumentCheckIcon } from "@heroicons/react/20/solid";
import type { AppSlug } from "@poc/chrome/apps";
import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import { formatDate } from "@poc/ui/lib/date";
import { NothingYet } from "@poc/ui/patterns/empty-state";
import { PayRunStatusBadge } from "@poc/ui/patterns/pay-run-status-badge";

import type { ActivePayRun } from "../data/pay-runs.server";
import { ofAccount } from "../lib/account-filter";
import { cycleKindLabels } from "../lib/pay-runs";
import { BelongsToTag } from "./belongs-to-tag";
import { BriefingPanel } from "./briefing";
import { MaintenanceBadge } from "./maintenance-badge";
import { QuickLink } from "./section";

const noun = {
  one: "active Pay run",
  many: "active Pay runs",
  a: "an",
  it: "it",
} as const;

export function ActivePayRuns({
  payRuns,
  account = null,
  scoped = false,
  maintenance,
}: {
  payRuns: readonly ActivePayRun[];
  account?: string | null;
  scoped?: boolean;
  maintenance: readonly AppSlug[];
}) {
  return (
    <BriefingPanel
      title="Active Pay runs"
      badge={<MaintenanceBadge app="track" apps={maintenance} />}
      link={{
        app: "track",
        to: ofAccount("/pay-runs", account),
        label: "View all in Track",
      }}
    >
      {payRuns.length === 0 ? (
        <div className="flex flex-col items-center">
          <NothingYet
            icon={ClipboardDocumentCheckIcon}
            noun={noun}
            line="Pay runs appear here once a Schedule is Live."
          />
          <QuickLink app="entities" to="/schedules">
            View Schedules
          </QuickLink>
        </div>
      ) : (
        <ul className="divide-y divide-border/80">
          {payRuns.map((payRun) => (
            <li key={payRun.id}>
              <Row payRun={payRun} scoped={scoped} />
            </li>
          ))}
        </ul>
      )}
    </BriefingPanel>
  );
}

function Row({ payRun, scoped }: { payRun: ActivePayRun; scoped: boolean }) {
  const { belongsTo, nextMilestone } = payRun;
  const cycleKind = cycleKindLabels[payRun.cycleKind];
  return (
    <ShellLink
      app="track"
      to={`/pay-runs/${payRun.id}`}
      className="-mx-2 flex flex-col gap-1 rounded-md px-2 py-3 outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{payRun.payGroupName}</span>
          {payRun.legalEntity && (
            <span className="text-xs text-muted-foreground">
              {payRun.legalEntity}
            </span>
          )}
          {cycleKind && <Badge variant="outline">{cycleKind}</Badge>}
          {payRun.archived && <ArchivedBadge />}
        </span>
        <span className="flex items-center gap-1">
          {payRun.overdue && <Badge tone="critical">Overdue</Badge>}
          <PayRunStatusBadge status={payRun.status} />
        </span>
      </span>
      <span className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {nextMilestone && (
            <>
              Next Milestone:{" "}
              <span className="text-foreground">{nextMilestone.name}</span>,{" "}
              {formatDate(nextMilestone.plannedDate)}
            </>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {belongsTo && <BelongsToTag belongsTo={belongsTo} scoped={scoped} />}
          <span className="font-medium text-foreground tabular-nums">
            Pay date {formatDate(payRun.payDate)}
          </span>
        </span>
      </span>
    </ShellLink>
  );
}
