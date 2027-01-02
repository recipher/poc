import { CurrencyDollarIcon } from "@heroicons/react/20/solid";
import { AppHeader } from "@poc/chrome/components/app-header";
import { EmptyState } from "@poc/ui/patterns/empty-state";

import { oldPayrollUrl } from "../lib/old-payroll.server";

import type { Route } from "./+types/home";

export function loader() {
  return { oldPayroll: oldPayrollUrl() };
}

export function meta() {
  return [{ title: "Payroll" }];
}

/**
 * Payroll's one page, until it has something to show: the way to the
 * application it replaces (ADR 0041), which leaves the Shell.
 */
export default function Home({ loaderData }: Route.ComponentProps) {
  const { oldPayroll } = loaderData;
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader label="Payroll" />
      <main className="flex flex-1 flex-col p-6">
        <EmptyState icon={CurrencyDollarIcon}>
          Payroll is still being built here.
          {oldPayroll && (
            <>
              {" "}
              Until it’s ready, use{" "}
              <a href={oldPayroll} target="_top" className="underline">
                the current Payroll
              </a>
              .
            </>
          )}
        </EmptyState>
      </main>
    </div>
  );
}
