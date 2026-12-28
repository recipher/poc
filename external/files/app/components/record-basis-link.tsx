import { ShellLink } from "@poc/frame/react-router";

import { payrollProviderOverseasBasisPage } from "@poc/chrome/record-pages";

/** Takes an Administrator to record a Payroll provider's Overseas basis. */
export function RecordBasisLink({
  payrollProviderId,
}: {
  payrollProviderId: string;
}) {
  return (
    <ShellLink
      {...payrollProviderOverseasBasisPage(payrollProviderId)}
      className="w-fit underline underline-offset-4"
    >
      Record an overseas basis
    </ShellLink>
  );
}
