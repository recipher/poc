import { memoryPublisher } from "@poc/events/server";
import { fakeAsker, fakeWriter } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import type { WorkerInput } from "./worker-input.server.ts";
import { createWorkerData } from "./workers.server.ts";

const db = await testDb<DB>();

const author = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};
const data = createWorkerData(db, author, memoryPublisher(), fakeWriter());

/** `searchWorkers` of every Worker, as an Administrator sees them. */
const searchAll = (
  query: string,
  options: Omit<Parameters<typeof data.searchWorkers>[1], "visible"> = {},
) => data.searchWorkers(query, { visible: "all", ...options });

/** The Workers on the page `searchAll` shows. */
const listed = async (...args: Parameters<typeof searchAll>) =>
  (await searchAll(...args)).workers;

const names = (workers: { name: string }[]) =>
  workers.map((worker) => worker.name);

/** Adds a Worker with `role`, named `name`, returning its id. */
async function add(role: string, name: string) {
  const input: WorkerInput = {
    name,
    role,
    location: "York",
    status: "Active",
    country: "GB",
    region: null,
    email: `${crypto.randomUUID()}@example.com`,
    startDate: "2026-02-02",
    accountId: null,
  };
  const added = await data.addWorker(input);
  if (!added.ok) throw new Error(added.failure);
  return added.value.id;
}

describe("Worker's data", () => {
  it("finds a Worker by id, with today's fields, its Account, its Pay group, not Misassigned, and no audit columns", async () => {
    expect(await data.findWorker("01KE5Q8600QHD3G5NVDNREMKPT")).toEqual({
      id: "01KE5Q8600QHD3G5NVDNREMKPT",
      name: "Sanne Visser",
      role: "Site supervisor",
      status: "Active",
      location: "Utrecht",
      country: "NL",
      region: "NL-UT",
      email: "sannevisser@recipher.co.uk",
      startDate: "2021-03-15",
      serviceDate: null,
      leavingDate: null,
      accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
      payGroupId: null,
      archived: false,
      account: {
        id: "01KH2DJ200SHCYE5YWRWCEN6CD",
        name: "Acme Construction",
        country: "GB",
        archived: false,
      },
      payGroup: null,
      misassigned: [],
      employerOfRecord: null,
    });
  });

  it("finds a Worker as a User sees it, with what they may do from the BatchCheck that asks can_view, and whether they may view its Account", async () => {
    const sanne = "01KE5Q8600QHD3G5NVDNREMKPT";
    const asker = fakeAsker({
      [`worker:${sanne}`]: ["can_view", "can_edit"],
      "account:01KH2DJ200SHCYE5YWRWCEN6CD": ["can_view"],
    });
    const can = vi.spyOn(asker, "can");
    const check = vi.spyOn(asker, "check");
    const viewed = await data.findWorkerAs(asker, sanne, [
      "can_edit",
      "can_archive",
    ]);
    expect(viewed).toEqual({
      ...(await data.findWorker(sanne)),
      may: { can_edit: true, can_archive: false },
      accountViewable: true,
      payGroupViewable: false,
    });
    expect(can).toHaveBeenCalledOnce();
    expect(check).not.toHaveBeenCalled();
  });

  it("finds nothing as a User who may not view the Worker, as for one there's none of", async () => {
    const asker = fakeAsker({
      "worker:01KH00000000000000000000AA": ["can_view"],
    });
    expect(
      await data.findWorkerAs(asker, "01KE5Q8600QHD3G5NVDNREMKPT", [
        "can_edit",
      ]),
    ).toBeUndefined();
    expect(
      await data.findWorkerAs(asker, "01KH00000000000000000000AA"),
    ).toBeUndefined();
  });

  it("finds nothing for an unknown or missing id", async () => {
    expect(await data.findWorker("01KH00000000000000000000AA")).toBeUndefined();
    expect(await data.findWorker("nope")).toBeUndefined();
    expect(await data.findWorker(undefined)).toBeUndefined();
  });

  it("lists every Worker by name, 10 to a page, for a blank query", async () => {
    for (const query of ["", "  "]) {
      // 65 Workers in use: 7 pages, the last holding 5.
      const first = await searchAll(query);
      expect(first.pages).toBe(7);
      expect(names(first.workers).slice(0, 4)).toEqual([
        "Aigerim Seitkali",
        "Aminata Diop",
        "Andrés Paredes",
        "Anna Molisa",
      ]);
      const last = names(await listed(query, { page: 7 }));
      expect(last).toHaveLength(5);
      expect(last.slice(-3)).toEqual([
        "Thomas Dubois",
        "Valentina Rodríguez",
        "Youssef Mansour",
      ]);
    }
  });

  it("searches names and roles for a substring, ignoring case", async () => {
    expect(names(await listed("VISSER"))).toEqual(["Sanne Visser"]);
    expect(names(await listed("plumb"))).toEqual([
      "Anna Molisa",
      "Brice Ngono",
      "Callum Reid",
      "Esther Maetala",
      "Gabriela Andrade",
      "Íñigo Fernández",
      "Lotte Peeters",
      "Moussa Ndiaye",
      "Sofía Morales",
    ]);
    // No role holds "mo": Molisa, Moussa, Almonte, Morales and Moyo.
    expect(names(await listed("mo"))).toEqual([
      "Anna Molisa",
      "Moussa Ndiaye",
      "Rafael Almonte",
      "Sofía Morales",
      "Tendai Moyo",
    ]);
  });

  it("doesn't search cities or countries", async () => {
    expect(await listed("Utrecht")).toEqual([]);
    expect(await listed("NL")).toEqual([]);
  });

  it("lists nothing when nothing matches", async () => {
    expect(await listed("zzz")).toEqual([]);
    expect(await listed("%")).toEqual([]);
  });
});

