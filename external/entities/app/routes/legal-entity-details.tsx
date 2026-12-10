import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { useOutletContext } from "react-router";

import type { LegalEntityOutletContext } from "./legal-entity";

/**
 * The Legal Entity's Details tab, at its own address: whom it belongs to,
 * its Country and its registration number, or None.
 */
export default function LegalEntityDetails() {
  const { legalEntity } = useOutletContext<LegalEntityOutletContext>();
  const details = [
    {
      label: "Belongs to",
      value: legalEntity.belongsTo?.name ?? "Internal",
    },
    {
      label: "Country",
      value: <CountryWithFlag country={legalEntity.country} />,
    },
    {
      label: "Registration number",
      value: legalEntity.registrationNumber ?? "None",
    },
  ];
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
      {details.map(({ label, value }) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
