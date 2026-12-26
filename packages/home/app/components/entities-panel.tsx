import type { AppSlug } from "@poc/chrome/apps";
import { ShellLink } from "@poc/frame/react-router";
import { Flag } from "@poc/ui/components/flag";
import { isCountry } from "@poc/ui/lib/countries";

import type {
  EntitiesSummary,
  ListedLegalEntity,
} from "../data/entities.server";
import { ofAccount } from "../lib/account-filter";
import { counted } from "../lib/counted";
import { BelongsToTag } from "./belongs-to-tag";
import { BriefingPanel } from "./briefing";
import { MaintenanceBadge } from "./maintenance-badge";
import { QuickLink } from "./section";

/** The Legal Entities and Pay groups a Payroll manager sees. */
export function EntitiesPanel({
  entities: { legalEntities, employersOfRecord, payGroups, listed },
  account,
  scoped,
  maintenance,
}: {
  entities: EntitiesSummary;
  /** The Account to open Entities' list at, or `null` for them all. */
  account: string | null;
  /** Whether they're all one Account's, so their rows don't say whose. */
  scoped: boolean;
  /** The Apps under Maintenance. */
  maintenance: readonly AppSlug[];
}) {
  return (
    <BriefingPanel
      title="Entities & Pay groups"
      badge={<MaintenanceBadge app="entities" apps={maintenance} />}
      link={{
        app: "entities",
        to: ofAccount("/entities", account, "belongs-to"),
        label: "View all in Entities",
      }}
    >
      <p className="text-xs text-muted-foreground">
        {counted(legalEntities, "Legal Entity", "Legal Entities")}
        {employersOfRecord > 0 && ` (${employersOfRecord} Employer of record)`}
        {" · "}
        {counted(payGroups, "Pay group", "Pay groups")}
      </p>
      {listed.length > 0 && (
        <ul className="divide-y divide-border/70">
          {listed.map((legalEntity) => (
            <li key={legalEntity.id}>
              <Row legalEntity={legalEntity} scoped={scoped} />
            </li>
          ))}
        </ul>
      )}
      <QuickLink app="entities" to="/schedules" className="self-start">
        View Schedules
      </QuickLink>
    </BriefingPanel>
  );
}

function Row({
  legalEntity: { id, legalName, country, belongsTo, payGroups },
  scoped,
}: {
  legalEntity: ListedLegalEntity;
  scoped: boolean;
}) {
  return (
    <ShellLink
      app="entities"
      to={`/entities/${id}`}
      className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-2 text-sm outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        {isCountry(country) && (
          <Flag country={country} className="h-3.5 w-5 rounded-[2px]" />
        )}
        <span className="font-medium">{legalName}</span>
        <BelongsToTag belongsTo={belongsTo} scoped={scoped} />
      </span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {counted(payGroups, "Pay group", "Pay groups")}
      </span>
    </ShellLink>
  );
}
