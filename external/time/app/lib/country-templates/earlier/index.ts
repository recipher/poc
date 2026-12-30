/**
 * Every earlier version of a template, each a copy of its file as it was,
 * named by its code and version: `dk-1.ts`. A Policy adopted from one is
 * told what changed since (ADR 0120), so none is ever removed, nor what one
 * says changed: only how it's written, where a setting they share moves.
 */
import type { CountryTemplate } from "../template.ts";
import { unitedArabEmirates as unitedArabEmirates1 } from "./ae-1.ts";
import { afghanistan as afghanistan1 } from "./af-1.ts";
import { bosniaAndHerzegovina as bosniaAndHerzegovina1 } from "./ba-1.ts";
import { bangladesh as bangladesh1 } from "./bd-1.ts";
import { bahrain as bahrain1 } from "./bh-1.ts";
import { brunei as brunei1 } from "./bn-1.ts";
import { bolivia as bolivia1 } from "./bo-1.ts";
import { brazil as brazil1 } from "./br-1.ts";
import { canada as canada1 } from "./ca-1.ts";
import { chile as chile1 } from "./cl-1.ts";
import { colombia as colombia1 } from "./co-1.ts";
import { germany as germany1 } from "./de-1.ts";
import { dominicanRepublic as dominicanRepublic1 } from "./do-1.ts";
import { ecuador as ecuador1 } from "./ec-1.ts";
import { france as france1 } from "./fr-1.ts";
import { greece as greece1 } from "./gr-1.ts";
import { hongKong as hongKong1 } from "./hk-1.ts";
import { hungary as hungary1 } from "./hu-1.ts";
import { indonesia as indonesia1 } from "./id-1.ts";
import { ireland as ireland1 } from "./ie-1.ts";
import { iraq as iraq1 } from "./iq-1.ts";
import { italy as italy1 } from "./it-1.ts";
import { jordan as jordan1 } from "./jo-1.ts";
import { japan as japan1 } from "./jp-1.ts";
import { cambodia as cambodia1 } from "./kh-1.ts";
import { southKorea as southKorea1 } from "./kr-1.ts";
import { kuwait as kuwait1 } from "./kw-1.ts";
import { laos as laos1 } from "./la-1.ts";
import { lebanon as lebanon1 } from "./lb-1.ts";
import { sriLanka as sriLanka1 } from "./lk-1.ts";
import { northMacedonia as northMacedonia1 } from "./mk-1.ts";
import { myanmar as myanmar1 } from "./mm-1.ts";
import { macau as macau1 } from "./mo-1.ts";
import { maldives as maldives1 } from "./mv-1.ts";
import { malaysia as malaysia1 } from "./my-1.ts";
import { norway as norway1 } from "./no-1.ts";
import { newZealand as newZealand1 } from "./nz-1.ts";
import { oman as oman1 } from "./om-1.ts";
import { peru as peru1 } from "./pe-1.ts";
import { philippines as philippines1 } from "./ph-1.ts";
import { pakistan as pakistan2 } from "./pk-2.ts";
import { palestine as palestine1 } from "./ps-1.ts";
import { portugal as portugal1 } from "./pt-1.ts";
import { paraguay as paraguay1 } from "./py-1.ts";
import { qatar as qatar1 } from "./qa-1.ts";
import { sweden as sweden1 } from "./se-1.ts";
import { singapore as singapore1 } from "./sg-1.ts";
import { syria as syria1 } from "./sy-1.ts";
import { thailand as thailand1 } from "./th-1.ts";
import { timorLeste as timorLeste1 } from "./tl-1.ts";
import { turkey as turkey1 } from "./tr-1.ts";
import { taiwan as taiwan1 } from "./tw-1.ts";
import { venezuela as venezuela1 } from "./ve-1.ts";
import { vietnam as vietnam1 } from "./vn-1.ts";
import { southAfrica as southAfrica1 } from "./za-1.ts";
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
import { alaska as alaska2 } from "./us-ak-2.ts";
import { arizona as arizona2 } from "./us-az-2.ts";
import { california as california2 } from "./us-ca-2.ts";
import { colorado as colorado2 } from "./us-co-2.ts";
import { connecticut as connecticut1 } from "./us-ct-1.ts";
import { districtOfColumbia as districtOfColumbia2 } from "./us-dc-2.ts";
import { illinois as illinois2 } from "./us-il-2.ts";
import { maine as maine2 } from "./us-me-2.ts";
import { maryland as maryland2 } from "./us-md-2.ts";
import { massachusetts as massachusetts2 } from "./us-ma-2.ts";
import { michigan as michigan2 } from "./us-mi-2.ts";
import { minnesota as minnesota2 } from "./us-mn-2.ts";
import { nebraska as nebraska2 } from "./us-ne-2.ts";
import { nevada as nevada2 } from "./us-nv-2.ts";
import { newJersey as newJersey1 } from "./us-nj-1.ts";
import { newMexico as newMexico2 } from "./us-nm-2.ts";
import { newYork as newYork2 } from "./us-ny-2.ts";
import { oregon as oregon2 } from "./us-or-2.ts";
import { rhodeIsland as rhodeIsland2 } from "./us-ri-2.ts";
import { vermont as vermont1 } from "./us-vt-1.ts";
import { virginia as virginia2 } from "./us-va-2.ts";
import { washington as washington2 } from "./us-wa-2.ts";
import { alberta as alberta2 } from "./ca-ab-2.ts";
import { britishColumbia as britishColumbia2 } from "./ca-bc-2.ts";
import { manitoba as manitoba2 } from "./ca-mb-2.ts";
import { newBrunswick as newBrunswick2 } from "./ca-nb-2.ts";
import { newfoundlandAndLabrador as newfoundlandAndLabrador2 } from "./ca-nl-2.ts";
import { novaScotia as novaScotia2 } from "./ca-ns-2.ts";
import { northwestTerritories as northwestTerritories1 } from "./ca-nt-1.ts";
import { nunavut as nunavut1 } from "./ca-nu-1.ts";
import { ontario as ontario2 } from "./ca-on-2.ts";
import { princeEdwardIsland as princeEdwardIsland2 } from "./ca-pe-2.ts";
import { quebec as quebec2 } from "./ca-qc-2.ts";
import { saskatchewan as saskatchewan2 } from "./ca-sk-2.ts";
import { yukon as yukon2 } from "./ca-yt-2.ts";
import { andamanAndNicobarIslands as andamanAndNicobarIslands1 } from "./in-an-1.ts";
import { andhraPradesh as andhraPradesh1 } from "./in-ap-1.ts";
import { assam as assam1 } from "./in-as-1.ts";
import { chandigarh as chandigarh1 } from "./in-ch-1.ts";
import { dadraAndNagarHaveliAndDamanAndDiu as dadraAndNagarHaveliAndDamanAndDiu1 } from "./in-dh-1.ts";
import { delhi as delhi1 } from "./in-dl-1.ts";
import { goa as goa1 } from "./in-ga-1.ts";
import { gujarat as gujarat1 } from "./in-gj-1.ts";
import { haryana as haryana1 } from "./in-hr-1.ts";
import { himachalPradesh as himachalPradesh1 } from "./in-hp-1.ts";
import { jharkhand as jharkhand1 } from "./in-jh-1.ts";
import { karnataka as karnataka1 } from "./in-ka-1.ts";
import { kerala as kerala1 } from "./in-kl-1.ts";
import { meghalaya as meghalaya1 } from "./in-ml-1.ts";
import { mizoram as mizoram1 } from "./in-mz-1.ts";
import { nagaland as nagaland1 } from "./in-nl-1.ts";
import { odisha as odisha1 } from "./in-od-1.ts";
import { puducherry as puducherry1 } from "./in-py-1.ts";
import { punjab as punjab1 } from "./in-pb-1.ts";
import { sikkim as sikkim1 } from "./in-sk-1.ts";
import { tamilNadu as tamilNadu1 } from "./in-tn-1.ts";
import { telangana as telangana1 } from "./in-ts-1.ts";
import { tripura as tripura1 } from "./in-tr-1.ts";
import { uttarPradesh as uttarPradesh1 } from "./in-up-1.ts";
import { westBengal as westBengal1 } from "./in-wb-1.ts";
import { balochistan as balochistan1 } from "./pk-ba-1.ts";
import { punjab as pakistaniPunjab1 } from "./pk-pb-1.ts";

