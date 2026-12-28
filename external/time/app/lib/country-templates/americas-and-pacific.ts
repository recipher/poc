import { chile } from "./countries/cl.ts";
import { newZealand } from "./countries/nz.ts";
import type { CountryTemplate } from "./template.ts";

/** The templates of the Americas, Australia, New Zealand and South Africa. */
export const americasAndPacific: readonly CountryTemplate[] = [
  chile,
  newZealand,
];
