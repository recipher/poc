import { SYSTEM, type Seed } from "@poc/db";

import { workers } from "../app/data/workers.ts";
import type { DB } from "./types.ts";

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
