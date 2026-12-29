import type { CountryWithoutSome } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** Pakistan’s Regions without a template. */
export const pakistanWithout: CountryWithoutSome = {
  country: "PK",
  everyRegion: [],
  regions: [
    // Azad Kashmir
    {
      region: "PK-JK",
      law: "Its own Acts give what Pakistan’s template does: 14 days of annual leave, 8 of sick leave in shops and 16 in factories, and 12 weeks of maternity leave.",
      sources: [
        {
          url: "https://law.gok.pk/wp-content/uploads/2023/05/The-Azad-Jammu-And-Kashmir-Shops-And-Establishments-Act-1975-ACT-XIII-OF-1975.pdf",
          what: "Azad Jammu and Kashmir Shops and Establishments Act 1975, ss.14, 15, 18",
          kind: "statute",
          checked,
        },
        {
          url: "https://law.gok.pk/wp-content/uploads/2024/03/The-Azad-Jammu-and-Kashmir-Factories-Act-2021-Act-XX-of-2021.pdf",
          what: "Azad Jammu and Kashmir Factories Act 2021, ch. IV-A",
          kind: "statute",
          checked,
        },
        {
          url: "https://web.archive.org/web/20220616144951/https://labour.ajk.gov.pk/source/The%20Maternity%20Benefit%20Act%202015.pdf",
          what: "Its Maternity Benefit Act 2015, ss.1 to 5, archived",
          kind: "statute",
          checked,
        },
      ],
    },
    // Gilgit-Baltistan
    {
      region: "PK-GB",
      law: "Only the Factories Act of 1934 was found to apply there, which gives what Pakistan’s template does. No law on maternity leave was found in force, so the template’s 12 weeks may be more than the law asks.",
      sources: [
        {
          url: "https://web.archive.org/web/2023/https://sacgb.gov.pk/Judgments/all_gilgit_baltistan_workers_federation.pdf",
          what: "Its Supreme Appellate Court, 2009: which labour laws reach it, archived",
          kind: "official",
          checked,
        },
        {
          url: "https://yaa.com.pk/2023/09/11/application-of-labour-laws-to-gilgit-baltistan/",
          what: "A law firm, 2023: the Factories Act applies there",
          kind: "secondary",
          checked,
        },
        {
          url: "https://gbassembly.gbit.gov.pk/pages/acts",
          what: "The Assembly’s Acts since 2020, with none on leave",
          kind: "official",
          checked,
        },
      ],
    },
    // Khyber Pakhtunkhwa
    {
      region: "PK-KP",
      law: "Its own Acts give what Pakistan’s template does: 14 days of annual leave, 8 of sick leave in shops and 16 in factories, and 12 weeks of maternity leave.",
      sources: [
        {
          url: "https://clr.org.pk/Labour-Laws/Khyber-Pakhtunkhwa/Khyber%20Pakhtunkhwa%20Shops%20&%20Establishments%20Act%202015.pdf",
          what: "Khyber Pakhtunkhwa Shops and Establishments Act 2015, ss.15 to 19: the Centre for Labour Research’s copy",
          kind: "statute",
          checked,
        },
        {
          url: "https://clr.org.pk/Labour-Laws/Khyber-Pakhtunkhwa/Khyber%20Pakhtunkhwa%20Factories%20Act,%202013.pdf",
          what: "Khyber Pakhtunkhwa Factories Act 2013, ss.71 to 79",
          kind: "statute",
          checked,
        },
        {
          url: "https://kpcode.kp.gov.pk/uploads/2013_18_THE_KHYBER_PAKHTUNKHWA_MATERNITY_BENEFITS_ACT_2013.pdf",
          what: "Khyber Pakhtunkhwa Maternity Benefits Act 2013, ss.1 to 5",
          kind: "statute",
          checked,
        },
      ],
    },
  ],
};
