import { CountryAndRegion } from "@poc/ui/components/country-and-region";

export function WithAndWithoutARegion() {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <CountryAndRegion country="ES" region="ES-CT" />
      <CountryAndRegion country="US" region="US-CA" />
      <CountryAndRegion country="GB" region={null} />
    </div>
  );
}
