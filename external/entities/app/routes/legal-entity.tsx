import { PencilIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import type { Detail } from "@poc/ui/components/detail-list";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { Fragment } from "react";
import { data, Link, Outlet, redirect, useLocation } from "react-router";

import { isAdministrator } from "../lib/fga.server";
import {
  listPayGroupsSeenAs,
  type SeenAs,
  seenAs,
  workersNamePayGroups,
} from "../data/legal-entity-access.server";
import {
  paidWorkersSeen,
  requireLegalEntityManager,
  requireLegalEntityView,
} from "../lib/legal-entity-access.server";
import { ArchiveLegalEntity } from "../components/archive-legal-entity";
import {
  BelongsTo,
  OperationsTeam,
  PayrollProvider,
} from "../components/legal-entity-details";
import {
  BackToLegalEntities,
  LegalEntityNotFound,
} from "../components/legal-entity-not-found";
import { RestoreForm } from "../components/restore-form";
import {
  entitiesDataContext,
  type LegalEntity as LegalEntityRecord,
} from "../data/legal-entities.server";
import {
  payGroupAnchor,
  payDateStructureInWords,
  type PayGroup,
} from "../lib/pay-groups";
import {
  legalEntitiesPath,
  legalEntityPageOf,
  useListSearch,
} from "../lib/search";
import { toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity";

const tabs: {
  label: string;
  path: string;
  for?: "managers" | "pay groups" | "workers";
}[] = [
  { label: "Pay groups", path: "", for: "pay groups" },
  { label: "Supplementary cycles", path: "/supplementary-cycles" },
  { label: "Workers", path: "/workers", for: "workers" },
  { label: "Holidays", path: "/holidays" },
  { label: "Changes", path: "/changes", for: "managers" },
];

function shows(
  tab: (typeof tabs)[number],
  { by, workers, payGroupsNamed }: Shown,
) {
  if (by.manages) return true;
  if (tab.for === "managers") return false;
  if (tab.for === "workers") return workers;
  if (by.whole || by.payrollProvider) return true;
  return tab.for === "pay groups" && !payGroupsNamed;
}

interface Shown {
  by: SeenAs;
  workers: boolean;
  /** By an Employer of record's Workers tab, so they need none of their own. */
  payGroupsNamed: boolean;
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const accountId = legalEntity.belongsTo?.id ?? null;
  const view = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId,
  });
  const by = seenAs(view);
  const { payrollProvider, belongsTo, operationsTeam, ...overview } =
    legalEntity;
  if (!by.whole) {
    const [payGroups, paidWorkers] = await Promise.all([
      by.payrollProvider
        ? listPayGroupsSeenAs(entities, view, legalEntity.id)
        : [],
      paidWorkersSeen(context, view, accountId),
    ]);
    return {
      legalEntity: overview,
      parties: by.payrollProvider
        ? { belongsTo, operationsTeam, payrollProvider: undefined }
        : undefined,
      administrator: false,
      manages: false,
      by,
      workers: paidWorkers !== undefined,
      payGroupsNamed: workersNamePayGroups(view, paidWorkers),
      openPayGroups: payGroups.filter(({ archived }) => !archived).map(shown),
      drafts: { count: 0, cycles: 0, payGroups: 0 },
    };
  }
  const [payGroups, drafts, administrator, paidWorkers] = await Promise.all([
    entities.listPayGroups(params.id),
    entities.countDrafts(params.id),
    isAdministrator(context),
    paidWorkersSeen(context, view, accountId),
  ]);
  const counts = Object.values(drafts);
  return {
    legalEntity: overview,
    parties: { belongsTo, operationsTeam, payrollProvider },
    administrator,
    manages: by.manages,
    by,
    workers: paidWorkers !== undefined,
    payGroupsNamed: false,
    openPayGroups: payGroups.filter(({ archived }) => !archived).map(shown),
    drafts: {
      count: counts.reduce((sum, { drafts }) => sum + drafts, 0),
      cycles: counts.reduce((sum, { cycles }) => sum + cycles, 0),
      payGroups: counts.length,
    },
  };
}

