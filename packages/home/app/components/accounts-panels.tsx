import type { ManagerSummary } from "@poc/tools/time-home";
import type { AppSlug } from "@poc/chrome/apps";

import type { AccountsPulse } from "../data/dashboard.server";
import type { ManagedAccounts } from "../data/sections.server";
import { accountFilter } from "../lib/account-filter";
import { hasLeaveToDecide, type TimePart } from "../lib/time-part";
import { ActivePayRuns } from "./active-pay-runs";
import { BriefingColumns } from "./briefing";
import { EntitiesPanel } from "./entities-panel";
import { LeaveToDecide, WhosOff } from "./team-time-panels";
import { WorkforceSnapshot } from "./workforce-snapshot";

export function AccountsPanels({
  accounts,
  pulse: { payroll, workforce },
  team,
  teamAccount,
  coversWorkers,
  maintenance,
}: {
  accounts: ManagedAccounts;
  pulse: AccountsPulse;
  team: TimePart<ManagerSummary>;
  /** What narrows Team to these Workers, if anything does: `teamAccountFilter`. */
  teamAccount: string | null;
  coversWorkers: boolean;
  maintenance: readonly AppSlug[];
}) {
  if (!payroll && !workforce) return null;
  const { scoped } = accounts;
  const account = accountFilter(accounts);
  const time = { team, account: teamAccount, scoped: scoped !== null };
  const leaveToDecide = workforce && hasLeaveToDecide(team) && (
    <LeaveToDecide {...time} />
  );
  const payRuns = payroll && (
    <ActivePayRuns
      payRuns={payroll.activePayRuns}
      account={account}
      scoped={scoped !== null}
      maintenance={maintenance}
    />
  );
  return (
    <BriefingColumns
      rail={
        <>
          {workforce && <WhosOff {...time} />}
          {workforce && (
            <WorkforceSnapshot
              workforce={workforce}
              scoped={scoped}
              listHoldsMore={coversWorkers}
              maintenance={maintenance}
            />
          )}
          {payroll && (
            <EntitiesPanel
              entities={payroll.entities}
              account={account}
              scoped={scoped !== null}
              maintenance={maintenance}
            />
          )}
        </>
      }
    >
      {leaveToDecide || payRuns ? (
        <>
          {leaveToDecide}
          {payRuns}
        </>
      ) : null}
    </BriefingColumns>
  );
}
