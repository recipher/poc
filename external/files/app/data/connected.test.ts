// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { describe, expect, it } from "vitest";

import {
  seededAccounts,
  seededLegalEntities,
  seededPayrollProviders,
  seededWorkers,
} from "../../db/seeded-copies.ts";
import type { DB } from "../../db/types.ts";
import { connectedTo, isConnected } from "./connected.server.ts";

// As the seed leaves it: a Counterparty of each kind, Connected and not.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const legalEntity = (name: string) =>
  seededLegalEntities.find(({ legalName }) => legalName === name)!.id;
const id = (records: readonly { id: string; name: string }[], name: string) =>
  records.find((each) => each.name === name)!.id;

const namesFor = async (name: string) =>
  (await connectedTo(db, legalEntity(name))).map(
    ({ type, name }) => `${type}: ${name}`,
  );

describe("who is Connected to a Legal Entity", () => {
  it("is its Account, the providers it and its Pay groups name, and the Workers in them", async () => {
    expect(await namesFor("Acme Construction Ltd")).toEqual([
      "account: Acme Construction",
      "payroll_provider: Northgate Payroll Services",
      "worker: Oliver Bennett",
      "payroll_provider: Recipher Payroll",
    ]);
  });

  it("is each EOR worker's Account, for an Internal one", async () => {
    expect(await namesFor("Recipher Ltd")).toEqual([
      "account: Brightside Homes",
      "worker: Callum Reid",
      "payroll_provider: Northgate Payroll Services",
      "payroll_provider: Recipher Payroll",
    ]);
  });

  it("is nobody else", async () => {
    const acme = legalEntity("Acme Construction Ltd");
    const connected = (type: "worker" | "account" | "payroll_provider") => {
      const names = {
        worker: id(seededWorkers, "Hannah Price"),
        account: id(seededAccounts, "Cobalt Facilities"),
        payroll_provider: id(seededPayrollProviders, "Lohnwerk GmbH"),
      };
      return isConnected(db, acme, { type, id: names[type] });
    };

    expect(await connected("worker")).toBe(false);
    expect(await connected("account")).toBe(false);
    expect(await connected("payroll_provider")).toBe(false);
    expect(
      await isConnected(db, acme, {
        type: "worker",
        id: id(seededWorkers, "Oliver Bennett"),
      }),
    ).toBe(true);
    // The right id, as another kind of Counterparty.
    expect(
      await isConnected(db, acme, {
        type: "account",
        id: id(seededWorkers, "Oliver Bennett"),
      }),
    ).toBe(false);
  });

  it("is nobody Archived, and nobody at all once the Legal Entity is", async () => {
    const ireland = "Acme Construction Ireland Ltd";
    await owner
      .updateTable("workerCopies")
      .set({ archived: true })
      .where("name", "=", "Aoife Byrne")
      .execute();
    expect(await namesFor(ireland)).toEqual([
      "account: Acme Construction",
      "payroll_provider: Liffey Payroll Bureau",
    ]);

    await owner
      .updateTable("legalEntityCopies")
      .set({ archived: true })
      .where("legalName", "=", ireland)
      .execute();
    expect(await namesFor(ireland)).toEqual([]);
  });
});
