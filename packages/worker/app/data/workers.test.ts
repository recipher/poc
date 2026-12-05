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
const data = createWorkerData(db, author);

const names = (workers: { name: string }[]) =>
  workers.map((worker) => worker.name);

describe("Worker's data", () => {
  it("finds a Worker by id, with today's fields and no audit columns", async () => {
    expect(await data.findWorker("01KE5Q8600QHD3G5NVDNREMKPT")).toEqual({
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      name: "Sanne Visser",
      role: "Site supervisor",
      status: "Active",
      location: "Utrecht",
      country: "NL",
      email: "sanne.visser@example.com",
      startDate: "2021-03-15",
    });
  });

  it("finds nothing for an unknown or missing id", async () => {
    expect(await data.findWorker("01KH00000000000000000000AA")).toBeUndefined();
    expect(await data.findWorker("nope")).toBeUndefined();
    expect(await data.findWorker(undefined)).toBeUndefined();
  });

  it("lists every Worker by name for a blank query", async () => {
    const everyone = [
      "Aminata Diop",
      "Andrés Paredes",
      "Catalina Muñoz",
      "Guðrún Sigurðardóttir",
      "Íñigo Fernández",
      "Lotte Peeters",
      "Luka Kovačević",
      "Mariana Quispe",
      "Sanne Visser",
      "Sione Taufa",
      "Tendai Moyo",
      "Valentina Rodríguez",
    ];

    expect(names(await data.searchWorkers(""))).toEqual(everyone);
    expect(names(await data.searchWorkers("  "))).toEqual(everyone);
  });

  it("searches names and roles for a substring, ignoring case", async () => {
    expect(names(await data.searchWorkers("VISSER"))).toEqual(["Sanne Visser"]);
    expect(names(await data.searchWorkers("plumb"))).toEqual([
      "Íñigo Fernández",
      "Lotte Peeters",
    ]);
    // "Electrician" twice, and Andrés, Mariana and Sanne.
    expect(names(await data.searchWorkers("an"))).toEqual([
      "Andrés Paredes",
      "Luka Kovačević",
      "Mariana Quispe",
      "Sanne Visser",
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
