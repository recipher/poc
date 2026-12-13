import { accounts, members, seededOwner } from "@poc/account/seed";
import type { Seed } from "@poc/db";
import { reseed, seedCopy } from "@poc/events/server";
import type { Insertable } from "kysely";

import { legalEntities, payGroups } from "./seeded-entities.ts";
import type { DB, Notes, Workers } from "./types.ts";

type Audit = "createdAt" | "createdBy" | "updatedAt" | "updatedBy";

/** The id of the Account Account seeds as `name`, for Workers to work for. */
const seededAccount = (name: string) => {
  const account = accounts.find((account) => account.name === name);
  if (!account) throw new Error(`Account doesn't seed ${name}`);
  return account.id;
};
const acme = seededAccount("Acme Construction");
const brightside = seededAccount("Brightside Homes");
const cobalt = seededAccount("Cobalt Facilities");
const dunmore = seededAccount("Dunmore Estates");
const evergreen = seededAccount("Evergreen Maintenance");
const fairway = seededAccount("Fairway Lettings");
const granite = seededAccount("Granite & Co");
const harbour = seededAccount("Harbour Property Group");

/**
 * Today's Workers, ULIDs included: the only copy. 45 of them work for one of
 * Account's seeded Accounts, at least 5 to each. Two have a Leaving date,
 * one gone and one to come, and one started in 2026, for Time, whose
 * hand-kept Copy of them (`external/time/db/seeded-workers.ts`) matches.
 * The rest have no Leaving date.
 */
