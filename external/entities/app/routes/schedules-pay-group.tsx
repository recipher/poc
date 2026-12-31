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

const tabs: { label: string; path: string; managers?: true }[] = [
  { label: "Schedules", path: "" },
  { label: "Generations", path: "/generations", managers: true },
  { label: "Changes", path: "/changes", managers: true },
];

export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const found = await entities.findSchedulePayGroup(params.payGroupId);
  if (!found) throw data(null, { status: 404 });
  const { payGroup, legalEntity, milestoneSet } = found;
  const by = seenAs(
    await requirePayGroupView(context, {
      payGroupId: payGroup.id,
      accountId: legalEntity.accountId,
    }),
  );
  const { whole, employerOfRecord, payrollProvider } = by;
  const administrator = await isAdministrator(context);
  const parties =
    whole || payrollProvider
      ? await partiesOf(entities, payGroup.payrollProviderId, legalEntity.id)
      : undefined;
  const restore = by.manages ? " Restore it to generate." : "";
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
    manages: by.manages,
    accountLinked: by.byAccount,
    payGroupsLinked: whole || payrollProvider,
    // Track's viewers are Entities', but for Payroll providers' members.
    tracked: whole || employerOfRecord,
    generatable: by.manages && !payGroup.archived && !legalEntity.archived,
    readOnly: payGroup.archived
      ? `Archived: its Live Schedules stay readable.${restore}`
      : legalEntity.archived
        ? `Its Legal Entity is Archived: its Live Schedules stay readable.${restore}`
        : undefined,
    payDates: payDateStructureInWords(payGroup),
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

export default function SchedulesPayGroup({
  loaderData,
}: Route.ComponentProps) {
  const {
    payGroup,
    legalEntity,
    parties,
    administrator,
    manages,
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
            label: "Legal Entity",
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
          .filter((tab) => manages || !tab.managers)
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

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <SchedulePayGroupNotFound error={error} />;
}
