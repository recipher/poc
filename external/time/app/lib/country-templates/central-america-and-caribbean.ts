import { barbados } from "./countries/bb.ts";
import { bahamas } from "./countries/bs.ts";
import { costaRica } from "./countries/cr.ts";
import { dominicanRepublic } from "./countries/do.ts";
import { guatemala } from "./countries/gt.ts";
import { honduras } from "./countries/hn.ts";
import { haiti } from "./countries/ht.ts";
import { jamaica } from "./countries/jm.ts";
import { nicaragua } from "./countries/ni.ts";
import { panama } from "./countries/pa.ts";
import { puertoRico } from "./countries/pr.ts";
import { elSalvador } from "./countries/sv.ts";
import { trinidadAndTobago } from "./countries/tt.ts";
import type { CountryTemplate } from "./template.ts";

export const centralAmericaAndCaribbean: readonly CountryTemplate[] = [
  bahamas,
  barbados,
  costaRica,
  dominicanRepublic,
  elSalvador,
  guatemala,
  haiti,
  honduras,
  jamaica,
  nicaragua,
  panama,
  puertoRico,
  trinidadAndTobago,
];
