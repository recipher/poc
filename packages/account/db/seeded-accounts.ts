import type { Insertable } from "kysely";

import type { AccountMembers, Accounts } from "./types.ts";

type Audit = "createdAt" | "createdBy" | "updatedAt" | "updatedBy";

/** Each seeded Owner's name, by email. */
const ownerNames: Partial<Record<string, string>> = {
  "priyashah@recipher.co.uk": "Priya Shah",
  "tomhughes@recipher.co.uk": "Tom Hughes",
  "saranilsson@recipher.co.uk": "Sara Nilsson",
  "owenprice@recipher.co.uk": "Owen Price",
  "meitanaka@recipher.co.uk": "Mei Tanaka",
  "ravikumar@recipher.co.uk": "Ravi Kumar",
  "robertfugui@recipher.co.uk": "Robert Fugui",
};

/**
 * A seeded Owner as the Author of the Notes the seeds give them, in the
 * shape a Note keeps its Author. Throws for anyone `ownerNames` doesn't
 * name, so a seeded Owner added without a name can't slip through.
 */
export function seededOwner(email: string) {
  const name = ownerNames[email];
  if (name === undefined) throw new Error(`No seeded Owner has ${email}`);
  return { id: `seed|${email.split("@")[0]}`, name, email };
}

/**
 * Today's Accounts, ULIDs included: the only copy. Apart from `seed.ts`,
 * which reads Worker's seed, so that Worker and Home import it as
 * `@poc/account/seed` without an import cycle.
 */
export const accounts = [
  {
    id: "01KH2DJ200SHCYE5YWRWCEN6CD",
    name: "Acme Construction",
    country: "GB",
    region: "GB-ENG",
    plan: "Enterprise",
    status: "Active",
    ownerEmail: "priyashah@recipher.co.uk",
    customerSince: "2020-02-11",
    seats: 120,
  },
  {
    id: "01KHA4R700G65WGGBC6TEJW7C0",
    name: "Brightside Homes",
    country: "US",
    region: "US-TX",
    plan: "Team",
    status: "Active",
    ownerEmail: "tomhughes@recipher.co.uk",
    customerSince: "2021-06-30",
    seats: 24,
  },
  {
    id: "01KHHVYC00NXFW6B26SM9D5VRJ",
    name: "Cobalt Facilities",
    country: "DE",
    region: "DE-BY",
    plan: "Team",
    status: "Trial",
    ownerEmail: "saranilsson@recipher.co.uk",
    customerSince: "2026-11-18",
    seats: 10,
  },
  {
    id: "01KHSK4H004SR7C4EFY1NCMP2G",
    name: "Dunmore Estates",
    country: "ZA",
    region: "ZA-WC",
    plan: "Free",
    status: "Active",
    ownerEmail: "owenprice@recipher.co.uk",
    customerSince: "2023-09-05",
    seats: 3,
  },
  {
    id: "01KJ1AAP00PSEQBBXCNDT44NS0",
    name: "Evergreen Maintenance",
    country: "JP",
    region: "JP-13",
    plan: "Enterprise",
    status: "Active",
    ownerEmail: "meitanaka@recipher.co.uk",
    customerSince: "2019-12-02",
    seats: 85,
  },
  {
    id: "01KJ91GV009EH32Y3ZDAE4GTMA",
    name: "Fairway Lettings",
    country: "IN",
    region: "IN-MH",
    plan: "Team",
    status: "Churned",
    ownerEmail: "ravikumar@recipher.co.uk",
    customerSince: "2022-03-21",
    seats: 15,
  },
  {
    id: "01KJGRQ000DBGVB49K713GZJ9S",
    name: "Granite & Co",
    country: "AU",
    region: null,
    plan: "Free",
    status: "Trial",
    // Acme's Owner's second Account, so one seeded User owns two (ADR 0034).
    ownerEmail: "priyashah@recipher.co.uk",
    customerSince: "2026-11-27",
    seats: 2,
  },
  {
    id: "01KJRFX500SHZX7MWT5JRFK92V",
    name: "Harbour Property Group",
    country: "BR",
    region: "BR-SP",
    plan: "Enterprise",
    status: "Active",
    ownerEmail: "robertfugui@recipher.co.uk",
    customerSince: "2021-01-14",
    seats: 210,
  },
] satisfies Omit<Insertable<Accounts>, Audit>[];

/**
 * The seeded Account members: a Payroll manager and a Workforce manager of
 * Acme Construction, on its Owner's domain (ADR 0062), so local
 * development and e2e have one of each.
 */
export const members = [
  {
    accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
    email: "paulagrant@recipher.co.uk",
    roles: ["payroll_manager"],
  },
  {
    accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
    email: "wendycole@recipher.co.uk",
    roles: ["workforce_manager"],
  },
] satisfies Insertable<AccountMembers>[];
