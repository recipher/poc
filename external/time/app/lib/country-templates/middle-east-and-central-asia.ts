import { unitedArabEmirates } from "./countries/ae.ts";
import { afghanistan } from "./countries/af.ts";
import { armenia } from "./countries/am.ts";
import { azerbaijan } from "./countries/az.ts";
import { bahrain } from "./countries/bh.ts";
import { georgia } from "./countries/ge.ts";
import { israel } from "./countries/il.ts";
import { iraq } from "./countries/iq.ts";
import { iran } from "./countries/ir.ts";
import { jordan } from "./countries/jo.ts";
import { kyrgyzstan } from "./countries/kg.ts";
import { kuwait } from "./countries/kw.ts";
import { kazakhstan } from "./countries/kz.ts";
import { lebanon } from "./countries/lb.ts";
import { oman } from "./countries/om.ts";
import { palestine } from "./countries/ps.ts";
import { qatar } from "./countries/qa.ts";
import { saudiArabia } from "./countries/sa.ts";
import { syria } from "./countries/sy.ts";
import { tajikistan } from "./countries/tj.ts";
import { turkmenistan } from "./countries/tm.ts";
import { uzbekistan } from "./countries/uz.ts";
import { yemen } from "./countries/ye.ts";
import type { CountryTemplate } from "./template.ts";

/** The templates of the Middle East, the Caucasus and Central Asia. */
export const middleEastAndCentralAsia: readonly CountryTemplate[] = [
  afghanistan,
  armenia,
  azerbaijan,
  bahrain,
  georgia,
  iran,
  iraq,
  israel,
  jordan,
  kazakhstan,
  kuwait,
  kyrgyzstan,
  lebanon,
  oman,
  palestine,
  qatar,
  saudiArabia,
  syria,
  tajikistan,
  turkmenistan,
  unitedArabEmirates,
  uzbekistan,
  yemen,
];