export const workers = (
  [
    {
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      name: "Sanne Visser",
      role: "Site supervisor",
      status: "Active",
      location: "Utrecht",
      country: "NL",
      region: "NL-UT",
      email: "sannevisser@recipher.co.uk",
      startDate: "2021-03-15",
      accountId: acme,
    },
    {
      id: "01KEDEEB00QN9NMTWKHRHS5RQ9",
      name: "Luka Kovačević",
      role: "Electrician",
      status: "Active",
      location: "Split",
      country: "HR",
      region: "HR-17",
      email: "lukakovacevic@recipher.co.uk",
      startDate: "2022-07-04",
      accountId: brightside,
    },
    {
      id: "01KEN5MG00JT6C9RPDZ898H13J",
      name: "Lotte Peeters",
      role: "Plumber",
      status: "On leave",
      location: "Antwerp",
      country: "BE",
      region: "BE-VLG",
      email: "lottepeeters@recipher.co.uk",
      startDate: "2020-11-23",
      accountId: cobalt,
    },
    {
      id: "01KEWWTN000RMEAVBM6D9MP0P7",
      name: "Tendai Moyo",
      role: "Electrician",
      status: "Active",
      location: "Harare",
      country: "ZW",
      region: null,
      email: "tendaimoyo@recipher.co.uk",
      startDate: "2023-01-09",
      accountId: dunmore,
    },
    {
      id: "01KF4M0T00691G39BZTM87XE93",
      name: "Mariana Quispe",
      role: "Carpenter",
      status: "Active",
      location: "La Paz",
      country: "BO",
      region: null,
      email: "marianaquispe@recipher.co.uk",
      startDate: "2019-05-20",
      accountId: evergreen,
    },
    {
      id: "01KFCB6Z00P9WYQPCBDYCNY8PJ",
      name: "Sione Taufa",
      role: "Apprentice",
      status: "Active",
      location: "Nukuʻalofa",
      country: "TO",
      region: null,
      email: "sionetaufa@recipher.co.uk",
      startDate: "2025-09-01",
      accountId: null,
    },
    {
      id: "01KFM2D400AGV8W5RHVXCPFA91",
      name: "Aminata Diop",
      role: "Surveyor",
      status: "Inactive",
      location: "Dakar",
      country: "SN",
      region: null,
      email: "aminatadiop@recipher.co.uk",
      startDate: "2018-02-12",
      accountId: null,
    },
    {
      id: "01KFVSK900D2X72RNEB6CCWT4Q",
      name: "Íñigo Fernández",
      role: "Plumber",
      status: "Active",
      location: "Bilbao",
      country: "ES",
      region: "ES-PV",
      email: "inigofernandez@recipher.co.uk",
      startDate: "2022-10-17",
      accountId: fairway,
    },
    {
      id: "01KG3GSE00C070YDQQ7Z21VMTR",
      name: "Valentina Rodríguez",
      role: "Site supervisor",
      status: "Active",
      location: "Montevideo",
      country: "UY",
      region: null,
      email: "valentinarodriguez@recipher.co.uk",
      startDate: "2020-06-29",
      accountId: granite,
    },
    {
      id: "01KGB7ZK00RNAE14MTFYBH4GX5",
      name: "Andrés Paredes",
      role: "Carpenter",
      status: "On leave",
      location: "Cuenca",
      country: "EC",
      region: null,
      email: "andresparedes@recipher.co.uk",
      startDate: "2021-08-02",
      accountId: harbour,
    },
    {
      id: "01KGJZ5R002GTBMH8JMEDVCW5B",
      name: "Catalina Muñoz",
      role: "Surveyor",
      status: "Active",
      location: "Valparaíso",
      country: "CL",
      region: null,
      email: "catalinamunoz@recipher.co.uk",
      startDate: "2024-04-15",
      accountId: acme,
    },
    {
      id: "01KGTPBX000HKZ0MSA7EGMGBZ3",
      name: "Guðrún Sigurðardóttir",
      role: "Apprentice",
      status: "Active",
      location: "Reykjavík",
      country: "IS",
      region: null,
      email: "gudrunsigurdardottir@recipher.co.uk",
      startDate: "2025-01-06",
      accountId: null,
    },
    {
      id: "01KH2DJ200ANPDR339BN0RCDS5",
      name: "Kenji Watanabe",
      role: "Electrician",
      status: "Active",
      location: "Osaka",
      country: "JP",
      region: "JP-27",
      email: "kenjiwatanabe@recipher.co.uk",
      startDate: "2019-09-02",
      // Leaving, for Time to pro-rate and bound their Time off.
      leavingDate: "2027-03-31",
      accountId: brightside,
    },
    {
      id: "01KHA4R700H6PMAAAB4520HPZK",
      name: "Sofía Morales",
      role: "Plumber",
      status: "Active",
      location: "Quetzaltenango",
      country: "GT",
      region: null,
      email: "sofiamorales@recipher.co.uk",
      startDate: "2021-02-08",
      accountId: cobalt,
    },
    {
      id: "01KHHVYC003C6T84H33JTK1TKK",
      name: "Sefo Tuilagi",
      role: "Carpenter",
      status: "On leave",
      location: "Apia",
      country: "WS",
      region: null,
      email: "sefotuilagi@recipher.co.uk",
      startDate: "2022-05-16",
      accountId: dunmore,
    },
    {
      id: "01KHSK4H00EXBPT3C5M8ZTG74Z",
      name: "Grace Nakato",
      role: "Surveyor",
      status: "Active",
      location: "Kampala",
      country: "UG",
      region: null,
      email: "gracenakato@recipher.co.uk",
      startDate: "2020-03-09",
      accountId: evergreen,
    },
    {
      id: "01KJ1AAP003E07WAV1S2X050AV",
      name: "Youssef Mansour",
      role: "Site supervisor",
      status: "Active",
      location: "Alexandria",
      country: "EG",
      region: null,
      email: "youssefmansour@recipher.co.uk",
      startDate: "2017-10-23",
      accountId: fairway,
    },
    {
      id: "01KJ91GV003VMD37H1RYDNJF8X",
      name: "Camille Lefèvre",
      role: "Apprentice",
      status: "Active",
      location: "Lyon",
      country: "FR",
      region: "FR-ARA",
      email: "camillelefevre@recipher.co.uk",
      startDate: "2025-03-03",
      accountId: granite,
    },
    {
      id: "01KJGRQ000RNKTT3VE3ST7GXYF",
      name: "Sita Gurung",
      role: "Electrician",
      status: "Active",
      location: "Pokhara",
      country: "NP",
      region: null,
      email: "sitagurung@recipher.co.uk",
      startDate: "2023-06-12",
      accountId: harbour,
    },
    {
      id: "01KJRFX500RTGZPY9QA2DZXS2B",
      name: "José Alvarado",
      role: "Carpenter",
      status: "Active",
      location: "San Pedro Sula",
      country: "HN",
      region: null,
      email: "josealvarado@recipher.co.uk",
      startDate: "2018-08-20",
      // Left this year, for Time to show what falls after it.
      leavingDate: "2026-03-31",
      accountId: acme,
    },
    {
      id: "01KK073A004WPDE1EXJYQ35EFR",
      name: "Esther Maetala",
      role: "Plumber",
      status: "Active",
      location: "Honiara",
      country: "SB",
      region: null,
      email: "esthermaetala@recipher.co.uk",
      startDate: "2024-01-15",
      accountId: brightside,
    },
    {
      id: "01KK7Y9F00A8N1PZGJ6N6ECKAY",
      name: "Neema Mushi",
      role: "Site supervisor",
      status: "On leave",
      location: "Arusha",
      country: "TZ",
      region: null,
      email: "neemamushi@recipher.co.uk",
      startDate: "2019-04-01",
      accountId: cobalt,
    },
    {
      id: "01KKFNFM00378EZZ63BVG4F60M",
      name: "Jimmy Kalsakau",
      role: "Apprentice",
      status: "Active",
      location: "Port Vila",
      country: "VU",
      region: null,
      email: "jimmykalsakau@recipher.co.uk",
      startDate: "2025-06-30",
      accountId: dunmore,
    },
    {
      id: "01KKQCNS009WWWWPAKG4TGYM6Y",
      name: "Carolina Peña",
      role: "Surveyor",
      status: "Active",
      location: "Santiago de los Caballeros",
      country: "DO",
      region: null,
      email: "carolinapena@recipher.co.uk",
      startDate: "2021-11-22",
      accountId: evergreen,
    },
    {
      id: "01KKZ3VY00E2TXXXHSRZ4Z4JW5",
      name: "Aigerim Seitkali",
      role: "Electrician",
      status: "Inactive",
      location: "Almaty",
      country: "KZ",
      region: null,
      email: "aigerimseitkali@recipher.co.uk",
      startDate: "2018-12-03",
      accountId: null,
    },
    {
      id: "01KM6V2300JMWNWVJ0QE0K7ASY",
      name: "Rodrigo Benítez",
      role: "Carpenter",
      status: "Active",
      location: "Asunción",
      country: "PY",
      region: null,
      email: "rodrigobenitez@recipher.co.uk",
      startDate: "2022-02-14",
      accountId: fairway,
    },
    {
      id: "01KMEJ88006W8PAFMVQ64ZZSKY",
      name: "Brice Ngono",
      role: "Plumber",
      status: "Active",
      location: "Douala",
      country: "CM",
      region: null,
      email: "bricengono@recipher.co.uk",
      startDate: "2020-07-27",
      accountId: granite,
    },
    {
      id: "01KMP9ED00M8Y46TM51W1QFHTW",
      name: "Héctor Cifuentes",
      role: "Site supervisor",
      status: "Active",
      location: "Guatemala City",
      country: "GT",
      region: null,
      email: "hectorcifuentes@recipher.co.uk",
      startDate: "2016-05-09",
      accountId: harbour,
    },
    {
      id: "01KMY0MJ00JPMSS8V72MFBK88T",
      name: "Nguyễn Thị Lan",
      role: "Surveyor",
      status: "Active",
      location: "Đà Nẵng",
      country: "VN",
      region: null,
      email: "nguyenthilan@recipher.co.uk",
      startDate: "2023-09-18",
      accountId: acme,
    },
    {
      id: "01KN5QTQ00B7AF40PE8YEEC8NM",
      name: "Jón Einarsson",
      role: "Apprentice",
      status: "On leave",
      location: "Akureyri",
      country: "IS",
      region: null,
      email: "joneinarsson@recipher.co.uk",
      startDate: "2024-08-05",
      accountId: null,
    },
    {
      id: "01KNDF0W00S0T55M7BWP6PB2YB",
      name: "Nimal Perera",
      role: "Electrician",
      status: "Active",
      location: "Kandy",
      country: "LK",
      region: null,
      email: "nimalperera@recipher.co.uk",
      startDate: "2021-05-03",
      accountId: brightside,
    },
    {
      id: "01KNN67100MTQSW1C5ZPDENHY1",
      name: "Anna Molisa",
      role: "Plumber",
      status: "Active",
      location: "Luganville",
      country: "VU",
      region: null,
      email: "annamolisa@recipher.co.uk",
      startDate: "2022-12-12",
      accountId: cobalt,
    },
    {
      id: "01KNWXD6001ZS9KBNSV3TV7WKN",
      name: "Martín Pereira",
      role: "Carpenter",
      status: "Inactive",
      location: "Salto",
      country: "UY",
      region: null,
      email: "martinpereira@recipher.co.uk",
      startDate: "2017-03-20",
      accountId: null,
    },
    {
      id: "01KP4MKB00KP2M73DQX8205RFH",
      name: "Thandiwe Nkosi",
      role: "Site supervisor",
      status: "Active",
      location: "Durban",
      country: "ZA",
      region: "ZA-KZN",
      email: "thandiwenkosi@recipher.co.uk",
      startDate: "2020-10-05",
      accountId: dunmore,
    },
    {
      id: "01KPCBSG00JSBTZMJFQ3QH3BCM",
      name: "María Zelaya",
      role: "Surveyor",
      status: "On leave",
      location: "Tegucigalpa",
      country: "HN",
      region: null,
      email: "mariazelaya@recipher.co.uk",
      startDate: "2019-07-15",
      accountId: evergreen,
    },
    {
      id: "01KPM2ZN00NW91CGNDTH3Z81VP",
      name: "Farah Ismail",
      role: "Apprentice",
      status: "Active",
      location: "George Town",
      country: "MY",
      region: null,
      email: "farahismail@recipher.co.uk",
      startDate: "2025-01-27",
      accountId: fairway,
    },
    {
      id: "01KPVT5T00MYXQJRXJZ1HM0WHK",
      name: "Thomas Dubois",
      role: "Electrician",
      status: "Active",
      location: "Liège",
      country: "BE",
      region: "BE-WAL",
      email: "thomasdubois@recipher.co.uk",
      startDate: "2018-04-16",
      accountId: granite,
    },
    {
      id: "01KQ3HBZ00885T94C1XW33QN31",
      name: "Robert Fugui",
      role: "Carpenter",
      status: "Active",
      location: "Gizo",
      country: "SB",
      region: null,
      email: "robertfugui@recipher.co.uk",
      startDate: "2023-03-06",
      accountId: harbour,
    },
    {
      id: "01KQB8J400XPR4HY1B514F8G13",
      name: "Moussa Ndiaye",
      role: "Plumber",
      status: "Active",
      location: "Saint-Louis",
      country: "SN",
      region: null,
      email: "moussandiaye@recipher.co.uk",
      // Started this year, for Time to pro-rate from it.
      startDate: "2026-04-13",
      accountId: acme,
    },
    {
      id: "01KQJZR90030N7D00RKG5ZQPFK",
      name: "Rosa Tzul",
      role: "Electrician",
      status: "Active",
      location: "Antigua Guatemala",
      country: "GT",
      region: null,
      email: "rosatzul@recipher.co.uk",
      startDate: "2024-05-20",
      accountId: brightside,
    },
    {
      id: "01KQTPYE00YZQMF8YAN4HJN1HK",
      name: "Paolo Reyes",
      role: "Site supervisor",
      status: "Active",
      location: "Cebu City",
      country: "PH",
      region: null,
      email: "paoloreyes@recipher.co.uk",
      startDate: "2022-09-12",
      accountId: cobalt,
    },
    {
      id: "01KR2E4K0044HNFQ178444K040",
      name: "Bikash Shrestha",
      role: "Surveyor",
      status: "Active",
      location: "Kathmandu",
      country: "NP",
      region: null,
      email: "bikashshrestha@recipher.co.uk",
      startDate: "2020-01-13",
      accountId: dunmore,
    },
    {
      id: "01KRA5AR00JWRSN2GCACSRAMYC",
      name: "Rafael Almonte",
      role: "Apprentice",
      status: "Active",
      location: "Santo Domingo",
      country: "DO",
      region: null,
      email: "rafaelalmonte@recipher.co.uk",
      startDate: "2025-07-07",
      accountId: evergreen,
    },
    {
      id: "01KRHWGX0028WY03WXP5S8H7DD",
      name: "Gabriela Andrade",
      role: "Plumber",
      status: "On leave",
      location: "Guayaquil",
      country: "EC",
      region: null,
      email: "gabrielaandrade@recipher.co.uk",
      startDate: "2022-03-28",
      accountId: fairway,
    },
    {
      id: "01KRSKQ200EKHRBZAW4Y4K299E",
      name: "Lily Wale",
      role: "Surveyor",
      status: "Inactive",
      location: "Auki",
      country: "SB",
      region: null,
      email: "lilywale@recipher.co.uk",
      startDate: "2019-01-21",
      accountId: null,
    },
    {
      id: "01KS1AX700RGNXXFPWBKBFMSE9",
      name: "Juliana Ospina",
      role: "Carpenter",
      status: "Active",
      location: "Medellín",
      country: "CO",
      region: "CO-ANT",
      email: "julianaospina@recipher.co.uk",
      startDate: "2021-04-12",
      accountId: granite,
    },
    {
      id: "01KS923C00T16SHZXHD0EWXFKS",
      name: "Óscar Mejía",
      role: "Apprentice",
      status: "On leave",
      location: "La Ceiba",
      country: "HN",
      region: null,
      email: "oscarmejia@recipher.co.uk",
      startDate: "2025-04-14",
      accountId: null,
    },
    {
      id: "01KSGS9H00GVR18RF6K59JWMV2",
      name: "Serah Naupa",
      role: "Site supervisor",
      status: "Active",
      location: "Port Vila",
      country: "VU",
      region: null,
      email: "serahnaupa@recipher.co.uk",
      startDate: "2023-07-31",
      accountId: harbour,
    },
    // Workers in Countries where Entities seeds Legal Entities, so each is
    // offered Pay groups: their Account's, an Internal Legal Entity's, or both.
    {
      id: "01KT5CF9004YBANAWJE00T6GBK",
      name: "Oliver Bennett",
      role: "Site supervisor",
      status: "Active",
      location: "Manchester",
      country: "GB",
      region: "GB-ENG",
      email: "oliverbennett@recipher.co.uk",
      startDate: "2020-09-07",
      accountId: acme,
    },
    {
      id: "01KTSZN100ABX9WEK4SJMDDJFA",
      name: "Aoife Byrne",
      role: "Electrician",
      status: "Active",
      location: "Cork",
      country: "IE",
      region: "IE-M",
      email: "aoifebyrne@recipher.co.uk",
      startDate: "2022-02-14",
      accountId: acme,
    },
    {
      id: "01KVEJTS00VGMJK1D4MQF9ZJJ2",
      name: "Hannah Price",
      role: "Surveyor",
      status: "Active",
      location: "Cardiff",
      country: "GB",
      region: "GB-WLS",
      email: "hannahprice@recipher.co.uk",
      startDate: "2021-06-01",
      accountId: null,
    },
    {
      id: "01KW360H0040WBB0H0W32RDJE3",
      name: "Callum Reid",
      role: "Plumber",
      status: "Active",
      location: "Glasgow",
      country: "GB",
      region: "GB-SCT",
      email: "callumreid@recipher.co.uk",
      startDate: "2023-10-16",
      accountId: brightside,
    },
    {
      id: "01KWQS69002KKS3SCTC3R99FT3",
      name: "Inês Carvalho",
      role: "Carpenter",
      status: "Active",
      location: "Porto",
      country: "PT",
      region: "PT-13",
      email: "inescarvalho@recipher.co.uk",
      startDate: "2019-05-20",
      accountId: harbour,
    },
    {
      id: "01KXCCC100M0WHTE0CCCND68MC",
      name: "João Ferreira",
      role: "Apprentice",
      status: "Active",
      location: "Lisbon",
      country: "PT",
      region: "PT-11",
      email: "joaoferreira@recipher.co.uk",
      startDate: "2025-09-01",
      accountId: harbour,
    },
  ] satisfies Omit<Insertable<Workers>, Audit>[]
).map((worker) => ({
  // Every column, so a reseed puts back a Leaving date set since on a
  // seeded Worker who has none.
  leavingDate: null as string | null,
  ...worker,
}));

