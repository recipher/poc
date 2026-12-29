import { workers } from "@poc/worker/seed";
import { beforeEach, describe, expect, it } from "vitest";

import { archivedWorker } from "../../db/seeded-local-copies.ts";
import { seededOn } from "../test/seeded.ts";
import { createDashboardData } from "./dashboard.server.ts";

const today = "2027-06-10";
let db: Awaited<ReturnType<typeof seededOn>>;
beforeEach(async () => {
  db = await seededOn(today);
});

const idOf = (name: string) => workers.find((each) => each.name === name)!.id;
const pulseOf = (...ids: string[]) =>
  createDashboardData(db).getCoveredPulse(ids, today);

describe("the Workers an HR team covers", () => {
  it("are counted, the Unallocated included and the Archived left out", async () => {
    const pulse = await pulseOf(
      idOf("Hannah Price"),
      idOf("Lotte Peeters"),
      idOf("Lily Wale"),
      archivedWorker.id,
    );

    expect(pulse.workers).toEqual({ total: 3, onLeave: 1, inactive: 1 });
  });

  it("start and leave in the next 30 days, each with their Account and Country", async () => {
    const pulse = await pulseOf(
      idOf("Priyanka Nair"),
      idOf("Hannah Price"),
      idOf("Sione Taufa"),
      idOf("Thomas Dubois"),
    );

    expect(pulse.starters).toEqual([
      {
        id: idOf("Priyanka Nair"),
        name: "Priyanka Nair",
        date: "2027-06-15",
        accountName: "Cobalt Facilities",
        country: "GB",
      },
      {
        id: idOf("Hannah Price"),
        name: "Hannah Price",
        date: "2027-06-30",
        accountName: null,
        country: "GB",
      },
    ]);
    // Thomas Dubois leaves in 45.
    expect(pulse.leavers.map(({ name }) => name)).toEqual(["Sione Taufa"]);
  });

  it("are in several Countries only when those not Archived are", async () => {
    const hannah = idOf("Hannah Price");
    const sione = idOf("Sione Taufa");
    expect((await pulseOf(hannah, sione)).severalCountries).toBe(true);
    expect((await pulseOf(hannah, idOf("Emily Carter"))).severalCountries).toBe(
      false,
    );

    await db
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("id", "=", sione)
      .execute();

    expect((await pulseOf(hannah, sione)).severalCountries).toBe(false);
  });

  it("are nobody for a team that covers nobody", async () => {
    expect(await pulseOf()).toEqual({
      workers: { total: 0, onLeave: 0, inactive: 0 },
      starters: [],
      leavers: [],
      severalCountries: false,
    });
  });
});
