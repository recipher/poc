// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { beforeAll, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { ToUs } from "../lib/sending.ts";
import { available } from "../test/checked.ts";
import {
  counterparty,
  filesDataOf,
  legalEntityId,
  memberGrants,
  ownGrants,
  person,
  sent,
  teamId,
} from "../test/data.ts";
import { declared, testStorage } from "../test/storage.ts";

const db = await testDb<DB>();
const storage = await testStorage();

/** Files as one of `name`'s own people. */
const as = (...names: string[]) =>
  filesDataOf(db, storage, {
    user: person("Sam"),
    grants: ownGrants(...names),
  });

const from = (name: string, legalEntity: string | null): ToUs => ({
  from: counterparty(name),
  legalEntityId: legalEntity && legalEntityId(legalEntity),
});

/** Whether Send and a link for an upload each answer `failure`. */
async function refuses(ends: ToUs, failure: string, files = as()) {
  expect(
    await files.signUpload({
      ...ends,
      file: { name: "a.pdf", ...declared("a") },
    }),
  ).toEqual({ ok: false, failure });
  expect(
    await files.send({
      ...ends,
      title: "Refused",
      message: "",
      files: [{ name: "a.pdf", kind: "other", receipt: "none" }],
    }),
  ).toEqual({ ok: false, failure });
}

describe("what they may send about", () => {
  const offered = async (name: string) =>
    (await as(name).listToUsChoices()).map(({ legalEntities, refusal }) => ({
      legalEntities: legalEntities.map(({ name }) => name),
      refusal,
    }))[0];

  it.each([
    ["Oliver Bennett", ["Acme Construction Ltd"]],
    // An EOR worker, and an Account with one in an Internal Legal Entity.
    ["Callum Reid", ["Recipher Ltd"]],
    ["Brightside Homes", ["Brightside Homes, Inc.", "Recipher Ltd"]],
    [
      "Northgate Payroll Services",
      [
        "Acme Construction Ltd",
        "Acme Construction (Scotland) Ltd",
        "Recipher Ltd",
      ],
    ],
    // Connected to none, so it's about none.
    ["Hannah Price", []],
    ["Cobalt Facilities", []],
  ])("for %s", async (name, legalEntities) => {
    expect(await offered(name)).toEqual({ legalEntities, refusal: null });
  });

  it("is nothing for a Payroll provider that runs none", async () => {
    expect(await offered("Lohnwerk GmbH")).toEqual({
      legalEntities: [],
      refusal: "senderNotConnected",
    });
  });

  it("names the team it would go to, and no other's", async () => {
    const [choice] = await as("Oliver Bennett").listToUsChoices();

    expect(choice).toEqual({
      counterparty: {
        ...counterparty("Oliver Bennett"),
        name: "Oliver Bennett",
        archived: false,
      },
      legalEntities: [
        {
          id: legalEntityId("Acme Construction Ltd"),
          name: "Acme Construction Ltd",
          operationsTeam: "UK Payroll Team",
        },
      ],
      refusal: null,
    });
  });
});

describe("sending", () => {
  it.each([
    ["Oliver Bennett", "Acme Construction Ltd"],
    ["Acme Construction", "Acme Construction Ireland Ltd"],
    ["Northgate Payroll Services", "Recipher Ltd"],
  ])("reaches the Legal Entity's team, from %s", async (name, legalEntity) => {
    const { id } = await available(db, storage, {
      as: as(name),
      recipient: from(name, legalEntity),
      // Which our staff can't send a Worker, but a Worker may send us.
      holding: { "hours.csv": "payroll_input" },
      message: "As asked",
    });

    expect(await filesDataOf(db, storage).readTransfer(id)).toMatchObject({
      direction: "in",
      counterparty: { name },
      legalEntity: { name: legalEntity },
      operationsTeam: { name: "UK Payroll Team" },
      sentBy: person("Sam"),
      message: "As asked",
      opens: true,
      teamChoices: null,
    });
  });

  it("is for one of their own Counterparties alone", async () => {
    // An Account's people aren't its Workers.
    await refuses(
      from("Oliver Bennett", "Acme Construction Ltd"),
      "notOnSide",
      as("Acme Construction"),
    );
    // Nor is our staff anyone's.
    await refuses(
      from("Oliver Bennett", "Acme Construction Ltd"),
      "notOnSide",
      filesDataOf(db, storage),
    );
  });

  it("is about a Legal Entity they're Connected to, chosen if they have one", async () => {
    await refuses(
      from("Oliver Bennett", "Recipher Ltd"),
      "senderNotConnected",
      as("Oliver Bennett"),
    );
    await refuses(
      from("Oliver Bennett", null),
      "legalEntityNeeded",
      as("Oliver Bennett"),
    );
    await refuses(
      from("Lohnwerk GmbH", null),
      "senderNotConnected",
      as("Lohnwerk GmbH"),
    );
  });
});

