import { lazy, Suspense, type ComponentType, type SVGProps } from "react";

import {
  countries,
  countryName,
  flagViewBox,
  type Country,
} from "../lib/countries";

type FlagComponent = ComponentType<SVGProps<SVGSVGElement>>;

/**
 * Every flag's module, by path, each its own chunk. A glob, not a template
 * literal import: Vite expands a glob wherever this file is, including an
 * External App's `node_modules`, where it leaves a template literal import
 * as it is, which then can't load.
 */
const flagModules = import.meta.glob<{ default: FlagComponent }>(
  "../flags/*.tsx",
);

/**
 * Each country's flag, loaded the first time it renders: one chunk per
 * country, cached once loaded.
 */
const flags = {} as Record<Country, FlagComponent>;
for (const country of countries) {
  const load = flagModules[`../flags/${country.toLowerCase()}.tsx`];
  if (load) flags[country] = lazy(load);
}

type FlagProps = {
  country: Country;
  /** Hides the flag from assistive technology, e.g. beside the country's name. */
  decorative?: boolean;
  className?: string;
};

/**
 * A country's flag, labelled with the country's name unless `decorative`.
 * Loads the flag on demand, holding its 36:26 box until it arrives; server
 * rendering waits for it.
 */
export function Flag({ country, decorative = false, className }: FlagProps) {
  const CountryFlag = flags[country];
  const accessibility = decorative
    ? { "aria-hidden": true }
    : { role: "img", "aria-label": countryName(country) };

  return (
    <Suspense
      fallback={
        <svg
          viewBox={flagViewBox}
          aria-hidden
          data-slot="flag-placeholder"
          className={className}
        />
      }
    >
      <CountryFlag data-slot="flag" className={className} {...accessibility} />
    </Suspense>
  );
}
