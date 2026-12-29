import { trackPayGroupPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";
import { Flag } from "@poc/ui/components/flag";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Link, Outlet, useLocation } from "react-router";

import {
  BackToSchedules,
  SchedulePayGroupNotFound,
} from "../components/schedule-pay-group-not-found";
import {
  BelongsTo,
  OperationsTeam,
  PayrollProvider,
} from "../components/legal-entity-details";
import { OptionalLink } from "../components/optional-link";
import {
  entitiesDataContext,
  type EntitiesData,
} from "../data/legal-entities.server";
import { isAdministrator } from "../lib/fga.server";
import { seenAs } from "../data/legal-entity-access.server";
import { requirePayGroupView } from "../lib/legal-entity-access.server";
import { milestoneSetsPath } from "../lib/milestone-set-search";
import { payDateStructureInWords, payGroupAnchor } from "../lib/pay-groups";
import { schedulesPath, useScheduleSearch } from "../lib/schedule-search";
import { legalEntitiesPath } from "../lib/search";

import type { Route } from "./+types/schedules-pay-group";

/**
 * The Pay group's tabs, each a child route at its address plus `path`:
 * Schedules, the index, at the page's own address, then Generations and
 * Changes.
 */
const tabs: { label: string; path: string; administrator?: true }[] = [
  { label: "Schedules", path: "" },
  // How its Schedules were made, and its History, which only an
  // Administrator sees.
  { label: "Generations", path: "/generations", administrator: true },
  { label: "Changes", path: "/changes", administrator: true },
];

/**
 * The Pay group, Archived or not, with its Legal Entity, whom that belongs
 * to, the Payroll provider that runs the Pay group, its Legal Entity's
 * Operations team and its Milestone set's latest version: Not found for an
 * unknown or malformed id. Its Employer of record's Accounts see none of
 * its parties (ADR 0064). A Payroll provider's members see whom it belongs
 * to and its Operations team, with no Milestone set, Payroll provider or
 * link to Track, which isn't theirs (ADR 0110).
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity, milestoneSet } = found;
  const { whole, employerOfRecord, payrollProvider } = seenAs(
    await requirePayGroupView(context, {
      payGroupId: payGroup.id,
      accountId: legalEntity.accountId,
    }),
  );
  const administrator = await isAdministrator(context);
  const parties =
    whole || payrollProvider
      ? await partiesOf(entities, payGroup.payrollProviderId, legalEntity.id)
      : undefined;
  // Restoring and generating are an Administrator's alone.
  const restore = administrator ? " Restore it to generate." : "";
  return {
    payGroup: { id: payGroup.id, name: payGroup.name },
    legalEntity: {
      id: legalEntity.id,
      legalName: legalEntity.legalName,
      country: legalEntity.country,
    },
    parties: parties && {
      ...parties,
      payrollProvider: whole ? parties.payrollProvider : undefined,
    },
    administrator,
    // Its Account's page in Account, and its row on its Legal Entity's Pay
    // groups tab, for those who may open them.
    accountLinked: whole,
    payGroupsLinked: whole || payrollProvider,
    // Track's viewers are Entities', but for Payroll providers' members.
    tracked: whole || employerOfRecord,
    // Nothing new is made for an Archived Pay group or Legal Entity: its
    // page is read-only, saying why, and the App header's Generate
    // schedules opens the form on none.
    generatable: !payGroup.archived && !legalEntity.archived,
    readOnly: payGroup.archived
      ? `Archived: its live schedules stay readable.${restore}`
      : legalEntity.archived
        ? `Its legal entity is archived: its live schedules stay readable.${restore}`
        : undefined,
    payDates: payDateStructureInWords(payGroup),
    // `null` for a Payroll provider's member, who's shown none.
    milestoneSet:
      whole || employerOfRecord
        ? milestoneSet && {
            id: milestoneSet.id,
            name: milestoneSet.name,
            version: milestoneSet.version.number,
          }
        : null,
  };
}

/**
 * Whom the Pay group's Legal Entity belongs to, the Payroll provider that
 * runs the Pay group, its own or else its Legal Entity's (ADR 0050), and
 * its Legal Entity's Operations team.
 */
async function partiesOf(
  entities: EntitiesData,
  ownPayrollProviderId: string | null,
  legalEntityId: string,
) {
  const [legalEntity, own] = await Promise.all([
    entities.findLegalEntity(legalEntityId),
    ownPayrollProviderId
      ? entities.findPayrollProvider(ownPayrollProviderId)
      : undefined,
  ]);
  if (!legalEntity) return undefined;
  const payrollProvider = own ?? legalEntity.payrollProvider;
  return {
    belongsTo: legalEntity.belongsTo,
    payrollProvider: {
      id: payrollProvider.id,
      name: payrollProvider.name,
      archived: payrollProvider.archived,
    },
    operationsTeam: legalEntity.operationsTeam,
  };
}

