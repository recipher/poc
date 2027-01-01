import { UsersIcon } from "@heroicons/react/20/solid";
import type { AppSlug } from "@poc/chrome/apps";
import type { CoveredSummary } from "@poc/tools/time-home";
import type { Noun } from "@poc/ui/lib/noun";
import { NothingYet } from "@poc/ui/patterns/empty-state";

import type { CoveredPulse } from "../data/dashboard.server";
import type { Section } from "../data/sections.server";
import { hrTeamRequests } from "../lib/account-filter";
import { hasLeaveToDecide, type TimePart } from "../lib/time-part";
import { BriefingColumns } from "./briefing";
import { HomeSection } from "./section";
import { LeaveToDecide, WhosOff } from "./team-time-panels";
import { Unavailable } from "./unavailable";
import { WorkforceSnapshot } from "./workforce-snapshot";

const workerNoun: Noun = {
  one: "Worker",
  many: "Workers",
  a: "a",
  it: "they",
};

export function CoveredWorkersSection({
  covered,
  team,
  managesWorkers,
  headed,
  maintenance,
}: {
  covered: NonNullable<Section<CoveredPulse>>;
  team: TimePart<CoveredSummary>;
  managesWorkers: boolean;
  headed: boolean;
  maintenance: readonly AppSlug[];
}) {
  return (
    <HomeSection title="Workers you cover" headed={headed}>
      {covered === "unavailable" ? (
        <Unavailable what="the Workers you cover" />
      ) : covered.workers.total === 0 ? (
        <NothingYet
          icon={UsersIcon}
          noun={workerNoun}
          line="Workers in your teams’ Countries and Regions appear here."
        />
      ) : (
        <BriefingColumns
          rail={
            <>
              <WhosOff
                team={team}
                account={null}
                scoped={false}
                withCountry={covered.severalCountries}
              />
              <WorkforceSnapshot
                workforce={covered}
                scoped={null}
                listHoldsMore={managesWorkers}
                withCountry={covered.severalCountries}
                maintenance={maintenance}
              />
            </>
          }
        >
          {hasLeaveToDecide(team) ? (
            <LeaveToDecide
              team={team}
              account={null}
              viewAll={hrTeamRequests}
              scoped={false}
              withCountry={covered.severalCountries}
            />
          ) : null}
        </BriefingColumns>
      )}
    </HomeSection>
  );
}
