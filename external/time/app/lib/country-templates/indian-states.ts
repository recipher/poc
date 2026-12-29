import { andamanAndNicobarIslands } from "./regions/in-an.ts";
import { andhraPradesh } from "./regions/in-ap.ts";
import { assam } from "./regions/in-as.ts";
import { chhattisgarh } from "./regions/in-cg.ts";
import { chandigarh } from "./regions/in-ch.ts";
import { dadraAndNagarHaveliAndDamanAndDiu } from "./regions/in-dh.ts";
import { delhi } from "./regions/in-dl.ts";
import { goa } from "./regions/in-ga.ts";
import { gujarat } from "./regions/in-gj.ts";
import { himachalPradesh } from "./regions/in-hp.ts";
import { haryana } from "./regions/in-hr.ts";
import { jharkhand } from "./regions/in-jh.ts";
import { karnataka } from "./regions/in-ka.ts";
import { kerala } from "./regions/in-kl.ts";
import { maharashtra } from "./regions/in-mh.ts";
import { meghalaya } from "./regions/in-ml.ts";
import { manipur } from "./regions/in-mn.ts";
import { madhyaPradesh } from "./regions/in-mp.ts";
import { mizoram } from "./regions/in-mz.ts";
import { nagaland } from "./regions/in-nl.ts";
import { odisha } from "./regions/in-od.ts";
import { punjab } from "./regions/in-pb.ts";
import { puducherry } from "./regions/in-py.ts";
import { rajasthan } from "./regions/in-rj.ts";
import { sikkim } from "./regions/in-sk.ts";
import { tamilNadu } from "./regions/in-tn.ts";
import { tripura } from "./regions/in-tr.ts";
import { telangana } from "./regions/in-ts.ts";
import { uttarakhand } from "./regions/in-uk.ts";
import { uttarPradesh } from "./regions/in-up.ts";
import { westBengal } from "./regions/in-wb.ts";
import type { RegionTemplate } from "./template.ts";

/**
 * The templates of India's states and union territories. One without is in
 * `without/in.ts`, with why.
 */
export const indianStates: readonly RegionTemplate[] = [
  andamanAndNicobarIslands,
  andhraPradesh,
  assam,
  chandigarh,
  chhattisgarh,
  dadraAndNagarHaveliAndDamanAndDiu,
  delhi,
  goa,
  gujarat,
  haryana,
  himachalPradesh,
  jharkhand,
  karnataka,
  kerala,
  madhyaPradesh,
  maharashtra,
  manipur,
  meghalaya,
  mizoram,
  nagaland,
  odisha,
  puducherry,
  punjab,
  rajasthan,
  sikkim,
  tamilNadu,
  telangana,
  tripura,
  uttarPradesh,
  uttarakhand,
  westBengal,
];