/** The page's title: its Legal Entity's legal name, then its own name. */
const titleOf = (legalName: string, payGroupName: string) =>
  `${legalName} ${payGroupName}`;

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? titleOf(loaderData.legalEntity.legalName, loaderData.payGroup.name)
        : "Schedules",
    },
  ];
}

/**
 * A Pay group's page, beside the Schedules list: its header, titled by its
 * Legal Entity and its name, with its Legal Entity, whom that belongs to,
 * its Payroll provider and Operations team (none of which its Employer of
 * record's Accounts see, and no Payroll provider for a member of it), how
 * its Pay dates are worked out, and its
 * Milestone set at its latest version, and a link to its Pay runs in
 * Track, a line beneath saying why it's read-only when it or its Legal
 * Entity is Archived, above its tabs and the tab below them.
 * Generate is the App header's, not the page's.
 */
export default function SchedulesPayGroup({
  loaderData,
}: Route.ComponentProps) {
  const {
    payGroup,
    legalEntity,
    parties,
    administrator,
    accountLinked,
    payGroupsLinked,
    tracked,
    readOnly,
    payDates,
    milestoneSet,
  } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useScheduleSearch();
  const base = `${schedulesPath}/${payGroup.id}`;

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        back={<BackToSchedules />}
        title={titleOf(legalEntity.legalName, payGroup.name)}
        // How its Schedules' Pay runs are going, in Track.
        actions={
          tracked && (
            <ShellLink
              {...trackPayGroupPage(payGroup.id)}
              className="text-sm underline"
            >
              Pay runs in Track
            </ShellLink>
          )
        }
        details={[
          {
            label: "Legal entity",
            value: (
              <Link
                to={`${legalEntitiesPath}/${legalEntity.id}`}
                className="flex items-center gap-2 underline"
              >
                <Flag
                  country={legalEntity.country}
                  decorative
                  className="h-3 w-4 shrink-0"
                />
                {legalEntity.legalName}
              </Link>
            ),
          },
          ...(parties
            ? [
                {
                  label: "Belongs to",
                  value: (
                    <BelongsTo
                      belongsTo={parties.belongsTo}
                      linked={accountLinked}
                    />
                  ),
                },
                ...(parties.payrollProvider
                  ? [
                      {
                        label: "Payroll provider",
                        value: (
                          <PayrollProvider
                            payrollProvider={parties.payrollProvider}
                            linked={administrator}
                          />
                        ),
                      },
                    ]
                  : []),
                {
                  label: "Operations team",
                  value: (
                    <OperationsTeam
                      operationsTeam={parties.operationsTeam}
                      linked={administrator}
                    />
                  ),
                },
              ]
            : []),
          {
            label: "Pay dates",
            // The Pay group's row on its Legal Entity's Pay groups tab,
            // which its Employer of record's Accounts don't see.
            value: (
              <OptionalLink
                to={`${legalEntitiesPath}/${legalEntity.id}#${payGroupAnchor(payGroup.id)}`}
                linked={payGroupsLinked}
              >
                {payDates}
              </OptionalLink>
            ),
          },
          ...(milestoneSet === null
            ? []
            : [
                {
                  label: "Milestone set",
                  // Milestone sets are an Administrator's alone, so only
                  // they get a link.
                  value: !milestoneSet ? (
                    "None"
                  ) : (
                    <OptionalLink
                      to={`${milestoneSetsPath}/${milestoneSet.id}`}
                      linked={administrator}
                    >
                      {milestoneSet.name}, version {milestoneSet.version}
                    </OptionalLink>
                  ),
                },
              ]),
        ]}
      />
      {readOnly && <p className="text-sm text-muted-foreground">{readOnly}</p>}
      <TabBar
        label="Pay group"
        tabs={tabs
          .filter((tab) => administrator || !tab.administrator)
          .map((tab) => ({
            label: tab.label,
            href: `${base}${tab.path}${search}`,
            // A Generation opened out is still the Generations tab.
            current:
              path === `${base}${tab.path}` ||
              (tab.path !== "" && path.startsWith(`${base}${tab.path}/`)),
          }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </article>
  );
}

/**
 * An unknown Pay group: not found, beside the list. Anything else goes to
 * the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <SchedulePayGroupNotFound error={error} />;
}
