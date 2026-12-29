/**
 * The batches Country templates are written in, each with its own index: the
 * one list of them. A list rather than `import.meta.glob`, as the seed reads
 * it under `tsx`; a test fails for a file in `countries/` that no batch lists.
 */
import { americasAndPacific } from "./americas-and-pacific.ts";
import { easternEurope } from "./eastern-europe.ts";
import { middleEastAndCentralAsia } from "./middle-east-and-central-asia.ts";
import { southAndEastAsia } from "./south-and-east-asia.ts";
import type { CountryTemplate } from "./template.ts";
import { westernEurope } from "./western-europe.ts";

export interface TemplateBatch {
  heading: string;
  templates: readonly CountryTemplate[];
}

export const templateBatches: readonly TemplateBatch[] = [
  {
    heading: "The Americas, Oceania and South Africa",
    templates: americasAndPacific,
  },
  { heading: "Western Europe", templates: westernEurope },
  { heading: "Central and Eastern Europe", templates: easternEurope },
  {
    heading: "The Middle East, the Caucasus and Central Asia",
    templates: middleEastAndCentralAsia,
  },
  {
    heading: "South, East and Southeast Asia",
    templates: southAndEastAsia,
  },
];
