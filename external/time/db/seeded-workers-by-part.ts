import type { Insertable } from "kysely";

import { seededAccount } from "./seeded-accounts.ts";
import type { WorkerCopies } from "./types.ts";

// The seeded Workers one part of Time is seen with, each part's on one Account,
// so Impersonating its Owner shows them in one Team, but for Region
// Policies', which take three: the end of `seededWorkers`, whose header says
// where they come from.

type Seeded = Omit<Insertable<WorkerCopies>, "archived" | "version">;

const cobalt = seededAccount("Cobalt Facilities");
const dunmore = seededAccount("Dunmore Estates");
const evergreen = seededAccount("Evergreen Maintenance");
const fairway = seededAccount("Fairway Lettings");
const granite = seededAccount("Granite & Co");

// eslint-disable-next-line poc/cite-the-adr -- #812 holds the parental leave seed's design, recorded nowhere else.
/**
 * Workers on Cobalt Facilities, whose Owner is Sara Nilsson, that Time's
 * parental leave is seen with, as #812's Workers table lists them: each
 * started before the Leave year their leave begins in.
 */
export const parentalLeaveWorkers = [
  {
    id: "01KXYD5200T9CS0AK6QT20N7G4",
    name: "Emily Carter",
    role: "Site supervisor",
    status: "Active",
    location: "Leeds",
    country: "GB",
    region: "GB-ENG",
    email: "emilycarter@recipher.co.uk",
    startDate: "2019-09-02",
    accountId: cobalt,
  },
  {
    id: "01KYR5480008MQMG7S7VEB2FQ5",
    name: "Daniel Okafor",
    role: "Electrician",
    status: "Active",
    location: "London",
    country: "GB",
    region: "GB-ENG",
    email: "danielokafor@recipher.co.uk",
    startDate: "2021-01-11",
    accountId: cobalt,
  },
  {
    id: "01KZHX3E00XEZ1B6V24PDXE4KM",
    name: "Priyanka Nair",
    role: "Surveyor",
    status: "Active",
    location: "Bristol",
    country: "GB",
    region: "GB-ENG",
    email: "priyankanair@recipher.co.uk",
    startDate: "2022-05-16",
    accountId: cobalt,
  },
  {
    id: "01M0BN2M0072S4QVJJT8WKRHAD",
    name: "Lena Hoffmann",
    role: "Carpenter",
    status: "Active",
    location: "Berlin",
    country: "DE",
    region: "DE-BE",
    email: "lenahoffmann@recipher.co.uk",
    startDate: "2020-02-03",
    accountId: cobalt,
  },
  {
    id: "01M15D1T00RE78Y286YMW861PQ",
    name: "Jonas Weber",
    role: "Electrician",
    status: "Active",
    location: "Munich",
    country: "DE",
    region: "DE-BY",
    email: "jonasweber@recipher.co.uk",
    startDate: "2018-08-01",
    accountId: cobalt,
  },
  {
    id: "01M1Z51000F41G34AYVTFAXKBN",
    name: "Erik Lindqvist",
    role: "Carpenter",
    status: "Active",
    location: "Stockholm",
    country: "SE",
    region: "SE-AB",
    email: "eriklindqvist@recipher.co.uk",
    startDate: "2021-09-06",
    accountId: cobalt,
  },
  {
    id: "01M2RX06001P29TTEPM78M5WCE",
    name: "Maja Nyström",
    role: "Surveyor",
    status: "Active",
    location: "Gothenburg",
    country: "SE",
    region: "SE-O",
    email: "majanystrom@recipher.co.uk",
    startDate: "2022-03-07",
    accountId: cobalt,
  },
  {
    id: "01M3JMZC0067A3XPZ2BB7X80RT",
    name: "Marcus Johnson",
    role: "Site supervisor",
    status: "Active",
    location: "Chicago",
    country: "US",
    region: "US-IL",
    email: "marcusjohnson@recipher.co.uk",
    startDate: "2020-06-15",
    accountId: cobalt,
  },
  {
    id: "01M4CCYJ00XC6TC5GDVZEJGCHW",
    name: "Ashley Nguyen",
    role: "Apprentice",
    status: "Active",
    location: "Austin",
    country: "US",
    region: "US-TX",
    email: "ashleynguyen@recipher.co.uk",
    startDate: "2023-04-03",
    accountId: cobalt,
  },
] satisfies Seeded[];

