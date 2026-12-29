/**
 * The US states without a template (ADR 0120), so that every one is accounted
 * for: none has a law of its own that gives a private employer's Workers more
 * of the six Types than the USA's template does. Law as of 1 January 2027.
 */
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";

import type { LayerAddress } from "../effective-policy.ts";
import { atStart, inText, possessive } from "../place-names.ts";
import type { TemplateSource } from "./template.ts";

/** A state without a template, and what that rests on. */
export interface StateWithoutTemplate {
  /** Its ISO 3166-2 code. */
  region: string;
  /** What its law says near the six Types, or `null` for nothing found. */
  law: string | null;
  /** What was opened for this state, besides `everyState`. */
  sources: readonly TemplateSource[];
}

/** What was opened for every state at once, each naming those with a law. */
export const everyState: readonly TemplateSource[] = [
  {
    url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
    what: "National Partnership for Women & Families, July 2026: every state with a law on paid sick leave, or on leave for any reason",
    kind: "secondary",
    checked: "2026-12-28",
  },
  {
    url: "https://www.everycrsreport.com/files/2026-09-30_R44835_c6631a7e579eb92974eef0e856079b3f57f22df5.html",
    what: "Congressional Research Service, September 2026: every state with paid family or medical leave",
    kind: "official",
    checked: "2026-12-28",
  },
  {
    url: "https://absencesoft.com/resources/which-states-offer-bereavement-leave-to-employees/",
    what: "AbsenceSoft: every state with bereavement leave, the rest leaving it to employers",
    kind: "secondary",
    checked: "2026-12-28",
  },
  {
    url: "https://www.hrmorning.com/state-family-and-medical-leave-laws/",
    what: "HRMorning by state, August 2023: which have family and medical leave beyond the FMLA, and any narrower law",
    kind: "secondary",
    checked: "2026-12-28",
  },
];

/** A Better Balance's page on a state, as the site last updated it. */
const betterBalance = (state: string, updated: string): TemplateSource => ({
  url: `https://www.abetterbalance.org/states/${state}/`,
  what: `A Better Balance on the state’s leave laws, of ${updated}`,
  kind: "secondary",
  checked: "2026-12-29",
});