describe("a Legal Entity that changes team", () => {
  it("takes what was sent about it along, and shows them the new team's name", async () => {
    const { id } = await available(db, storage, {
      as: as("Evergreen Maintenance"),
      recipient: from("Evergreen Maintenance", "Evergreen Maintenance K.K."),
    });
    const portugal = filesDataOf(db, storage, {
      grants: memberGrants("Portugal Payroll Team"),
    });
    expect(await portugal.readTransfer(id)).toBeUndefined();

    await db
      .updateTable("legalEntityCopies")
      .set({ operationsTeamId: teamId("Portugal Payroll Team") })
      .where("id", "=", legalEntityId("Evergreen Maintenance K.K."))
      .execute();

    expect(await portugal.readTransfer(id)).toMatchObject({ opens: true });
    expect(await filesDataOf(db, storage).readTransfer(id)).toBeUndefined();
    const { transfers } = await as("Evergreen Maintenance").listOwnTransfers(
      "in",
    );
    expect(transfers).toMatchObject([
      { id, operationsTeam: "Portugal Payroll Team" },
    ]);
  });
});

describe("what's Archived, or no longer run", () => {
  const kept = async (name: string) =>
    (await as(name).listOwnTransfers("in")).transfers.length;

  beforeAll(async () => {
    for (const [name, legalEntity] of [
      ["Harbour Property Group", "Harbour Property Group Ltda."],
      ["João Ferreira", "Harbour Property Group Portugal, Lda."],
      ["Granite & Co", "Granite & Co Pty Ltd"],
      ["Liffey Payroll Bureau", "Acme Construction Ireland Ltd"],
    ] as const) {
      await sent(as(name), { recipient: from(name, legalEntity) });
    }
  });

  it("keeps an Archived Counterparty's, and takes nothing new", async () => {
    await db
      .updateTable("accountCopies")
      .set({ archived: true })
      .where("id", "=", counterparty("Granite & Co").id)
      .execute();

    expect(await kept("Granite & Co")).toBe(1);
    expect(await as("Granite & Co").listToUsChoices()).toMatchObject([
      { legalEntities: [], refusal: "senderArchived" },
    ]);
    await refuses(
      from("Granite & Co", "Granite & Co Pty Ltd"),
      "senderArchived",
      as("Granite & Co"),
    );
  });

  it("keeps an Archived Legal Entity's, and takes nothing new about it", async () => {
    await db
      .updateTable("legalEntityCopies")
      .set({ archived: true })
      .where("id", "=", legalEntityId("Harbour Property Group Portugal, Lda."))
      .execute();

    expect(await kept("João Ferreira")).toBe(1);
    // Their only one: no team stands in for it.
    expect(await as("João Ferreira").listToUsChoices()).toMatchObject([
      { legalEntities: [], refusal: "legalEntityArchived" },
    ]);
    await refuses(
      from("João Ferreira", "Harbour Property Group Portugal, Lda."),
      "legalEntityArchived",
      as("João Ferreira"),
    );
    // The Account has another.
    expect(await as("Harbour Property Group").listToUsChoices()).toMatchObject([
      {
        legalEntities: [{ name: "Harbour Property Group Ltda." }],
        refusal: null,
      },
    ]);
  });

  it("keeps a provider's that no longer runs its payroll, and takes nothing new about it", async () => {
    await db
      .updateTable("legalEntityCopies")
      .set({ payrollProviderId: null })
      .where("id", "=", legalEntityId("Acme Construction Ireland Ltd"))
      .execute();

    expect(await kept("Liffey Payroll Bureau")).toBe(1);
    await refuses(
      from("Liffey Payroll Bureau", "Acme Construction Ireland Ltd"),
      "senderNotConnected",
      as("Liffey Payroll Bureau"),
    );
  });
});
