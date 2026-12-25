import { appLabel } from "@poc/chrome/apps";
import { useNudges } from "@poc/nudge/react-router";

import type { AdministratorPulse } from "../data/dashboard.server";
import type { AdministratorHomeData } from "../lib/administrator-home.server";
import type { AppAnswer } from "../lib/app-answer";
import {
  type DraftSchedules,
  draftSchedulesAttention,
  maintenanceAttention,
  misassignedAttention,
  payRunAttention,
} from "../lib/attention";
import { ActivePayRuns } from "./active-pay-runs";
import { AttentionStrip } from "./attention-strip";
import { Briefing, BriefingColumns } from "./briefing";
import { type KeyFigure, KeyFigures } from "./key-figures";
import { RetryNote } from "./retry-note";
import { Streamed } from "./streamed";
import { WorkforceChanges } from "./workforce-changes";

/** An Administrator's Home: the state of the whole business. */
export function AdministratorHome({
  pulse,
  maintenance,
  draftSchedules,
}: AdministratorHomeData & {
  /** Entities' count of them. */
  draftSchedules: Promise<AppAnswer<DraftSchedules>>;
}) {
  // Each kind of record Home copies: the page changes without a reload once
  // its Copy has.
  useNudges({
    kinds: ["worker", "account", "legal-entity", "pay-group", "pay-run"],
  });
  return (
    <Briefing>
      <Streamed from={draftSchedules}>
        {({ answer, waiting }) => (
          <AttentionStrip
            items={[
              ...maintenanceAttention(maintenance.map(appLabel)),
              ...payRunAttention(pulse.payRuns),
              ...(answer?.kind === "data"
                ? draftSchedulesAttention(answer.data)
                : []),
              ...misassignedAttention(pulse.misassigned),
            ]}
            note={
              answer?.kind === "failed" && (
                <RetryNote waiting={waiting}>
                  Home couldn’t count the Draft Schedules.
                </RetryNote>
              )
            }
          />
        )}
      </Streamed>
      <KeyFigures figures={figuresOf(pulse)} maintenance={maintenance} />
      <BriefingColumns
        rail={
          <WorkforceChanges
            starters={pulse.starters}
            leavers={pulse.leavers}
            maintenance={maintenance}
          />
        }
      >
        <ActivePayRuns
          payRuns={pulse.activePayRuns}
          maintenance={maintenance}
        />
      </BriefingColumns>
    </Briefing>
  );
}

const count = new Intl.NumberFormat("en-GB");

function figuresOf({
  workers,
  accounts,
  legalEntities,
  payGroups,
  payRuns,
}: AdministratorPulse): KeyFigure[] {
  const troubles = [
    payRuns.overdue > 0 && `${count.format(payRuns.overdue)} Overdue`,
    payRuns.blocked > 0 && `${count.format(payRuns.blocked)} Blocked`,
  ].filter((trouble) => trouble !== false);
  return [
    {
      label: "Active workers",
      value: workers.active,
      detail: `of ${count.format(workers.total)} Workers`,
      app: "worker",
      to: "/",
    },
    {
      label: "Open accounts",
      value: accounts.open,
      detail: `of ${count.format(accounts.total)} Accounts`,
      app: "account",
      to: "/",
    },
    {
      label: "Legal Entities",
      value: legalEntities,
      detail: `${count.format(payGroups)} ${payGroups === 1 ? "Pay group" : "Pay groups"}`,
      app: "entities",
      to: "/entities",
    },
    {
      label: "Active Pay runs",
      value: payRuns.active,
      detail: troubles.join(" · ") || "All on track",
      warning: troubles.length > 0,
      app: "track",
      to: "/pay-runs",
    },
  ];
}
