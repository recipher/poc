import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { isRouteErrorResponse, Link } from "react-router";

import { usePayrollProviderSearch } from "../lib/payroll-provider-search";

/**
 * Back to the Payroll providers list, below `md`, where the list isn't
 * beside the page.
 */
export function BackToPayrollProviders() {
  const search = usePayrollProviderSearch();
  return (
    <Link
      to={{ pathname: "/providers", search }}
      aria-label="All payroll providers"
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

/**
 * A route's error boundary for an unknown Payroll provider, a 404: not
 * found, beside the list. Anything else goes to the root's.
 */
export function PayrollProviderNotFound({ error }: { error: unknown }) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="payroll-provider-not-found"
      className="flex flex-col gap-4"
    >
      <div className="flex items-start gap-1">
        <BackToPayrollProviders />
        <h2
          id="payroll-provider-not-found"
          className="text-xl leading-9 font-semibold"
        >
          Payroll provider not found
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Pick a payroll provider from the list.
      </p>
    </section>
  );
}
