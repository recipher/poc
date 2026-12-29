import { type Country, countryName } from "@poc/ui/lib/countries";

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
