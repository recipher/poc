// A Payroll provider's Overseas basis (ADR 0118), as far as Files knows it:
// the Country it was judged for and its review date.
import { ukDateOf } from "./file-kinds.ts";

/** What Files' Copy of a Payroll provider says of it: `null`s for no Copy. */
export interface ProviderBasis {
  providerCountry: string | null;
  overseasBasisCountry: string | null;
  overseasBasisReviewDate: string | null;
}

export const lacksOverseasBasis = (
  {
    providerCountry,
    overseasBasisCountry,
    overseasBasisReviewDate,
  }: ProviderBasis,
  now = new Date(),
): boolean =>
  providerCountry !== "GB" &&
  (overseasBasisCountry !== providerCountry ||
    overseasBasisReviewDate === null ||
    overseasBasisReviewDate < ukDateOf(now));
