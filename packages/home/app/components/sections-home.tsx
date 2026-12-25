import type { NudgeKind } from "@poc/nudge";
import { useNudges } from "@poc/nudge/react-router";

import type { AccountsPulse } from "../data/dashboard.server";
import type { Sections } from "../data/sections.server";
import { accountFilter } from "../lib/account-filter";
import { payRunAttention } from "../lib/attention";
import type { SectionsHomeData } from "../lib/sections-home.server";
import { AccountsPanels } from "./accounts-panels";
import { AccountsSection } from "./accounts-section";
import { AttentionStrip } from "./attention-strip";
import { Briefing } from "./briefing";
import { MyWorkSection } from "./my-work-section";
import { OwnsNothing } from "./owns-nothing";

/**
 * Home for anyone but an Administrator: what needs their attention, then the
 * Accounts they manage, then their own work, with headings only when there
 * are both. Their own work goes first when it goes on and every one of their
 * Accounts is Archived.
 */
export function SectionsHome(data: SectionsHomeData) {
  const { accounts, worker } = data.sections;
  if (!accounts && !worker) return <OwnsNothing name={data.name} />;
  return <Overview {...data} />;
}

function Overview({
  sections: { accounts, worker },
  pulse,
  maintenance,
}: SectionsHomeData) {
  useNudges({ kinds: nudgeKinds({ accounts, worker }, pulse) });
  const managed = accounts === "unavailable" ? null : accounts;
  const headed = accounts !== null && worker !== null;
  const accountsSection = accounts && (
    <AccountsSection
      key="accounts"
      accounts={accounts}
      headed={headed}
      maintenance={maintenance}
    >
      {managed && pulse && (
        <AccountsPanels
          accounts={managed}
          pulse={pulse}
          maintenance={maintenance}
        />
      )}
    </AccountsSection>
  );
  const myWork = worker && (
    <MyWorkSection
      key="my-work"
      worker={worker}
      headed={headed}
      maintenance={maintenance}
    />
  );
  const allArchived = managed !== null && managed.active.length === 0;
  const working =
    worker !== null && worker !== "unavailable" && !worker.archived;
  return (
    <Briefing>
      <AttentionStrip
        items={[
          ...(managed && pulse?.payroll
            ? payRunAttention(pulse.payroll.payRuns, accountFilter(managed))
            : []),
        ]}
      />
      {allArchived && working
        ? [myWork, accountsSection]
        : [accountsSection, myWork]}
    </Briefing>
  );
}

/** The kinds of record these sections show, by the hats worn in them. */
function nudgeKinds(
  { accounts, worker }: Sections,
  pulse: AccountsPulse | null,
): NudgeKind[] {
  const kinds = new Set<NudgeKind>();
  if (accounts) kinds.add("account");
  if (worker || pulse?.workforce) kinds.add("worker");
  if (pulse?.payroll) {
    kinds.add("legal-entity").add("pay-group").add("pay-run");
  }
  return [...kinds];
}
