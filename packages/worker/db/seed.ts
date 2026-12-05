import { SYSTEM, type Seed } from "@poc/db";
import type { Insertable } from "kysely";

import type { DB, Workers } from "./types.ts";

type Audit = "createdAt" | "createdBy" | "updatedAt" | "updatedBy";

/** Today's Workers, ULIDs included: the only copy. */
export const workers = [
  {
    id: "01KE5Q8600QHD3G5NVDNREMKPT",
    name: "Sanne Visser",
    role: "Site supervisor",
    status: "Active",
    location: "Utrecht",
    country: "NL",
    email: "sanne.visser@example.com",
    startDate: "2021-03-15",
  },
  {
    id: "01KEDEEB00QN9NMTWKHRHS5RQ9",
    name: "Luka Kovačević",
    role: "Electrician",
    status: "Active",
    location: "Split",
    country: "HR",
    email: "luka.kovacevic@example.com",
    startDate: "2022-07-04",
  },
  {
    id: "01KEN5MG00JT6C9RPDZ898H13J",
    name: "Lotte Peeters",
    role: "Plumber",
    status: "On leave",
    location: "Antwerp",
    country: "BE",
    email: "lotte.peeters@example.com",
    startDate: "2020-11-23",
  },
  {
    id: "01KEWWTN000RMEAVBM6D9MP0P7",
    name: "Tendai Moyo",
    role: "Electrician",
    status: "Active",
    location: "Harare",
    country: "ZW",
    email: "tendai.moyo@example.com",
    startDate: "2023-01-09",
  },
  {
    id: "01KF4M0T00691G39BZTM87XE93",
    name: "Mariana Quispe",
    role: "Carpenter",
    status: "Active",
    location: "La Paz",
    country: "BO",
    email: "mariana.quispe@example.com",
    startDate: "2019-05-20",
  },
  {
    id: "01KFCB6Z00P9WYQPCBDYCNY8PJ",
    name: "Sione Taufa",
    role: "Apprentice",
    status: "Active",
    location: "Nukuʻalofa",
    country: "TO",
    email: "sione.taufa@example.com",
    startDate: "2025-09-01",
  },
  {
    id: "01KFM2D400AGV8W5RHVXCPFA91",
    name: "Aminata Diop",
    role: "Surveyor",
    status: "Inactive",
    location: "Dakar",
    country: "SN",
    email: "aminata.diop@example.com",
    startDate: "2018-02-12",
  },
  {
    id: "01KFVSK900D2X72RNEB6CCWT4Q",
    name: "Íñigo Fernández",
    role: "Plumber",
    status: "Active",
    location: "Bilbao",
    country: "ES",
    email: "inigo.fernandez@example.com",
    startDate: "2022-10-17",
  },
  {
    id: "01KG3GSE00C070YDQQ7Z21VMTR",
    name: "Valentina Rodríguez",
    role: "Site supervisor",
    status: "Active",
    location: "Montevideo",
    country: "UY",
    email: "valentina.rodriguez@example.com",
    startDate: "2020-06-29",
  },
  {
    id: "01KGB7ZK00RNAE14MTFYBH4GX5",
    name: "Andrés Paredes",
    role: "Carpenter",
    status: "On leave",
    location: "Cuenca",
    country: "EC",
    email: "andres.paredes@example.com",
    startDate: "2021-08-02",
  },
  {
    id: "01KGJZ5R002GTBMH8JMEDVCW5B",
    name: "Catalina Muñoz",
    role: "Surveyor",
    status: "Active",
    location: "Valparaíso",
    country: "CL",
    email: "catalina.munoz@example.com",
    startDate: "2024-04-15",
  },
  {
    id: "01KGTPBX000HKZ0MSA7EGMGBZ3",
    name: "Guðrún Sigurðardóttir",
    role: "Apprentice",
    status: "Active",
    location: "Reykjavík",
    country: "IS",
    email: "gudrun.sigurdardottir@example.com",
    startDate: "2025-01-06",
  },
] satisfies Omit<Insertable<Workers>, Audit>[];

const seededAt = new Date("2026-01-01T00:00:00Z");

/**
 * Today's Workers, ULIDs included, authored by System. Upserts, so it puts
 * a changed row back and leaves other rows alone.
 */
export const seed: Seed<DB> = async (db) => {
  await db
    .insertInto("workers")
    .values(
      workers.map((worker) => ({
        ...worker,
        createdAt: seededAt,
        createdBy: SYSTEM,
        updatedAt: seededAt,
        updatedBy: SYSTEM,
      })),
    )
    .onConflict((oc) =>
      oc.column("id").doUpdateSet((eb) => ({
        name: eb.ref("excluded.name"),
        role: eb.ref("excluded.role"),
        status: eb.ref("excluded.status"),
        location: eb.ref("excluded.location"),
        country: eb.ref("excluded.country"),
        email: eb.ref("excluded.email"),
        startDate: eb.ref("excluded.startDate"),
        createdAt: eb.ref("excluded.createdAt"),
        createdBy: eb.ref("excluded.createdBy"),
        updatedAt: eb.ref("excluded.updatedAt"),
        updatedBy: eb.ref("excluded.updatedBy"),
      })),
    )
    .execute();
};
