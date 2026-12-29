import { alaska } from "./regions/us-ak.ts";
import { arizona } from "./regions/us-az.ts";
import { california } from "./regions/us-ca.ts";
import { colorado } from "./regions/us-co.ts";
import { connecticut } from "./regions/us-ct.ts";
import { districtOfColumbia } from "./regions/us-dc.ts";
import { delaware } from "./regions/us-de.ts";
import { hawaii } from "./regions/us-hi.ts";
import { illinois } from "./regions/us-il.ts";
import { kansas } from "./regions/us-ks.ts";
import { louisiana } from "./regions/us-la.ts";
import { massachusetts } from "./regions/us-ma.ts";
import { maryland } from "./regions/us-md.ts";
import { maine } from "./regions/us-me.ts";
import { michigan } from "./regions/us-mi.ts";
import { minnesota } from "./regions/us-mn.ts";
import { montana } from "./regions/us-mt.ts";
import { nebraska } from "./regions/us-ne.ts";
import { newHampshire } from "./regions/us-nh.ts";
import { newJersey } from "./regions/us-nj.ts";
import { newMexico } from "./regions/us-nm.ts";
import { nevada } from "./regions/us-nv.ts";
import { newYork } from "./regions/us-ny.ts";
import { ohio } from "./regions/us-oh.ts";
import { oregon } from "./regions/us-or.ts";
import type { CountryTemplate } from "./template.ts";

/**
 * The templates of the US states, and the District of Columbia. A state
 * without one is in `states-without-a-template.ts`, with why.
 */
export const usStates: readonly CountryTemplate[] = [
  alaska,
  arizona,
  california,
  colorado,
  connecticut,
  delaware,
  districtOfColumbia,
  hawaii,
  illinois,
  kansas,
  louisiana,
  maine,
  maryland,
  massachusetts,
  michigan,
  minnesota,
  montana,
  nebraska,
  nevada,
  newHampshire,
  newJersey,
  newMexico,
  newYork,
  ohio,
  oregon,
];
