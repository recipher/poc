import type { Sections } from "../data/sections.server";
import { AccountsSection } from "./accounts-section";
import { Briefing } from "./briefing";
import { MyWorkSection } from "./my-work-section";
import { OwnsNothing } from "./owns-nothing";

/**
 * Home for anyone but an Administrator: the Accounts they manage, then their
 * own work, with headings only when there are both. Their own work goes
 * first when it goes on and every one of their Accounts is Archived.
 */
export function SectionsHome({
  name,
  sections: { accounts, worker },
}: {
  /** The User's. */
  name: string | undefined;
  sections: Sections;
}) {
  if (!accounts && !worker) return <OwnsNothing name={name} />;
  const headed = accounts !== null && worker !== null;
  const accountsSection = accounts && (
    <AccountsSection key="accounts" accounts={accounts} headed={headed} />
  );
  const myWork = worker && (
    <MyWorkSection key="my-work" worker={worker} headed={headed} />
  );
  const allArchived =
    accounts !== null &&
    accounts !== "unavailable" &&
    accounts.active.length === 0;
  const working =
    worker !== null && worker !== "unavailable" && !worker.archived;
  return (
    <Briefing>
      {allArchived && working
        ? [myWork, accountsSection]
        : [accountsSection, myWork]}
    </Briefing>
  );
}