/** Every US state without a template, by name. */
export const statesWithoutTemplate: readonly StateWithoutTemplate[] = [
  // Alabama
  {
    region: "US-AL",
    law: "The Adoption Promotion Act gives 12 weeks for a birth or an adoption, to the Workers the FMLA covers and alongside its 12. Nothing more.",
    sources: [
      {
        url: "https://alaleg.gov/files/pdf/SearchableInstruments/2022RS/PrintFiles/SB31-Enr.pdf",
        what: "SB31 of 2022, the Adoption Promotion Act, as enacted",
        kind: "statute",
        checked: "2026-12-29",
      },
      betterBalance("alabama", "January 2026"),
    ],
  },
  // Arkansas
  {
    region: "US-AR",
    law: null,
    sources: [betterBalance("arkansas", "January 2026")],
  },
  // Florida
  {
    region: "US-FL",
    law: null,
    sources: [betterBalance("florida", "January 2026")],
  },
  // Georgia
  {
    region: "US-GA",
    law: "An employer of 25 or more that gives sick leave must let up to 5 days of it be used to care for family. None need give any.",
    sources: [betterBalance("georgia", "January 2026")],
  },
  // Idaho
  {
    region: "US-ID",
    law: null,
    sources: [betterBalance("idaho", "January 2026")],
  },
  // Indiana
  {
    region: "US-IN",
    law: "Employers of 50 or more give 10 days when a close relative is called to active duty, which is none of the six Types.",
    sources: [betterBalance("indiana", "January 2026")],
  },
  // Iowa
  {
    region: "US-IA",
    law: "From employers of 4 or more, leave while disabled by pregnancy, or 8 weeks where that’s less. That’s within the 12 weeks the Country’s template gives everyone.",
    sources: [
      {
        url: "https://www.legis.iowa.gov/docs/code/216.6.pdf",
        what: "Iowa Code 216.6(2)(e): leave for pregnancy",
        kind: "statute",
        checked: "2026-12-28",
      },
    ],
  },
  // Kentucky
  {
    region: "US-KY",
    law: "From every employer, up to 6 weeks to adopt a child under 10, or as long as birth parents have where that’s more. That’s within the 12 weeks the Country’s template gives everyone.",
    sources: [
      {
        url: "https://apps.legislature.ky.gov/law/acts/21RS/documents/0076.pdf",
        what: "Chapter 76 of 2021, amending KRS 337.015: adoption leave",
        kind: "statute",
        checked: "2026-12-29",
      },
    ],
  },
  // Mississippi
  {
    region: "US-MS",
    law: null,
    sources: [betterBalance("mississippi", "November 2026")],
  },
  // Missouri
  {
    region: "US-MO",
    law: "Paid sick leave, voted in in 2024, was repealed from 28 August 2025. Disability from pregnancy is treated as any other is.",
    sources: [
      {
        url: "https://taxnews.ey.com/news/2025-1657-missouri-law-repeals-paid-sick-leave-requirement-and-automatic-annual-increases-to-the-minimum-wage",
        what: "An accounting firm on HB 567, which repealed paid sick leave",
        kind: "secondary",
        checked: "2026-12-29",
      },
      {
        url: "https://www.kcur.org/politics-elections-and-government/2026-12-03/missouris-workers-rights-movement-amendment-6-ballot-issues",
        what: "A radio station, 3 December 2026: paid sick leave is still repealed",
        kind: "secondary",
        checked: "2026-12-29",
      },
      {
        url: "https://www.law.cornell.edu/regulations/missouri/8-CSR-60-3-040",
        what: "8 CSR 60-3.040: disability from pregnancy",
        kind: "statute",
        checked: "2026-12-29",
      },
      betterBalance("missouri", "January 2026"),
    ],
  },
  // North Carolina
  {
    region: "US-NC",
    law: null,
    sources: [betterBalance("north-carolina", "January 2026")],
  },
  // North Dakota
  {
    region: "US-ND",
    law: null,
    sources: [betterBalance("north-dakota", "January 2026")],
  },
  // Oklahoma
  {
    region: "US-OK",
    law: "Disability from pregnancy is treated as any other is, with no leave of its own.",
    sources: [
      {
        url: "https://www.law.cornell.edu/regulations/oklahoma/OAC-335-15-3-9",
        what: "OAC 335:15-3-9: disability from pregnancy",
        kind: "statute",
        checked: "2026-12-29",
      },
      betterBalance("oklahoma", "January 2026"),
    ],
  },
  // Pennsylvania
  {
    region: "US-PA",
    law: "Disability from pregnancy is treated as any other is, with no leave of its own. Philadelphia, Pittsburgh and Allegheny County have paid sick leave laws, and Allentown from 1 January 2027: an Account Policy is the place for them.",
    sources: [
      {
        url: "https://www.law.cornell.edu/regulations/pennsylvania/16-Pa-Code-SS-41-103",
        what: "16 Pa. Code 41.103: disability from pregnancy",
        kind: "statute",
        checked: "2026-12-29",
      },
      betterBalance("pennsylvania", "January 2026"),
    ],
  },
  // South Carolina
  {
    region: "US-SC",
    law: null,
    sources: [betterBalance("south-carolina", "January 2026")],
  },
  // South Dakota
  {
    region: "US-SD",
    law: "Disability from pregnancy is treated as any other is, with no leave of its own.",
    sources: [
      {
        url: "https://www.law.cornell.edu/regulations/south-dakota/ARSD-20-03-09-12",
        what: "ARSD 20:03:09:12: disability from pregnancy",
        kind: "statute",
        checked: "2026-12-29",
      },
      betterBalance("south-dakota", "January 2026"),
    ],
  },
  // Texas
  {
    region: "US-TX",
    law: "An employer that gives leave to care for a sick child must give it for a foster child too. None need give any.",
    sources: [betterBalance("texas", "November 2026")],
  },
  // Utah
  {
    region: "US-UT",
    law: null,
    sources: [betterBalance("utah", "January 2026")],
  },
  // West Virginia
  {
    region: "US-WV",
    law: "Its Parental Leave Act is only for public employees.",
    sources: [betterBalance("west-virginia", "January 2026")],
  },
  // Wyoming
  {
    region: "US-WY",
    law: null,
    sources: [betterBalance("wyoming", "January 2026")],
  },
];

/**
 * Why the Policy at `layer`, which has no template, has none: a state's by
 * what was found, and any other Region's that nobody has written one. Nothing
 * for a Country, or an Account, which never has one.
 */
export function whyNoTemplate({
  country,
  region,
  accountId,
}: LayerAddress): string | undefined {
  if (!country || !isCountry(country) || !region || accountId) return undefined;
  const name = regionName(region);
  const its = possessive(countryName(country));
  const state = statesWithoutTemplate.find((one) => one.region === region);
  return state
    ? `${atStart(inText(name))} has no template: we found no law of its own that gives more than ${its} template does.${state.law ? ` ${state.law}` : ""}`
    : `Nobody has written a template for ${inText(name)}: check what its law adds to ${its}.`;
}
