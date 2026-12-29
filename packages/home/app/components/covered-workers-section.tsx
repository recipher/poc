import type { AppSlug } from "@poc/chrome/apps";

import type { CoveredPulse } from "../data/dashboard.server";
import type { Section } from "../data/sections.server";
import { BriefingColumns } from "./briefing";
import { HomeSection } from "./section";
import { Unavailable } from "./unavailable";
import { WorkforceSnapshot } from "./workforce-snapshot";

export function CoveredWorkersSection({
  covered,
  headed,
  maintenance,
}: {
  covered: NonNullable<Section<CoveredPulse>>;
  headed: boolean;
  maintenance: readonly AppSlug[];
}) {
  return (
    <HomeSection title="Workers you cover" headed={headed}>
      {covered === "unavailable" ? (
        <Unavailable what="which Workers you cover" />
      ) : covered.workers.total === 0 ? (
        <p className="text-sm text-muted-foreground">
          Your teams don’t cover any Workers yet. Those in your teams’ Countries
          and Regions will appear here.
        </p>
      ) : (
        <BriefingColumns
          rail={
            <WorkforceSnapshot
              workforce={covered}
              scoped={null}
              withCountry={covered.severalCountries}
              maintenance={maintenance}
            />
          }
        >
          {null}
        </BriefingColumns>
      )}
    </HomeSection>
  );
}
