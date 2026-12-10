import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Link, Outlet, useLocation } from "react-router";

import {
  BackToPayrollProviders,
  PayrollProviderNotFound,
} from "../components/payroll-provider-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import { usePayrollProviderSearch } from "../lib/payroll-provider-search";
import { payrollProviderKindNames } from "../lib/payroll-providers";

import type { Route } from "./+types/payroll-provider";

/**
 * The Payroll provider's tabs, each a child route at its address plus
 * `path`: Used by, the index, at the page's own address, then Changes.
 */
const tabs = [
  { label: "Used by", path: "" },
  { label: "Changes", path: "/changes" },
];

/**
 * The Payroll provider, Archived or not, whatever the list shows: Not found
 * for an unknown or malformed id.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const payrollProvider = await context
    .get(entitiesDataContext)
    .findPayrollProvider(params.id);
  if (!payrollProvider) throw data(null, { status: 404 });
  return { payrollProvider };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.payrollProvider.name ?? "Payroll Providers" }];
}

/**
 * A Payroll provider's page, beside the list: its header, with its name,
 * whether it's Archived, and its details, its kind and its Country, above
 * its tabs, Used by and Changes, and the tab below them.
 */
export default function PayrollProvider({ loaderData }: Route.ComponentProps) {
  const { payrollProvider } = loaderData;
  // A trailing slash reaches the same tab, so it's the same page.
  const path = useLocation().pathname.replace(/\/+$/, "");
  const search = usePayrollProviderSearch();
  const base = `/providers/${payrollProvider.id}`;

  return (
    <article className="flex flex-col gap-4">
      <BackToPayrollProviders />
      <RecordHeader
        title={payrollProvider.name}
        badges={payrollProvider.archived && <ArchivedBadge />}
        details={[
          {
            label: "Kind",
            value: payrollProviderKindNames[payrollProvider.kind],
          },
          {
            label: "Country",
            value: <CountryWithFlag country={payrollProvider.country} />,
          },
        ]}
      />
      <TabBar
        label="Payroll provider"
        tabs={tabs.map((tab) => ({
          label: tab.label,
          href: `${base}${tab.path}${search}`,
          current: path === `${base}${tab.path}`,
        }))}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </article>
  );
}

/**
 * An unknown Payroll provider: not found, beside the list. Anything else
 * goes to the root's.
 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PayrollProviderNotFound error={error} />;
}