export const earlierTemplates: readonly CountryTemplate[] = [
  unitedArabEmirates1,
  afghanistan1,
  bosniaAndHerzegovina1,
  bangladesh1,
  bahrain1,
  brunei1,
  bolivia1,
  brazil1,
  canada1,
  chile1,
  colombia1,
  germany1,
  dominicanRepublic1,
  ecuador1,
  france1,
  greece1,
  hongKong1,
  hungary1,
  indonesia1,
  ireland1,
  iraq1,
  italy1,
  jordan1,
  japan1,
  cambodia1,
  southKorea1,
  kuwait1,
  laos1,
  lebanon1,
  sriLanka1,
  northMacedonia1,
  myanmar1,
  macau1,
  maldives1,
  malaysia1,
  norway1,
  newZealand1,
  oman1,
  peru1,
  philippines1,
  pakistan2,
  palestine1,
  portugal1,
  paraguay1,
  qatar1,
  sweden1,
  singapore1,
  syria1,
  thailand1,
  timorLeste1,
  turkey1,
  taiwan1,
  venezuela1,
  vietnam1,
  southAfrica1,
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
  alaska2,
  arizona2,
  california2,
  colorado2,
  connecticut1,
  districtOfColumbia2,
  illinois2,
  maine2,
  maryland2,
  massachusetts2,
  michigan2,
  minnesota2,
  nebraska2,
  nevada2,
  newJersey1,
  newMexico2,
  newYork2,
  oregon2,
  rhodeIsland2,
  vermont1,
  virginia2,
  washington2,
  alberta2,
  britishColumbia2,
  manitoba2,
  newBrunswick2,
  newfoundlandAndLabrador2,
  novaScotia2,
  northwestTerritories1,
  nunavut1,
  ontario2,
  princeEdwardIsland2,
  quebec2,
  saskatchewan2,
  yukon2,
  andamanAndNicobarIslands1,
  andhraPradesh1,
  assam1,
  chandigarh1,
  dadraAndNagarHaveliAndDamanAndDiu1,
  delhi1,
  goa1,
  gujarat1,
  haryana1,
  himachalPradesh1,
  jharkhand1,
  karnataka1,
  kerala1,
  meghalaya1,
  mizoram1,
  nagaland1,
  odisha1,
  puducherry1,
  punjab1,
  sikkim1,
  tamilNadu1,
  telangana1,
  tripura1,
  uttarPradesh1,
  westBengal1,
  balochistan1,
  pakistaniPunjab1,
];
