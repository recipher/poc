import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import { workers as seeded } from "../../db/seed.ts";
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
      name: "Alice Chen",
      role: "Site supervisor",
      status: "Active",
      location: "London",
      email: "alice.chen@example.com",
      startDate: "2021-03-15",
    });
  });

  it("finds nothing for an unknown or missing id", async () => {
    expect(await data.findWorker("01KH00000000000000000000AA")).toBeUndefined();
    expect(await data.findWorker("nope")).toBeUndefined();
    expect(await data.findWorker(undefined)).toBeUndefined();
  });

  it("lists every Worker by name for a blank query", async () => {
    const everyone = names(seeded).sort();

    expect(names(await data.searchWorkers(""))).toEqual(everyone);
    expect(names(await data.searchWorkers("  "))).toEqual(everyone);
  });

  it("searches names and roles for a substring, ignoring case", async () => {
    expect(names(await data.searchWorkers("CHEN"))).toEqual(["Alice Chen"]);
    expect(names(await data.searchWorkers("plumb"))).toEqual([
      "Chloe Martin",
      "Hamza Ali",
    ]);
    // "Electrician" twice, and "Evans".
    expect(names(await data.searchWorkers("an"))).toEqual([
      "Ben Okafor",
      "Dev Patel",
      "Jack Evans",
    ]);
  });

  it("lists nothing when nothing matches", async () => {
    expect(await data.searchWorkers("zzz")).toEqual([]);
    expect(await data.searchWorkers("%")).toEqual([]);
  });
});
