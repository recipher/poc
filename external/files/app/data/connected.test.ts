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
import type { CounterpartyType } from "../lib/transfers.ts";
import {
  connectedTo,
  connectionProblem,
  withoutLegalEntity,
} from "./connected.server.ts";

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

/** Why nothing new may pass between the two, if it mayn't. */
const problem = (name: string, type: CounterpartyType, id: string) =>
  connectionProblem(
    db,
    { legalEntityId: legalEntity(name) },
    {
      type,
      id,
    },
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
    const connected = (type: "worker" | "account" | "payroll_provider") => {
      const names = {
        worker: id(seededWorkers, "Hannah Price"),
        account: id(seededAccounts, "Cobalt Facilities"),
        payroll_provider: id(seededPayrollProviders, "Lohnwerk GmbH"),
      };
      return problem("Acme Construction Ltd", type, names[type]);
    };

    expect(await connected("worker")).toBe("notConnected");
    expect(await connected("account")).toBe("notConnected");
    expect(await connected("payroll_provider")).toBe("notConnected");
    const oliver = id(seededWorkers, "Oliver Bennett");
    expect(
      await problem("Acme Construction Ltd", "worker", oliver),
    ).toBeUndefined();
    // The right id, as another kind of Counterparty.
    expect(await problem("Acme Construction Ltd", "account", oliver)).toBe(
      "notConnected",
    );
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
    const aoife = id(seededWorkers, "Aoife Byrne");
    expect(await problem(ireland, "worker", aoife)).toBe(
      "counterpartyArchived",
    );

    await owner
      .updateTable("legalEntityCopies")
      .set({ archived: true })
      .where("legalName", "=", ireland)
      .execute();
    expect(await namesFor(ireland)).toEqual([]);
    expect(
      await problem(
        ireland,
        "account",
        id(seededAccounts, "Acme Construction"),
      ),
    ).toBe("legalEntityArchived");
  });

  it("tells each apart by its email, Account and Country", async () => {
    const found = await connectedTo(db, legalEntity("Recipher B.V."));

    expect(found).toEqual([
      expect.objectContaining({
        type: "account",
        name: "Acme Construction",
        email: "priyashah@recipher.co.uk",
        account: null,
        country: "GB",
      }),
      expect.objectContaining({
        type: "payroll_provider",
        name: "Recipher Payroll NL",
        email: null,
        account: null,
        country: "NL",
      }),
      expect.objectContaining({
        type: "worker",
        name: "Sanne Visser",
        email: "sannevisser@recipher.co.uk",
        account: "Acme Construction",
        country: "NL",
      }),
    ]);
  });
});

describe("who is Connected to no Legal Entity", () => {
  const names = async () =>
    (await withoutLegalEntity(db)).map(({ type, name }) => `${type}: ${name}`);

  it("is each Worker in no Pay group, and each Account with neither its own nor an EOR worker", async () => {
    expect(await names()).toEqual([
      "account: Cobalt Facilities",
      "worker: Hannah Price",
      "worker: Lotte Peeters",
    ]);
  });

  it("never includes a Worker whose Legal Entity is Archived, or not yet known", async () => {
    await owner
      .updateTable("legalEntityCopies")
      .set({ archived: true })
      .where("legalName", "=", "Recipher B.V.")
      .execute();
    await owner
      .updateTable("workerCopies")
      .set({ payGroupId: "not here yet" })
      .where("name", "=", "Callum Reid")
      .execute();

    expect(await names()).not.toContain("worker: Sanne Visser");
    expect(await names()).not.toContain("worker: Callum Reid");
  });

  it("never includes an Archived one", async () => {
    await owner
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("name", "=", "Cobalt Facilities")
      .execute();

    expect(await names()).not.toContain("account: Cobalt Facilities");
  });
});
