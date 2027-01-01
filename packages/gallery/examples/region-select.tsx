import { RegionSelect } from "@poc/ui/components/region-select";
import { Opened } from "../src/opened.tsx";

const shared = { name: "region", className: "w-64" };

export function Closed() {
  return (
    <div className="flex flex-col items-start gap-3">
      <RegionSelect {...shared} aria-label="No Country" country={undefined} />
      <RegionSelect {...shared} aria-label="None chosen" country="US" />
      <RegionSelect
        {...shared}
        aria-label="Chosen"
        country="ES"
        defaultValue="ES-CT"
      />
      <RegionSelect
        {...shared}
        aria-label="Invalid"
        aria-invalid
        country="ES"
      />
    </div>
  );
}

export function Open() {
  return (
    <Opened>
      <RegionSelect
        {...shared}
        aria-label="Region"
        country="ES"
        defaultValue="ES-AN"
      />
    </Opened>
  );
}