const shown = (payGroup: PayGroup) => ({
  id: payGroup.id,
  name: payGroup.name,
  payDates: payDateStructureInWords(payGroup),
});

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireLegalEntityManager(context, params.id, { mutation: true });
  const intent = (await request.formData()).get("intent");
  const entities = context.get(entitiesDataContext);
  const written =
    intent === "archive"
      ? await entities.archiveLegalEntity(params.id)
      : intent === "restore"
        ? await entities.restoreLegalEntity(params.id)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) throw data(null, { status: 404 });
  return redirect(legalEntityPageOf(url, params.id));
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "legalName");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.legalEntity.legalName ?? "Legal Entities" }];
}

function payGroupsDetail(
  openPayGroups: readonly ReturnType<typeof shown>[],
  tab: string,
  addTo: string | undefined,
): Detail {
  const [only] = openPayGroups;
  if (openPayGroups.length <= 1) {
    return {
      label: "Pay group",
      value: only ? (
        only.payDates
      ) : addTo ? (
        <Link to={addTo} className="underline">
          None
        </Link>
      ) : (
        "None"
      ),
    };
  }
  return {
    label: "Pay groups",
    value: (
      <>
        {openPayGroups.length}:{" "}
        {openPayGroups.map((payGroup, index) => (
          <Fragment key={payGroup.id}>
            {index > 0 && ", "}
            <Link
              to={`${tab}#${payGroupAnchor(payGroup.id)}`}
              className="underline"
            >
              {payGroup.name}
            </Link>
          </Fragment>
        ))}
      </>
    ),
  };
}

function Actions({
  legalEntity,
  search,
  drafts,
}: {
  legalEntity: Pick<LegalEntityRecord, "id" | "legalName" | "archived">;
  search: string;
  drafts: { count: number; cycles: number; payGroups: number };
}) {
  if (legalEntity.archived) {
    return <RestoreForm nameField="legalName" name={legalEntity.legalName} />;
  }
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link
          to={{
            pathname: `${legalEntitiesPath}/${legalEntity.id}/edit`,
            search,
          }}
        >
          <PencilIcon aria-hidden className="size-4" />
          Edit
        </Link>
      </Button>
      <ArchiveLegalEntity legalName={legalEntity.legalName} drafts={drafts} />
    </div>
  );
}
export default function LegalEntity({ loaderData }: Route.ComponentProps) {
  const {
    legalEntity,
    parties,
    administrator,
    manages,
    by,
    openPayGroups,
    drafts,
  } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const base = `${legalEntitiesPath}/${legalEntity.id}`;
  const country: Detail = {
    label: "Country",
    value: (
      <CountryAndRegion
        country={legalEntity.country}
        region={legalEntity.region}
      />
    ),
  };
  const registrationNumber: Detail = {
    label: "Registration number",
    value: legalEntity.registrationNumber ?? "None",
  };

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        back={<BackToLegalEntities />}
        title={legalEntity.legalName}
        badges={legalEntity.archived && <ArchivedBadge />}
        actions={
          manages && (
            <Actions
              legalEntity={legalEntity}
              search={search}
              drafts={drafts}
            />
          )
        }
        details={
          !parties
            ? [country, registrationNumber]
            : [
                {
                  label: "Belongs to",
                  value: (
                    <BelongsTo
                      belongsTo={parties.belongsTo}
                      linked={by.byAccount}
                    />
                  ),
                },
                country,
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
                registrationNumber,
                payGroupsDetail(
                  openPayGroups,
                  `${base}${search}`,
                  legalEntity.archived || !manages
                    ? undefined
                    : `${base}/pay-groups/new${search}`,
                ),
              ]
        }
      />
      <TabBar
        label="Legal Entity"
        tabs={tabs
          .filter((tab) => shows(tab, loaderData))
          .map((tab) => ({
            label: tab.label,
            href: `${base}${tab.path}${search}`,
            // Holidays at another year is still the Holidays tab.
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
  return <LegalEntityNotFound error={error} />;
}