// Paging adds Workers, so it runs after the cases that count the seeded ones.
describe("paging Worker's list", () => {
  it("shows 10 Workers to a page, by name, with the page and how many", async () => {
    const first = await searchAll("", { page: 1 });
    expect(first.page).toBe(1);
    expect(first.pages).toBe(7);
    expect(names(first.workers)).toEqual([
      "Aigerim Seitkali",
      "Aminata Diop",
      "Andrés Paredes",
      "Anna Molisa",
      "Aoife Byrne",
      "Ashley Nguyen",
      "Bikash Shrestha",
      "Brice Ngono",
      "Callum Reid",
      "Camille Lefèvre",
    ]);

    const last = await searchAll("", { page: 7 });
    expect(last.page).toBe(7);
    expect(names(last.workers).slice(-3)).toEqual([
      "Thomas Dubois",
      "Valentina Rodríguez",
      "Youssef Mansour",
    ]);
    expect(last.workers).toHaveLength(5);
  });

  it("starts at page 1, and shows the last page for one past the end", async () => {
    expect((await searchAll("")).page).toBe(1);
    const past = await searchAll("", { page: 9 });
    expect(past.page).toBe(7);
    expect(past.workers).toHaveLength(5);
  });

  it("has one page, and a total of none, when nothing matches", async () => {
    expect(await searchAll("zzz", { page: 3 })).toEqual({
      workers: [],
      page: 1,
      pages: 1,
      total: 0,
    });
  });

  it("has one page for exactly 10 matches, and two for 11", async () => {
    for (let i = 0; i < 10; i++) await add("Steeplejack", `Steeple ${i}`);

    const ten = await searchAll("steeplejack", { page: 2 });
    expect(ten.page).toBe(1);
    expect(ten.pages).toBe(1);
    expect(ten.workers).toHaveLength(10);

    await add("Steeplejack", "Steeple 10");

    const eleven = await searchAll("steeplejack", { page: 2 });
    expect(eleven.page).toBe(2);
    expect(eleven.pages).toBe(2);
    expect(names(eleven.workers)).toEqual(["Steeple 9"]);
  });

  it("pages Workers of the same name in id order", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i++)
      ids.push(await add("Chimney sweep", "Kim Lee"));

    const first = await searchAll("chimney", { page: 1 });
    const second = await searchAll("chimney", { page: 2 });
    expect([...first.workers, ...second.workers].map(({ id }) => id)).toEqual(
      [...ids].sort(),
    );
  });

  it("pages Archived Workers apart from the rest", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push(await add("Thatcher", `Thatch ${i}`));
    for (const id of ids.slice(0, 11)) await data.archiveWorker(id);

    const archived = await searchAll("thatch", {
      archived: true,
      page: 2,
    });
    expect(archived.pages).toBe(2);
    expect(names(archived.workers)).toEqual(["Thatch 9"]);
    expect(archived.workers.every((worker) => worker.archived)).toBe(true);

    const inUse = await searchAll("thatch", { page: 2 });
    expect(inUse).toMatchObject({ page: 1, pages: 1 });
    expect(names(inUse.workers)).toEqual(["Thatch 11"]);
  });
});
