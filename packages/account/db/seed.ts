import { SYSTEM, type Seed } from "@poc/db";
import type { Insertable } from "kysely";

import type { Accounts, DB } from "./types.ts";

type Audit = "createdAt" | "createdBy" | "updatedAt" | "updatedBy";

/** Today's Accounts, ULIDs included: the only copy. */
export const accounts = [
  {
    id: "01KH2DJ200SHCYE5YWRWCEN6CD",
    name: "Acme Construction",
    country: "GB",
    plan: "Enterprise",
    status: "Active",
    owner: "Priya Shah",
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
    customerSince: "2021-01-14",
    seats: 210,
  },
] satisfies Omit<Insertable<Accounts>, Audit>[];

const seededAt = new Date("2026-01-01T00:00:00Z");

/**
 * Today's Accounts, ULIDs included, authored by System. Upserts, so it puts
 * a changed row back and leaves other rows alone.
 */
export const seed: Seed<DB> = async (db) => {
  await db
    .insertInto("accounts")
    .values(
      accounts.map((account) => ({
        ...account,
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      })),
    )
    .onConflict((oc) =>
      oc.column("id").doUpdateSet((eb) => ({
        name: eb.ref("excluded.name"),
        country: eb.ref("excluded.country"),
        plan: eb.ref("excluded.plan"),
        status: eb.ref("excluded.status"),
        owner: eb.ref("excluded.owner"),
        customerSince: eb.ref("excluded.customerSince"),
        seats: eb.ref("excluded.seats"),
        createdAt: eb.ref("excluded.createdAt"),
        createdBy: eb.ref("excluded.createdBy"),
        updatedAt: eb.ref("excluded.updatedAt"),
        updatedBy: eb.ref("excluded.updatedBy"),
      })),
    )
    .execute();
};
