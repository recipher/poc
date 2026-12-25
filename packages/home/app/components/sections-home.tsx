import type { NudgeKind } from "@poc/nudge";
import { useNudges } from "@poc/nudge/react-router";

import type { AccountsPulse } from "../data/dashboard.server";
import type { Sections } from "../data/sections.server";
import { accountFilter } from "../lib/account-filter";
import type { AppAnswer } from "../lib/app-answer";
import { ownAttention, payRunAttention, teamAttention } from "../lib/attention";
import type { SectionsHomeData } from "../lib/sections-home.server";
import { type TimePart, timePart } from "../lib/time-part";
import type {
  ManagerSummary,
  TimeSummary,
  WorkerSummary,
} from "../lib/time-summary.server";
import { AccountsPanels } from "./accounts-panels";
import { AccountsSection } from "./accounts-section";
import { AttentionStrip } from "./attention-strip";
import { Briefing } from "./briefing";
import { MyWorkSection } from "./my-work-section";
import { OwnTimePanels } from "./own-time-panels";
import { OwnsNothing } from "./owns-nothing";
import { Streamed } from "./streamed";

type SectionsHomeProps = SectionsHomeData & {
  /** The Account the address asks for, one of theirs or not. */
  account: string | null;
  /** What Time says of the User, for the hats that see it. */
  time: Promise<AppAnswer<TimeSummary>>;
};

/**
 * Home for anyone but an Administrator: what needs their attention, then the
 * Accounts they manage, then their own work, with headings only when there
 * are both. Their own work goes first when it goes on and every one of their
 * Accounts is Archived.
 */
export function SectionsHome(data: SectionsHomeProps) {
  const { accounts, worker } = data.sections;
  if (!accounts && !worker) return <OwnsNothing name={data.name} />;
  return <Overview {...data} />;
}

function Overview({ time, ...data }: SectionsHomeProps) {
  useNudges({ kinds: nudgeKinds(data.sections, data.pulse) });
  return (
    <Streamed from={time}>
      {(state) => {
        // Another Account's answer isn't shown while this one's is on its
        // way. The User's own part is the same whichever it is, so it stays.
        const team = timePart(state, ({ account, manager }) =>
          account === data.account ? manager : "waiting",
        );
        const own = timePart(state, ({ worker }) => worker);
        return <Briefed {...data} team={team} own={own} />;
      }}
    </Streamed>
  );
}

function Briefed({
  sections: { accounts, worker },
  pulse,
  team,
  own,
  maintenance,
}: SectionsHomeData & {
  team: TimePart<ManagerSummary>;
  own: TimePart<WorkerSummary>;
}) {
  const managed = accounts === "unavailable" ? null : accounts;
  const headed = accounts !== null && worker !== null;
  const allArchived = managed !== null && managed.active.length === 0;
  const working =
    worker !== null && worker !== "unavailable" && !worker.archived;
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
          team={team}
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
    >
      <OwnTimePanels own={own} />
    </MyWorkSection>
  );
  return (
    <Briefing>
      <AttentionStrip
        items={[
          ...(managed && pulse?.payroll
            ? payRunAttention(pulse.payroll.payRuns, accountFilter(managed))
            : []),
          ...(managed && pulse?.workforce && team.kind === "data"
            ? teamAttention(team.data.attention, accountFilter(managed))
            : []),
          ...(working && own.kind === "data"
            ? ownAttention(own.data.attention)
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
