import type { CountryWithoutSome } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** India’s states and union territories without a template. */
export const indiaWithout: CountryWithoutSome = {
  country: "IN",
  everyRegion: [],
  regions: [
    // Arunachal Pradesh
    {
      region: "IN-AR",
      law: "Whether it has a Shops and Establishments Act of its own is disputed. The state charges fees under one of 1966, two firms say there is none, and no text of it was found, so no leave it gives can be told.",
      sources: [
        {
          url: "https://eodb.arunachal.gov.in/uploads/notifications_and_orders_documents/3a7ce0f6dcfbb9081eabe1911340956c.pdf",
          what: "The state’s fees under a Shops and Establishments Act of 1966",
          kind: "official",
          checked,
        },
        {
          url: "https://factohr.com/leave-rules-in-arunachal-pradesh/",
          what: "An HR firm, December 2026: it has no such Act",
          kind: "secondary",
          checked,
        },
        {
          url: "https://metiq.in/blog/shops-establishments-guide.html",
          what: "A compliance firm: the same",
          kind: "secondary",
          checked,
        },
      ],
    },
    // Bihar
    {
      region: "IN-BR",
      law: "Its Shops and Establishments Act was repealed on 3 August 2026, so the Occupational Safety Code is what’s left, which India’s template holds.",
      sources: [
        {
          url: "https://prsindia.org/files/bills_acts/acts_states/bihar/2026/Act15of2026BR.pdf",
          what: "Bihar Act 15 of 2026, the repeal: PRS Legislative Research’s copy",
          kind: "statute",
          checked,
        },
        {
          url: "https://prsindia.org/files/bills_acts/acts_states/bihar/2025/Act9of2025BR.pdf",
          what: "Bihar Act 9 of 2025, which it repealed",
          kind: "statute",
          checked,
        },
        {
          url: "https://leglobal.law/2026/06/30/india-the-state-of-bihar-repeals-its-shops-and-establishments-act-to-mitigate-overlap-with-the-osh-code/",
          what: "A law firm network: no state law on sick or casual leave now",
          kind: "secondary",
          checked,
        },
        {
          url: "https://calcguru.in/bihar-shop-establishment-registration/",
          what: "A guide: Bihar has no such Act",
          kind: "secondary",
          checked,
        },
      ],
    },
    // Jammu and Kashmir
    {
      region: "IN-JK",
      law: "Its Act of 2025 gives 14 days of casual leave a year, which is none of the six Types: give it a Type of its own in a Policy for the Region. Its annual leave is what India’s template gives, with 30 days to carry over, and it gives no sick leave.",
      sources: [
        {
          url: "https://prsindia.org/files/bills_acts/acts_states/jammu-and-kashmir/2025/Act6of2025JK.pdf",
          what: "Jammu and Kashmir Shops and Establishments Act 2025, ss.1, 2, 16, 33, 35: PRS Legislative Research’s copy of the gazette",
          kind: "statute",
          checked,
        },
        {
          url: "https://righttoinformation.wiki/jk-shops-establishments-act-2025-all-sizes-coverage",
          what: "A guide: in force from 6 August 2026, for employers of any size",
          kind: "secondary",
          checked,
        },
        {
          url: "https://factohr.com/jammu-kashmir-shops-and-establishments-act/",
          what: "An HR firm: the same date",
          kind: "secondary",
          checked,
        },
      ],
    },
    // Ladakh
    {
      region: "IN-LA",
      law: "The Act of Jammu and Kashmir stopped applying in 2019, and nothing has replaced it.",
      sources: [
        {
          url: "https://cdnbbsr.s3waas.gov.in/s395192c98732387165bf8e396c0f2dad2/uploads/2025/09/20250903160943302.pdf",
          what: "The labour department’s notice of August 2025: no law on shops is in force",
          kind: "official",
          checked,
        },
        {
          url: "https://ladakh.gov.in/document-category/labour-employment",
          what: "The department’s documents to November 2026, with none on shops",
          kind: "official",
          checked,
        },
      ],
    },
    // Lakshadweep
    {
      region: "IN-LD",
      law: "No Shops and Establishments Act was found for it.",
      sources: [
        {
          url: "https://lakshadweep.gov.in/departments/labour-employment-and-training/",
          what: "The labour department: the four central Codes are what it applies",
          kind: "official",
          checked,
        },
        {
          url: "https://calcguru.in/lakshadweep-shop-establishment-registration/",
          what: "A guide: no such Act could be confirmed",
          kind: "secondary",
          checked,
        },
        {
          url: "https://factohr.com/leave-rules-in-lakshadweep/",
          what: "An HR firm: leave by the central Code alone",
          kind: "secondary",
          checked,
        },
      ],
    },
  ],
};
