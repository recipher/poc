import { CountrySelect } from "@poc/ui/components/country-select";
import { Opened } from "../src/opened.tsx";

export function Closed() {
  return (
    <div className="flex flex-col items-start gap-3">
      <CountrySelect name="none" aria-label="Nothing chosen" className="w-64" />
      <CountrySelect
        name="chosen"
        aria-label="Chosen"
        defaultValue="JP"
        className="w-64"
      />
      <CountrySelect
        name="invalid"
        aria-label="Invalid"
        aria-invalid
        className="w-64"
      />
    </div>
  );
}

export function Open() {
  return (
    <Opened>
      <CountrySelect
        name="country"
        aria-label="Country"
        defaultValue="AL"
        className="w-64"
      />
    </Opened>
  );
}
