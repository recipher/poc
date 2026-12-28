// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { FgaUnavailable } from "@poc/fga";
import { administratorGrants } from "@poc/fga/testing";
import { expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { available } from "../test/checked.ts";
import {
  asked,
  counterparty,
  filesDataOf,
  legalEntityId,
  memberGrants,
  ownGrants,
  person,
  sent,
  teamId,
} from "../test/data.ts";
import { testStorage } from "../test/storage.ts";

const db = await testDb<DB>();
const storage = await testStorage();
const member = filesDataOf(db, storage);
const administrator = filesDataOf(db, storage, {
  grants: administratorGrants(),
});
const acme = legalEntityId("Acme Construction Ltd");
const as = (name: string) =>
  filesDataOf(db, storage, { user: person(name), grants: ownGrants(name) });

it("has everything exchanged with it alone, newest first, and who can open it", async () => {
  const oliver = counterparty("Oliver Bennett");
  await sent(member, { title: "Sent" });
  await asked(member, {
    legalEntityId: acme,
    counterparty: oliver,
    title: "Asked",
    kinds: ["other"],
    dueOn: null,
  });
  const secret = await available(db, storage, {
    as: as("Oliver Bennett"),
    recipient: { from: oliver, legalEntityId: acme },
    title: "Secret",
  });
  await as("Oliver Bennett").recall(secret.id, {
    side: "counterparty",
    reason: "wrong_file",
    note: "",
  });
  await sent(member, {
    title: "Someone else's",
    recipient: {
      legalEntityId: acme,
      counterparty: counterparty("Acme Construction"),
    },
  });

  const page = (await member.readCounterparty(oliver))!;

  expect(page).toMatchObject({
    counterparty: { name: "Oliver Bennett", account: "Acme Construction" },
    openers: [{ email: "oliverbennett@recipher.co.uk", role: "Worker" }],
    exchanged: { found: 3 },
    newWith: [
      {
        name: "Acme Construction Ltd",
        recipient: { legalEntityId: acme, counterparty: oliver },
      },
    ],
  });
  expect(page.exchanged.entries.map(({ title }) => title)).toEqual([
    null,
    "Asked",
    "Sent",
  ]);
  expect(JSON.stringify(page)).not.toContain("Secret");
  // An Administrator in no team may start nothing.
  expect(await administrator.readCounterparty(oliver)).toMatchObject({
    newWith: [],
    exchanged: { entries: [{ title: "Secret" }, {}, {}] },
  });
});

it("says when nobody there can open files", async () => {
  // Seeded, a File request of it.
  const northgate = counterparty("Northgate Payroll Services");
  const files = filesDataOf(db, storage, {
    openers: { [`payroll_provider:${northgate.id}`]: [] },
  });

  expect(await files.readCounterparty(northgate)).toMatchObject({
    openers: [],
  });
});

it("isn't there for anyone who may see nothing exchanged with it", async () => {
  // Checking, so only an Administrator may know of it.
  const joao = counterparty("João Ferreira");
  await sent(as("João Ferreira"), {
    recipient: {
      from: joao,
      legalEntityId: legalEntityId("Harbour Property Group Portugal, Lda."),
    },
  });

  const portugal = filesDataOf(db, storage, {
    grants: memberGrants("Portugal Payroll Team"),
  });
  expect(await portugal.readCounterparty(joao)).toBeUndefined();
  expect(await member.readCounterparty(joao)).toBeUndefined();
  expect(await administrator.readCounterparty(joao)).toMatchObject({
    exchanged: { found: 1 },
  });
  expect(
    await administrator.readCounterparty(counterparty("Sanne Visser")),
  ).toBeUndefined();
});

it("starts something new as a team, with one who has no Legal Entity", async () => {
  const hannah = counterparty("Hannah Price");
  await sent(member, {
    recipient: {
      operationsTeamId: teamId("UK Payroll Team"),
      counterparty: hannah,
    },
  });

  expect(await member.readCounterparty(hannah)).toMatchObject({
    newWith: [
      {
        name: "UK Payroll Team",
        recipient: {
          operationsTeamId: teamId("UK Payroll Team"),
          counterparty: hannah,
        },
      },
    ],
  });
});

it("starts nothing new with one that's Archived", async () => {
  const callum = counterparty("Callum Reid");
  await db
    .updateTable("workerCopies")
    .set({ archived: true })
    .where("id", "=", callum.id)
    .execute();

  // Seeded, a File request of him.
  expect(await member.readCounterparty(callum)).toMatchObject({
    counterparty: { archived: true },
    newWith: [],
  });
});

it("never refuses because FGA didn't answer", async () => {
  await expect(
    filesDataOf(db, storage, { unavailable: true }).readCounterparty(
      counterparty("Oliver Bennett"),
    ),
  ).rejects.toThrow(FgaUnavailable);
});
