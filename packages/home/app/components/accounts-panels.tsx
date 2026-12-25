import type { AppSlug } from "@poc/chrome/apps";

import type { AccountsPulse } from "../data/dashboard.server";
import type { ManagedAccounts } from "../data/sections.server";
import { accountFilter } from "../lib/account-filter";
import { hasLeaveToDecide, type TimePart } from "../lib/time-part";
import type { ManagerSummary } from "../lib/time-summary.server";
import { ActivePayRuns } from "./active-pay-runs";
import { BriefingColumns } from "./briefing";
import { EntitiesPanel } from "./entities-panel";
import { LeaveToDecide, WhosOff } from "./team-time-panels";
import { WorkforceSnapshot } from "./workforce-snapshot";

/**
 * What the Accounts a User manages show, for the hats they wear there: none
 * for a side whose hat they don't. In each column, the Workforce hat's
 * panels go above the Payroll hat's.
 */
export function AccountsPanels({
  accounts,
  pulse: { payroll, workforce },
  team,
  maintenance,
}: {
  accounts: ManagedAccounts;
  pulse: AccountsPulse;
  /** What Time says of their Workers. */
  team: TimePart<ManagerSummary>;
  /** The Apps under Maintenance. */
  maintenance: readonly AppSlug[];
}) {
  if (!payroll && !workforce) return null;
  const { scoped } = accounts;
  const account = accountFilter(accounts);
  const time = { team, account, scoped: scoped !== null };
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
