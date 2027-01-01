import { CountryWithFlag } from "@poc/ui/components/country-with-flag";

export function Countries() {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <CountryWithFlag country="GB" />
      <CountryWithFlag country="JP" />
      <CountryWithFlag country="BA" />
    </div>
  );
}
