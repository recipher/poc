import { memoryPublisher } from "@poc/events/server";
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData } from "./workers.server.ts";

// Paging adds Workers, so it gets its own database.
const db = await testDb<DB>();

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
  roles: ["administrator"],
};
const data = createWorkerData(db, user, memoryPublisher());

/** Adds a Worker with `role`, named `name`, returning its id. */
async function add(role: string, name: string) {
  const input: WorkerInput = {
    name,
    role,
    location: "York",
    status: "Active",
    country: "GB",
    email: `${crypto.randomUUID()}@example.com`,
    startDate: "2026-02-02",
    accountId: null,
  };
  const added = await data.addWorker(input);
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

const names = (workers: { name: string }[]) =>
  workers.map((worker) => worker.name);

describe("paging Worker's list", () => {
  it("shows 10 Workers to a page, by name, with the page and how many", async () => {
    const first = await data.searchWorkers("", { page: 1 });
    expect(first.page).toBe(1);
    expect(first.pages).toBe(5);
    expect(names(first.workers)).toEqual([
      "Aigerim Seitkali",
      "Aminata Diop",
      "Andrés Paredes",
      "Anna Molisa",
      "Bikash Shrestha",
      "Brice Ngono",
      "Camille Lefèvre",
      "Carolina Peña",
      "Catalina Muñoz",
      "Esther Maetala",
    ]);

    const last = await data.searchWorkers("", { page: 5 });
    expect(last.page).toBe(5);
    expect(names(last.workers).slice(-3)).toEqual([
      "Thomas Dubois",
      "Valentina Rodríguez",
      "Youssef Mansour",
    ]);
    expect(last.workers).toHaveLength(8);
  });

  it("starts at page 1, and shows the last page for one past the end", async () => {
    expect((await data.searchWorkers("")).page).toBe(1);
    const past = await data.searchWorkers("", { page: 9 });
    expect(past.page).toBe(5);
    expect(past.workers).toHaveLength(8);
  });

  it("has one page when nothing matches", async () => {
    expect(await data.searchWorkers("zzz", { page: 3 })).toEqual({
      workers: [],
      page: 1,
      pages: 1,
    });
  });

  it("has one page for exactly 10 matches, and two for 11", async () => {
    for (let i = 0; i < 10; i++) await add("Steeplejack", `Steeple ${i}`);

    const ten = await data.searchWorkers("steeplejack", { page: 2 });
    expect(ten.page).toBe(1);
    expect(ten.pages).toBe(1);
    expect(ten.workers).toHaveLength(10);

    await add("Steeplejack", "Steeple 10");

    const eleven = await data.searchWorkers("steeplejack", { page: 2 });
    expect(eleven.page).toBe(2);
    expect(eleven.pages).toBe(2);
    expect(names(eleven.workers)).toEqual(["Steeple 9"]);
  });

  it("pages Workers of the same name in id order", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i++)
      ids.push(await add("Chimney sweep", "Kim Lee"));

    const first = await data.searchWorkers("chimney", { page: 1 });
    const second = await data.searchWorkers("chimney", { page: 2 });
    expect([...first.workers, ...second.workers].map(({ id }) => id)).toEqual(
      [...ids].sort(),
    );
  });

  it("pages Archived Workers apart from the rest", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push(await add("Thatcher", `Thatch ${i}`));
    for (const id of ids.slice(0, 11)) await data.archiveWorker(id);

    const archived = await data.searchWorkers("thatch", {
      archived: true,
      page: 2,
    });
    expect(archived.pages).toBe(2);
    expect(names(archived.workers)).toEqual(["Thatch 9"]);
    expect(archived.workers.every((worker) => worker.archived)).toBe(true);

    const inUse = await data.searchWorkers("thatch", { page: 2 });
    expect(inUse).toMatchObject({ page: 1, pages: 1 });
    expect(names(inUse.workers)).toEqual(["Thatch 11"]);
  });
});