const seededAt = new Date("2026-01-01T00:00:00Z");

/** What the seeded Notes say, a few to each Worker, in turn. */
const noteTexts = [
  "Prefers early starts, and is usually on site by 7.",
  "Has their own van and tools.\nAsk before booking hire equipment.",
  "Completed the working-at-height refresher.",
  "Happy to mentor the newer starters on site.",
  "Away for two weeks in the summer: check before rostering.",
  "Asked about moving to a site nearer home.",
];

/**
 * Three Notes about each seeded Worker who works for an Account, each
 * written by that Account's Owner, a day apart from the seed's date. A
 * Worker with no Account gets none: only an Administrator could write them,
 * and the seed has none. Their ids are fixed, from the Worker's, so a reseed
 * adds none twice.
 */
const notes = workers.flatMap(({ id, accountId }, index) => {
  const account = accounts.find((account) => account.id === accountId);
  if (!account) return [];
  const author = seededOwner(account.ownerEmail);
  return [0, 1, 2].map((n) => ({
    id: `${id.slice(0, 24)}N${n + 1}`,
    workerId: id,
    text: noteTexts[(index + n) % noteTexts.length],
    author,
    at: new Date(seededAt.getTime() + (n + 1) * 24 * 60 * 60 * 1000),
  }));
}) satisfies Insertable<Notes>[];

