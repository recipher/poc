import { ArrowUturnLeftIcon, PencilIcon } from "@heroicons/react/16/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { formatDate } from "@poc/ui/lib/date";
import { data, Form, Link, Outlet, redirect, useLocation } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { ArchivePayrollProvider } from "../components/archive-payroll-provider";
import {
  BackToPayrollProviders,
  PayrollProviderNotFound,
} from "../components/payroll-provider-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  payrollProviderPageOf,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";
import { isInForce, needsOverseasBasis } from "../lib/overseas-basis";
import {
  payrollProviderKindNames,
  type PayrollProvider as PayrollProviderRecord,
} from "../lib/payroll-providers";
import { toastSubmission } from "../lib/submission-toast";
import { todayInUk } from "../lib/uk-days";

import type { Route } from "./+types/payroll-provider";

/**
 * The Payroll provider's tabs, each a child route at its address plus
 * `path`: Used by, the index, at the page's own address, then Members,
 * Overseas basis, for one outside the UK, Holidays, the current one at any
 * year, and Changes.
 */
const tabs: { label: string; path: string; abroad?: true }[] = [
  { label: "Used by", path: "" },
  { label: "Members", path: "/members" },
  { label: "Overseas basis", path: "/overseas-basis", abroad: true },
  { label: "Holidays", path: "/holidays" },
  { label: "Changes", path: "/changes" },
];

/**
 * The Payroll provider, Archived or not, whatever the list shows: Not found
 * for an unknown or malformed id. With how many members it has, and open
 * Legal Entities use it, for its Archive dialog, and until when its
 * Overseas basis lasts, if it has one, and whether that's over.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [payrollProvider, { members }, { legalEntities }, overseasBasis] =
    await Promise.all([
      entities.findPayrollProvider(params.id),
      entities.findPayrollProviderMembership(params.id),
      entities.listPayrollProviderUsedBy(params.id),
      entities.findOverseasBasis(params.id),
    ]);
  if (!payrollProvider) throw data(null, { status: 404 });
  return {
    payrollProvider,
    members: members.length,
    legalEntities: legalEntities.length,
    overseasBasis: overseasBasis && {
      reviewDate: overseasBasis.reviewDate,
      inForce: isInForce(overseasBasis, todayInUk()),
    },
  };
}

/**
 * Archives or restores the Payroll provider, as the form's `intent` says,
 * then shows its page, keeping only the list's search: a page of its
 * Changes stays behind. Allowed whether or not anything uses it.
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
      ? await entities.archivePayrollProvider(params.id)
      : intent === "restore"
        ? await entities.restorePayrollProvider(params.id)
        : undefined;
  if (!written) throw data(null, { status: 400 });
  if (!written.ok) throw data(null, { status: 404 });
  return redirect(payrollProviderPageOf(url, params.id));
}

/**
 * Says it Archived or restored the Payroll provider once it's done, or
 * keeps the page as it was, with an error toast, if it fails. Each form
 * submits the Payroll provider's `payrollProviderName` for the toast.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "payrollProviderName");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.payrollProvider.name ?? "Payroll Providers" }];
}

/**
 * A Payroll provider's page, beside the list: its header, with its name,
 * its kind and whether it's Archived as badges, its actions (Edit and
 * Archive, or Restore) and its details, its Country and, outside the UK,
 * its Overseas basis, above its tabs, and the tab below them.
 */
export default function PayrollProvider({ loaderData }: Route.ComponentProps) {
  const { payrollProvider, members, legalEntities, overseasBasis } = loaderData;
  const abroad = needsOverseasBasis(payrollProvider.country);
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = usePayrollProviderSearch();
  const base = `/providers/${payrollProvider.id}`;

  return (
    <article className="flex flex-col gap-4">
      <RecordHeader
        back={<BackToPayrollProviders />}
        title={payrollProvider.name}
        badges={
          <>
            <Badge variant="secondary">
              {payrollProviderKindNames[payrollProvider.kind]}
            </Badge>
            {payrollProvider.archived && <ArchivedBadge />}
          </>
        }
        actions={
          <Actions
            payrollProvider={payrollProvider}
            members={members}
            legalEntities={legalEntities}
            search={search}
          />
        }
        details={[
          {
            label: "Country",
            value: (
              <CountryAndRegion
                country={payrollProvider.country}
                region={payrollProvider.region}
              />
            ),
          },
          ...(abroad
            ? [
                {
                  label: "Overseas basis",
                  value: !overseasBasis
                    ? "None"
                    : `${overseasBasis.inForce ? "Until" : "Ended"} ${formatDate(overseasBasis.reviewDate)}`,
                },
              ]
            : []),
        ]}
      />
      <TabBar
        label="Payroll provider"
        tabs={tabs
          .filter((tab) => abroad || !tab.abroad)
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
 * What an Administrator may do with the Payroll provider: Edit and Archive,
 * or Restore once it's Archived.
 */
function Actions({
  payrollProvider,
  members,
  legalEntities,
  search,
}: {
  payrollProvider: PayrollProviderRecord;
  members: number;
  legalEntities: number;
  search: string;
}) {
  if (payrollProvider.archived) {
    // Restoring is quick to undo, and never clashes on name, so it doesn't
    // ask.
    return (
      <Form method="post">
        <input
          type="hidden"
          name="payrollProviderName"
          value={payrollProvider.name}
        />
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
        <Link
          to={{ pathname: `/providers/${payrollProvider.id}/edit`, search }}
        >
          <PencilIcon aria-hidden className="size-4" />
          Edit
        </Link>
      </Button>
      <ArchivePayrollProvider
        name={payrollProvider.name}
        members={members}
        legalEntities={legalEntities}
      />
    </div>
  );
}

/**
 * An unknown Payroll provider: not found, beside the list. Anything else
 * goes to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PayrollProviderNotFound error={error} />;
}
