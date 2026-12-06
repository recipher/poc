import type { Insertable } from "kysely";

import type { Accounts } from "./types.ts";

type Audit = "createdAt" | "createdBy" | "updatedAt" | "updatedBy";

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
    plan: "Enterprise",
    status: "Active",
    owner: "Priya Shah",
    ownerEmail: "priyashah@recipher.co.uk",
    customerSince: "2020-02-11",
    seats: 120,
  },
  {
    id: "01KHA4R700G65WGGBC6TEJW7C0",
    name: "Brightside Homes",
    country: "US",
    plan: "Team",
    status: "Active",
    owner: "Tom Hughes",
    ownerEmail: "tomhughes@recipher.co.uk",
    customerSince: "2021-06-30",
    seats: 24,
  },
  {
    id: "01KHHVYC00NXFW6B26SM9D5VRJ",
    name: "Cobalt Facilities",
    country: "DE",
    plan: "Team",
    status: "Trial",
    owner: "Sara Nilsson",
    ownerEmail: "saranilsson@recipher.co.uk",
    customerSince: "2026-11-18",
    seats: 10,
  },
  {
    id: "01KHSK4H004SR7C4EFY1NCMP2G",
    name: "Dunmore Estates",
    country: "ZA",
    plan: "Free",
    status: "Active",
    owner: "Owen Price",
    ownerEmail: "owenprice@recipher.co.uk",
    customerSince: "2023-09-05",
    seats: 3,
  },
  {
    id: "01KJ1AAP00PSEQBBXCNDT44NS0",
    name: "Evergreen Maintenance",
    country: "JP",
    plan: "Enterprise",
    status: "Active",
    owner: "Mei Tanaka",
    ownerEmail: "meitanaka@recipher.co.uk",
    customerSince: "2019-12-02",
    seats: 85,
  },
  {
    id: "01KJ91GV009EH32Y3ZDAE4GTMA",
    name: "Fairway Lettings",
    country: "IN",
    plan: "Team",
    status: "Churned",
    owner: "Ravi Kumar",
    ownerEmail: "ravikumar@recipher.co.uk",
    customerSince: "2022-03-21",
    seats: 15,
  },
  {
    id: "01KJGRQ000DBGVB49K713GZJ9S",
    name: "Granite & Co",
    country: "AU",
    plan: "Free",
    status: "Trial",
    owner: "Lucy Fraser",
    ownerEmail: "lucyfraser@recipher.co.uk",
    customerSince: "2026-11-27",
    seats: 2,
  },
  {
    id: "01KJRFX500SHZX7MWT5JRFK92V",
    name: "Harbour Property Group",
    country: "BR",
    plan: "Enterprise",
    status: "Active",
    owner: "Daniel Moreau",
    ownerEmail: "danielmoreau@recipher.co.uk",
    customerSince: "2021-01-14",
    seats: 210,
  },
] satisfies Omit<Insertable<Accounts>, Audit>[];
