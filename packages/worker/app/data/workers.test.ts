import { memoryPublisher } from "@poc/events/server";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createWorkerData } from "./workers.server.ts";

const db = await testDb<DB>();

const author = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};
const data = createWorkerData(db, author, memoryPublisher());

const names = (workers: { name: string }[]) =>
  workers.map((worker) => worker.name);

describe("Worker's data", () => {
  it("finds a Worker by id, with today's fields, its Account and no audit columns", async () => {
    expect(await data.findWorker("01KE5Q8600QHD3G5NVDNREMKPT")).toEqual({
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      name: "Sanne Visser",
      role: "Site supervisor",
      status: "Active",
      location: "Utrecht",
      country: "NL",
      email: "sanne.visser@example.com",
      startDate: "2021-03-15",
      accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
      archived: false,
      account: {
        id: "01KH2DJ200SHCYE5YWRWCEN6CD",
        name: "Acme Construction",
        country: "GB",
        archived: false,
      },
    });
  });

  it("finds nothing for an unknown or missing id", async () => {
    expect(await data.findWorker("01KH00000000000000000000AA")).toBeUndefined();
    expect(await data.findWorker("nope")).toBeUndefined();
    expect(await data.findWorker(undefined)).toBeUndefined();
  });

  it("lists every Worker by name for a blank query", async () => {
    for (const query of ["", "  "]) {
      const everyone = names(await data.searchWorkers(query));

      expect(everyone).toHaveLength(48);
      expect(everyone.slice(0, 4)).toEqual([
        "Aigerim Seitkali",
        "Aminata Diop",
        "Andrés Paredes",
        "Anna Molisa",
      ]);
      expect(everyone.slice(-3)).toEqual([
        "Thomas Dubois",
        "Valentina Rodríguez",
        "Youssef Mansour",
      ]);
    }
  });

  it("searches names and roles for a substring, ignoring case", async () => {
    expect(names(await data.searchWorkers("VISSER"))).toEqual(["Sanne Visser"]);
    expect(names(await data.searchWorkers("plumb"))).toEqual([
      "Anna Molisa",
      "Brice Ngono",
      "Esther Maetala",
      "Gabriela Andrade",
      "Íñigo Fernández",
      "Lotte Peeters",
      "Moussa Ndiaye",
      "Sofía Morales",
    ]);
    // No role holds "mo": Molisa, Moussa, Almonte, Morales and Moyo.
    expect(names(await data.searchWorkers("mo"))).toEqual([
      "Anna Molisa",
      "Moussa Ndiaye",
      "Rafael Almonte",
      "Sofía Morales",
      "Tendai Moyo",
    ]);
  });

  it("doesn't search cities or countries", async () => {
    expect(await data.searchWorkers("Utrecht")).toEqual([]);
    expect(await data.searchWorkers("NL")).toEqual([]);
  });

  it("lists nothing when nothing matches", async () => {
    expect(await data.searchWorkers("zzz")).toEqual([]);
    expect(await data.searchWorkers("%")).toEqual([]);
  });
});
