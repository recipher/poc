// A Payroll provider's Overseas basis (ADR 0118), as far as Files knows it:
// the Country it was judged for and its review date.
import { ukDateOf } from "./file-kinds.ts";

/** What Files' Copy of a Payroll provider says of it: `null`s for no Copy. */
export interface ProviderBasis {
  /** The provider's own Country now. */
  providerCountry: string | null;
  overseasBasisCountry: string | null;
  overseasBasisReviewDate: string | null;
}

/**
 * Whether a Payroll provider needs an Overseas basis, as any outside the UK
 * does, and has none in force: it has one to the end of its review date in
 * UK time, and only for the Country it was judged for.
 */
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

/** Where an Administrator records one, in Entities, as a `ShellLink` takes it. */
export const overseasBasisPage = (payrollProviderId: string) => ({
  app: "entities",
  to: `/providers/${payrollProviderId}/overseas-basis`,
});