/**
 * Today's Workers, ULIDs included, authored by System. A reseed is a write
 * by System: it inserts a missing Worker, puts back one that differs from
 * the seed or is Archived, bumping its `version` and announcing it, and
 * leaves the others exactly as they are. Then the seeded Notes missing,
 * which, as every Note, are never changed. Then Worker's Copy of Account's
 * seeded Accounts.
 *
 * It writes no Copy of Entities' Legal Entities or Pay groups: on a
 * deployed stage Entities' `npm run announce` fills them from what Entities
 * holds, which may not be its seed (`localSeed`).
 */
export const seed: Seed<DB> = async (db) => {
  await reseed(db, { table: "workers", rows: workers, seededAt });
  await db
    .insertInto("notes")
    .values(notes)
    .onConflict((oc) => oc.column("id").doNothing())
    .execute();
  // Worker's Copy of the Accounts Account seeds, with their members.
  await seedCopy(
    db,
    "accountCopies",
    accounts.map(({ id, name, country, region, ownerEmail }) => ({
      id,
      name,
      country,
      region,
      ownerEmail,
      memberEmails: members
        .filter((member) => member.accountId === id)
        .map(({ email }) => email),
    })),
  );
};

/**
 * `seed`, then Worker's Copies of the Legal Entities and Pay groups
 * Entities seeds, for a local database and the tests, where no Entities
 * runs beside Worker to announce them, so a Worker's Pay group can be
 * chosen. Never on a deployed stage: there Entities may hold another Pay
 * group of a seeded one's name, under another id, as one its Pay groups
 * migration gave a Legal Entity, and a seeded Copy of it would offer that
 * Pay group twice.
 */
export const localSeed: Seed<DB> = async (db) => {
  await seed(db);
  await seedCopy(db, "legalEntityCopies", legalEntities);
  await seedCopy(db, "payGroupCopies", payGroups);
};
