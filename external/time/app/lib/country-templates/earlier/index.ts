/**
 * Every earlier version of a template, each a copy of its file as it was,
 * named by its code and version: `dk-1.ts`. A Policy adopted from one is
 * told what changed since (ADR 0120), so none is ever removed, nor what one
 * says changed: only how it's written, where a setting they share moves.
 */
import type { CountryTemplate } from "../template.ts";
import { pakistan as pakistan1 } from "./pk-1.ts";
import { poland as poland1 } from "./pl-1.ts";
import { alberta as alberta1 } from "./ca-ab-1.ts";
import { britishColumbia as britishColumbia1 } from "./ca-bc-1.ts";
import { manitoba as manitoba1 } from "./ca-mb-1.ts";
import { newBrunswick as newBrunswick1 } from "./ca-nb-1.ts";
import { newfoundlandAndLabrador as newfoundlandAndLabrador1 } from "./ca-nl-1.ts";
import { novaScotia as novaScotia1 } from "./ca-ns-1.ts";
import { ontario as ontario1 } from "./ca-on-1.ts";
import { princeEdwardIsland as princeEdwardIsland1 } from "./ca-pe-1.ts";
import { quebec as quebec1 } from "./ca-qc-1.ts";
import { saskatchewan as saskatchewan1 } from "./ca-sk-1.ts";
import { yukon as yukon1 } from "./ca-yt-1.ts";
import { alaska as alaska1 } from "./us-ak-1.ts";
import { arizona as arizona1 } from "./us-az-1.ts";
import { california as california1 } from "./us-ca-1.ts";
import { colorado as colorado1 } from "./us-co-1.ts";
import { districtOfColumbia as districtOfColumbia1 } from "./us-dc-1.ts";
import { delaware as delaware1 } from "./us-de-1.ts";
import { illinois as illinois1 } from "./us-il-1.ts";
import { massachusetts as massachusetts1 } from "./us-ma-1.ts";
import { maryland as maryland1 } from "./us-md-1.ts";
import { maine as maine1 } from "./us-me-1.ts";
import { michigan as michigan1 } from "./us-mi-1.ts";
import { minnesota as minnesota1 } from "./us-mn-1.ts";
import { nebraska as nebraska1 } from "./us-ne-1.ts";
import { newMexico as newMexico1 } from "./us-nm-1.ts";
import { nevada as nevada1 } from "./us-nv-1.ts";
import { newYork as newYork1 } from "./us-ny-1.ts";
import { oregon as oregon1 } from "./us-or-1.ts";
import { rhodeIsland as rhodeIsland1 } from "./us-ri-1.ts";
import { tennessee as tennessee1 } from "./us-tn-1.ts";
import { virginia as virginia1 } from "./us-va-1.ts";
import { washington as washington1 } from "./us-wa-1.ts";
import { wisconsin as wisconsin1 } from "./us-wi-1.ts";

/** Every version of a template but its newest. */
export const earlierTemplates: readonly CountryTemplate[] = [
  pakistan1,
  poland1,
  alberta1,
  britishColumbia1,
  manitoba1,
  newBrunswick1,
  newfoundlandAndLabrador1,
  novaScotia1,
  ontario1,
  princeEdwardIsland1,
  quebec1,
  saskatchewan1,
  yukon1,
  alaska1,
  arizona1,
  california1,
  colorado1,
  districtOfColumbia1,
  delaware1,
  illinois1,
  massachusetts1,
  maryland1,
  maine1,
  michigan1,
  minnesota1,
  nebraska1,
  newMexico1,
  nevada1,
  newYork1,
  oregon1,
  rhodeIsland1,
  tennessee1,
  virginia1,
  washington1,
  wisconsin1,
];
