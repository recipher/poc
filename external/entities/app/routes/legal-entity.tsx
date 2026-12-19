import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Button } from "@poc/ui/components/button";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import {
  RecordHeader,
  type RecordDetail,
} from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { Fragment } from "react";
import { data, Form, Link, Outlet, redirect, useLocation } from "react-router";

import {
  isAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { requireLegalEntityView } from "../lib/legal-entity-access.server";
import { accountLegalEntitiesPage } from "../lib/pages";
import { ArchiveLegalEntity } from "../components/archive-legal-entity";
import { OptionalLink } from "../components/optional-link";
import {
  BackToList,
  LegalEntityNotFound,
} from "../components/legal-entity-not-found";
import {
  entitiesDataContext,
  type LegalEntity as LegalEntityRecord,
} from "../data/legal-entities.server";
import {
  payGroupAnchor,
  payDateStructureInWords,
  type PayGroup,
} from "../lib/pay-groups";
import { legalEntityPageOf, useListSearch } from "../lib/search";
import { toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity";

/**
 * The Legal Entity's tabs, each a child route at its address plus `path`:
 * Pay groups, the index, at the page's own address, then Supplementary
 * cycles, Workers, Holidays and Changes. Another tab is another child route and another entry here.
 */
const tabs: {
  label: string;
  path: string;
  /**
   * Who sees it: anyone who may view the Legal Entity, unless it says, an
   * Administrator alone, or its Employer of record's viewer too.
   */
  for?: "administrator" | "employer of record too";
}[] = [
  { label: "Pay groups", path: "" },
  // Its Pay groups' Supplementary cycles, which whoever sees them sees.
  { label: "Supplementary cycles", path: "/supplementary-cycles" },
  // Who it pays, from Entities' Copy of Workers (ADR 0064), which whoever
  // may view it sees, as its Employer of record too.
  { label: "Workers", path: "/workers", for: "employer of record too" },
  // Its Holidays and Closures, which whoever may view it sees.
  { label: "Holidays", path: "/holidays" },
  // Its History, which only an Administrator sees.
  { label: "Changes", path: "/changes", for: "administrator" },
];

/**
 * Whether a tab shows to a User: an Administrator sees every one, someone
 * seeing the Legal Entity as their Employer of record only those for
 * them too, and anyone else all but an Administrator's.
 */
function shows(
  tab: (typeof tabs)[number],
  { administrator, employerOfRecord }: Viewer,
) {
  if (administrator) return true;
  if (employerOfRecord) return tab.for === "employer of record too";
  return tab.for !== "administrator";
}

/** Who's looking at the Legal Entity, for what they're shown of it. */
interface Viewer {
  administrator: boolean;
  /** Seeing it as their Employer of record, its overview and Workers alone. */
  employerOfRecord: boolean;
}

/**
 * The Legal Entity, Archived or not, whatever the list shows, its open
 * Pay groups, for its header, and its Pay groups' Drafts, which Archiving
 * it would discard: Not found for an unknown or malformed id, and Not
 * permitted for one the User may not view (ADR 0062).
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const legalEntity = await entities.findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  const { employerOfRecord } = await requireLegalEntityView(context, {
    id: legalEntity.id,
    accountId: legalEntity.belongsTo?.id ?? null,
  });
  // Its Employer of record's Accounts see its overview alone, so it reads
  // none of its Pay groups for them.
  if (employerOfRecord) {
    return {
      legalEntity,
      administrator: false,
      employerOfRecord,
      openPayGroups: [],
      drafts: { count: 0, cycles: 0, payGroups: 0 },
    };
  }
  const [payGroups, drafts, administrator] = await Promise.all([
    entities.listPayGroups(params.id),
    entities.countDrafts(params.id),
    isAdministrator(context),
  ]);
  const counts = Object.values(drafts);
  return {
    legalEntity,
    administrator,
    employerOfRecord,
    openPayGroups: payGroups.filter((payGroup) => !payGroup.archived),
    drafts: {
      count: counts.reduce((sum, { drafts }) => sum + drafts, 0),
      cycles: counts.reduce((sum, { cycles }) => sum + cycles, 0),
      payGroups: counts.length,
    },
  };
}

/**
 * Archives or restores the Legal Entity, as the form's `intent` says, then
 * shows its page, keeping only the list's search: a page of its Changes
 * stays behind. Allowed whether or not the Account it belongs to is Archived.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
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

/**
 * Says it Archived or restored the Legal Entity once it's done, or keeps
 * the page as it was, with an error toast, if it fails. Each form submits
 * the Legal Entity's `legalName` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "legalName");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.legalEntity.legalName ?? "Legal Entities" }];
}

/**
 * Whom a Legal Entity belongs to: Internal, or the Account by name, linked
 * to its Legal Entities tab in the Account App through the Shell.
 */
function BelongsTo({ legalEntity }: { legalEntity: LegalEntityRecord }) {
  if (!legalEntity.belongsTo) return "Internal";
  return (
    <ShellLink
      {...accountLegalEntitiesPage(legalEntity.belongsTo.id)}
      className="underline"
    >
      {legalEntity.belongsTo.name}
    </ShellLink>
  );
}

/**
 * The Payroll provider that runs a Legal Entity, by name, "(archived)" when
 * it's Archived, linked, for an Administrator, to its page in the Payroll
 * Providers section, which keeps none of this section's search.
 */
function PayrollProvider({
  legalEntity,
  linked,
}: {
  legalEntity: LegalEntityRecord;
  linked: boolean;
}) {
  const payrollProvider = legalEntity.payrollProvider;
  const name = payrollProvider.archived
    ? `${payrollProvider.name} (archived)`
    : payrollProvider.name;
  return (
    <OptionalLink to={`/providers/${payrollProvider.id}`} linked={linked}>
      {name}
    </OptionalLink>
  );
}

/**
 * The Operations team that operates a Legal Entity, by name, linked, for
 * an Administrator, to its page in Settings, or None for one from before
 * Operations teams.
 */
function OperationsTeam({
  legalEntity,
  linked,
}: {
  legalEntity: LegalEntityRecord;
  linked: boolean;
}) {
  const operationsTeam = legalEntity.operationsTeam;
  if (!operationsTeam) return "None";
  return (
    <OptionalLink
      to={`/settings/operations-teams/${operationsTeam.id}`}
      linked={linked}
    >
      {operationsTeam.name}
    </OptionalLink>
  );
}

/**
 * The header's Pay groups detail, of the Legal Entity's open Pay groups:
 * the one's rule in words, labelled Pay group; the count and names of
 * several, each linking to its row on the Pay groups tab, labelled Pay
 * groups; or None, linking to Add pay group, `addTo`, if given.
 */
function payGroupsDetail(
  openPayGroups: readonly PayGroup[],
  tab: string,
  addTo: string | undefined,
): RecordDetail {
  const [only] = openPayGroups;
  if (openPayGroups.length <= 1) {
    return {
      label: "Pay group",
      value: only ? (
        payDateStructureInWords(only)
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

/**
 * What an Administrator may do with the Legal Entity: Edit and Archive, or
 * Restore once it's Archived.
 */
function Actions({
  legalEntity,
  search,
  drafts,
}: {
  legalEntity: LegalEntityRecord;
  search: string;
  drafts: { count: number; cycles: number; payGroups: number };
}) {
  if (legalEntity.archived) {
    // Restoring is quick to undo, so it doesn't ask.
    return (
      <Form method="post">
        <input type="hidden" name="legalName" value={legalEntity.legalName} />
        <Button
          type="submit"
          name="intent"
          value="restore"
          variant="outline"
          size="sm"
        >
          <ArrowUturnLeftIcon aria-hidden className="size-4" />
          Restore
        </Button>
      </Form>
    );
  }
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" asChild>
        <Link to={{ pathname: `/entities/${legalEntity.id}/edit`, search }}>
          <PencilIcon aria-hidden className="size-4" />
          Edit
        </Link>
      </Button>
      <ArchiveLegalEntity legalName={legalEntity.legalName} drafts={drafts} />
    </div>
  );
}
/**
 * A Legal Entity's page, beside the list: its header, with whether it's
 * Archived, its actions (Edit and Archive, or Restore) and its details,
 * whom it belongs to, its Country, its Payroll provider, its Operations
 * team, its registration
 * number and its open Pay groups, above its tabs, Pay groups,
 * Supplementary cycles, Workers,
 * Holidays and Changes, and the tab below them. Its Employer of record's
 * Accounts see only its legal name, Country and registration number, above
 * its Workers tab (ADR 0064).
 */
export default function LegalEntity({ loaderData }: Route.ComponentProps) {
  const {
    legalEntity,
    administrator,
    employerOfRecord,
    openPayGroups,
    drafts,
  } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = useListSearch();
  const base = `/entities/${legalEntity.id}`;
  const country: RecordDetail = {
    label: "Country",
    value: (
      <CountryAndRegion
        country={legalEntity.country}
        region={legalEntity.region}
      />
    ),
  };
  const registrationNumber: RecordDetail = {
    label: "Registration number",
    value: legalEntity.registrationNumber ?? "None",
  };

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        back={<BackToList />}
        title={legalEntity.legalName}
        badges={legalEntity.archived && <ArchivedBadge />}
        actions={
          administrator && (
            <Actions
              legalEntity={legalEntity}
              search={search}
              drafts={drafts}
            />
          )
        }
        details={
          employerOfRecord
            ? [country, registrationNumber]
            : [
                {
                  label: "Belongs to",
                  value: <BelongsTo legalEntity={legalEntity} />,
                },
                country,
                {
                  label: "Payroll provider",
                  value: (
                    <PayrollProvider
                      legalEntity={legalEntity}
                      linked={administrator}
                    />
                  ),
                },
                {
                  label: "Operations team",
                  value: (
                    <OperationsTeam
                      legalEntity={legalEntity}
                      linked={administrator}
                    />
                  ),
                },
                registrationNumber,
                payGroupsDetail(
                  openPayGroups,
                  `${base}${search}`,
                  // An Archived Legal Entity is read-only, as it is to anyone but
                  // an Administrator.
                  legalEntity.archived || !administrator
                    ? undefined
                    : `${base}/pay-groups/new${search}`,
                ),
              ]
        }
      />
      <TabBar
        label="Legal entity"
        tabs={tabs
          .filter((tab) => shows(tab, { administrator, employerOfRecord }))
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

/**
 * An unknown Legal Entity: not found, beside the list. Anything else goes to
 * the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
