import { payrollProviderOverseasBasisPage } from "@poc/chrome/record-pages";
import { ShellLink } from "@poc/frame/react-router";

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
      Record an Overseas basis
    </ShellLink>
  );
}
