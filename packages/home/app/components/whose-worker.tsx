import { Badge } from "@poc/ui/components/badge";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { isCountry } from "@poc/ui/lib/countries";

/** A Worker's Account, `null` when they're Unallocated, and Country, each unless its prop leaves it out. */
export function WhoseWorker({
  accountName,
  country,
}: {
  accountName?: string | null;
  country?: string | null;
}) {
  return (
    <>
      {accountName !== undefined && (
        <Badge variant={accountName === null ? "secondary" : "outline"}>
          {accountName ?? "Unallocated"}
        </Badge>
      )}
      {country && isCountry(country) && (
        <span className="text-xs text-muted-foreground">
          <CountryWithFlag country={country} />
        </span>
      )}
    </>
  );
}
