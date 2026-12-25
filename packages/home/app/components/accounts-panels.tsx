import type { AppSlug } from "@poc/chrome/apps";

import type { AccountsPulse } from "../data/dashboard.server";
import type { ManagedAccounts } from "../data/sections.server";
import { accountFilter } from "../lib/account-filter";
import { ActivePayRuns } from "./active-pay-runs";
import { BriefingColumns } from "./briefing";
import { EntitiesPanel } from "./entities-panel";
import { WorkforceSnapshot } from "./workforce-snapshot";

/**
 * What the Accounts a User manages show, for the hats they wear there: none
 * for a side whose hat they don't. In each column, the Workforce hat's
 * panels go above the Payroll hat's.
 */
export function AccountsPanels({
  accounts,
  pulse: { payroll, workforce },
  maintenance,
}: {
  accounts: ManagedAccounts;
  pulse: AccountsPulse;
  /** The Apps under Maintenance. */
  maintenance: readonly AppSlug[];
}) {
  if (!payroll && !workforce) return null;
  const { scoped } = accounts;
  const account = accountFilter(accounts);
  return (
    <BriefingColumns
      rail={
        <>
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
      {payroll && (
        <ActivePayRuns
          payRuns={payroll.activePayRuns}
          account={account}
          scoped={scoped !== null}
          maintenance={maintenance}
        />
      )}
    </BriefingColumns>
  );
}