/**
 * Workers on Evergreen Maintenance, whose Owner is Mei Tanaka, in South
 * Korea that Time's Steps are seen with (ADR 0105), Park Seo-yeon with a
 * Service date.
 */
export const steppedWorkers = [
  {
    id: "01M564XR00D781R8C5K2YGSVFP",
    name: "Kim Min-jun",
    role: "Electrician",
    status: "Active",
    location: "Seoul",
    country: "KR",
    region: "KR-11",
    email: "kimminjun@recipher.co.uk",
    startDate: "2023-05-08",
    accountId: evergreen,
  },
  {
    id: "01M5ZWWY000Z37ZN059GPKQTMT",
    name: "Park Seo-yeon",
    role: "Site supervisor",
    status: "Active",
    location: "Busan",
    country: "KR",
    region: "KR-26",
    email: "parkseoyeon@recipher.co.uk",
    startDate: "2021-04-05",
    serviceDate: "2004-11-01",
    accountId: evergreen,
  },
] satisfies Seeded[];

/**
 * Workers on Evergreen Maintenance that Leave years by each Worker's Start
 * date are seen with (ADR 0104), beside those in South Korea above: one in
 * a first part year in Japan, one in Austria whose Service date brings a
 * Step, and one in South Korea whose Leave year is cut down (ADR 0106).
 */
export const ownLeaveYearWorkers = [
  {
    id: "01M6SMW40093PDDNWFM36NAH0D",
    name: "Yui Nakamura",
    role: "Surveyor",
    status: "Active",
    location: "Osaka",
    country: "JP",
    region: "JP-27",
    email: "yuinakamura@recipher.co.uk",
    startDate: "2026-06-01",
    accountId: evergreen,
  },
  {
    id: "01M7KCVA009S6233ZMFB22784T",
    name: "Lukas Gruber",
    role: "Carpenter",
    status: "Active",
    location: "Vienna",
    country: "AT",
    region: "AT-9",
    email: "lukasgruber@recipher.co.uk",
    startDate: "2026-02-02",
    serviceDate: "2001-10-15",
    accountId: evergreen,
  },
  {
    id: "01M8D4TG0020AYCEJZK2BECW1H",
    name: "Lee Ji-woo",
    role: "Surveyor",
    status: "Active",
    location: "Incheon",
    country: "KR",
    region: "KR-28",
    email: "leejiwoo@recipher.co.uk",
    startDate: "2022-09-01",
    accountId: evergreen,
  },
] satisfies Seeded[];

/**
 * Workers in the United States that Region Policies are seen with (ADR
 * 0121): three in California, on an Account with no Policy there, one whose
 * Policy for the whole Country hides California's, and one with a Policy for
 * California too; and one with no Region.
 */
export const regionWorkers = [
  {
    id: "01M96WSP00JPRAACHBV7K8RZ64",
    name: "Elena Vargas",
    role: "Electrician",
    status: "Active",
    location: "San Diego",
    country: "US",
    region: "US-CA",
    email: "elenavargas@recipher.co.uk",
    startDate: "2022-05-02",
    accountId: dunmore,
  },
  {
    id: "01MA0MRW00CMK5PKX18KH0Q4MG",
    name: "Tyler Brooks",
    role: "Carpenter",
    status: "Active",
    location: "Fresno",
    country: "US",
    region: "US-CA",
    email: "tylerbrooks@recipher.co.uk",
    startDate: "2021-08-16",
    accountId: fairway,
  },
  {
    id: "01MATCR2002Z5EKVG1TQWMPV77",
    name: "Naomi Clarke",
    role: "Surveyor",
    status: "Active",
    location: "Oakland",
    country: "US",
    region: "US-CA",
    email: "naomiclarke@recipher.co.uk",
    startDate: "2023-02-06",
    accountId: granite,
  },
  {
    id: "01MBM4Q800JFHMYB9R1R7TX986",
    name: "Wyatt Collins",
    role: "Site supervisor",
    status: "Active",
    location: "Denver",
    country: "US",
    region: null,
    email: "wyattcollins@recipher.co.uk",
    startDate: "2024-03-11",
    accountId: dunmore,
  },
] satisfies Seeded[];
