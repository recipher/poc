import { type Country, countryName } from "@poc/ui/lib/countries";

/**
 * Under a Worker's name in a table: their Account ("Unallocated" without
 * one, "Unknown account" for one the Copy doesn't hold) and their Country.
 */
export function WorkerPlace({
  accountId,
  accountName,
  country,
}: {
  accountId: string | null;
  accountName: string | null;
  country: Country;
}) {
  return (
    <span className="block text-xs font-normal whitespace-nowrap text-muted-foreground">
      {accountId ? (accountName ?? "Unknown account") : "Unallocated"} ·{" "}
      {countryName(country)}
    </span>
  );
}
