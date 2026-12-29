import { alberta } from "./regions/ca-ab.ts";
import { britishColumbia } from "./regions/ca-bc.ts";
import { manitoba } from "./regions/ca-mb.ts";
import { newBrunswick } from "./regions/ca-nb.ts";
import { newfoundlandAndLabrador } from "./regions/ca-nl.ts";
import { novaScotia } from "./regions/ca-ns.ts";
import { northwestTerritories } from "./regions/ca-nt.ts";
import { nunavut } from "./regions/ca-nu.ts";
import { ontario } from "./regions/ca-on.ts";
import { princeEdwardIsland } from "./regions/ca-pe.ts";
import { quebec } from "./regions/ca-qc.ts";
import { saskatchewan } from "./regions/ca-sk.ts";
import { yukon } from "./regions/ca-yt.ts";
import type { CountryTemplate } from "./template.ts";

/** The templates of Canada's provinces and territories. */
export const canadianProvinces: readonly CountryTemplate[] = [
  alberta,
  britishColumbia,
  manitoba,
  newBrunswick,
  newfoundlandAndLabrador,
  novaScotia,
  northwestTerritories,
  nunavut,
  ontario,
  princeEdwardIsland,
  quebec,
  saskatchewan,
  yukon,
];
