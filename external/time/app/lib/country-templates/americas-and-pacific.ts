import { argentina } from "./countries/ar.ts";
import { australia } from "./countries/au.ts";
import { bolivia } from "./countries/bo.ts";
import { brazil } from "./countries/br.ts";
import { canada } from "./countries/ca.ts";
import { chile } from "./countries/cl.ts";
import { colombia } from "./countries/co.ts";
import { dominicanRepublic } from "./countries/do.ts";
import { ecuador } from "./countries/ec.ts";
import { guyana } from "./countries/gy.ts";
import { newZealand } from "./countries/nz.ts";
import { peru } from "./countries/pe.ts";
import { paraguay } from "./countries/py.ts";
import { suriname } from "./countries/sr.ts";
import { unitedStates } from "./countries/us.ts";
import { uruguay } from "./countries/uy.ts";
import { venezuela } from "./countries/ve.ts";
import { southAfrica } from "./countries/za.ts";
import type { CountryTemplate } from "./template.ts";

/** The templates of the Americas, Australia, New Zealand and South Africa. */
export const americasAndPacific: readonly CountryTemplate[] = [
  argentina,
  australia,
  bolivia,
  brazil,
  canada,
  chile,
  colombia,
  dominicanRepublic,
  ecuador,
  guyana,
  newZealand,
  paraguay,
  peru,
  southAfrica,
  suriname,
  unitedStates,
  uruguay,
  venezuela,
];
