// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { beforeEach, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { daysAfter, ukDateOf } from "../lib/file-kinds.ts";
import { available } from "../test/checked.ts";
import {
  administratorIn,
  asked,
  counterparty,
  filesDataOf,
  legalEntityId,
  memberGrants,
  oliver,
  ownGrants,
  person,
  sent,
} from "../test/data.ts";
import { testStorage } from "../test/storage.ts";
import type { FilesData } from "./files.server.ts";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const storage = await testStorage();
const member = filesDataOf(db, storage);
const administrator = filesDataOf(db, storage, {
  grants: administratorGrants(),
});
const as = (name: string) =>
  filesDataOf(db, storage, { user: person(name), grants: ownGrants(name) });
const worker = as("Oliver Bennett");
const fromOliver = {
  from: counterparty("Oliver Bennett"),
  legalEntityId: legalEntityId("Acme Construction Ltd"),
};
const today = ukDateOf(new Date());

beforeEach(async () => {
  for (const table of [
    "downloads",
    "transferOpeners",
    "transferFiles",
    "transfers",
    "fileRequests",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
});

/** The titles in each group that has any. */
async function toDo(files: FilesData) {
  const groups = Object.entries(await files.readToDo());
  return Object.fromEntries(
    groups.flatMap(([group, { entries }]) =>
      entries.length > 0 ? [[group, entries.map(({ title }) => title)]] : [],
    ),
  );
}

const expires = (id: string, inDays: number) =>
  db
    .updateTable("transfers")
    .set({ expiresOn: daysAfter(today, inDays) })
    .where("id", "=", id)
    .execute();

const request = {
  ...oliver,
  kinds: ["other" as const],
  dueOn: null,
};

it("has new files until one of the team downloads them", async () => {
  const { files } = await available(db, storage, {
    as: worker,
    recipient: fromOliver,
    title: "Hours",
  });
  // Nobody on our side may know of one that's Checking.
  await sent(worker, { recipient: fromOliver, title: "Checking" });
  expect(await toDo(member)).toEqual({ newFiles: ["Hours"] });

  await member.download(
    { fileId: files["payslip.pdf"]!, side: "operations_team" },
    { networkAddress: null, browser: null },
  );

  expect(await toDo(member)).toEqual({});
});

it("no longer has new files past their last day", async () => {
  const { id } = await available(db, storage, {
    as: worker,
    recipient: fromOliver,
    title: "Hours",
  });
  await expires(id, 0);
  expect(await toDo(member)).toEqual({ newFiles: ["Hours"] });
  await expires(id, -1);
  expect(await toDo(member)).toEqual({});
});

it("has File requests that are overdue, or answered by what has arrived", async () => {
  await asked(member, { ...request, title: "Neither" });
  const overdue = await asked(member, { ...request, title: "Overdue" });
  await db
    .updateTable("fileRequests")
    .set({ dueOn: daysAfter(today, -1) })
    .where("id", "=", overdue)
    .execute();
  const answered = await asked(member, { ...request, title: "Answered" });
  const answer = { recipient: { fileRequestId: answered }, title: "Here" };
  await sent(worker, answer);
  expect(await toDo(member)).toEqual({ fileRequests: ["Overdue"] });

  await available(db, storage, { as: worker, ...answer });
  expect(await toDo(member)).toEqual({
    fileRequests: ["Overdue", "Answered"],
    newFiles: ["Here"],
  });

  for (const id of [overdue, answered]) {
    await member.closeFileRequest(id, "completed");
  }
  expect(await toDo(member)).toEqual({ newFiles: ["Here"] });
});

it("has what we sent that expires within 7 days, uncollected", async () => {
  const soon = await available(db, storage, { title: "Soon" });
  const later = await available(db, storage, { title: "Later" });
  const collected = await available(db, storage, { title: "Collected" });
  await expires(soon.id, 7);
  await expires(later.id, 8);
  await expires(collected.id, 7);
  await worker.download(
    { fileId: collected.files["payslip.pdf"]!, side: "counterparty" },
    { networkAddress: null, browser: null },
  );

  expect(await toDo(member)).toEqual({ expiring: ["Soon"] });
});

it("has only what needs a team for an Administrator in none", async () => {
  await available(db, storage, { as: worker, recipient: fromOliver });
  await asked(member, { ...request, title: "Overdue" });
  await db.updateTable("fileRequests").set({ dueOn: "2026-01-01" }).execute();
  const hannah = as("Hannah Price");
  const waiting = await sent(hannah, {
    title: "Waiting",
    recipient: { from: counterparty("Hannah Price"), legalEntityId: null },
  });

  expect(await toDo(administrator)).toEqual({ needTeam: ["Waiting"] });
  expect(await toDo(member)).not.toHaveProperty("needTeam");
  // One who's in a team has its work too.
  expect(
    await toDo(
      filesDataOf(db, storage, { grants: administratorIn("UK Payroll Team") }),
    ),
  ).toEqual({
    needTeam: ["Waiting"],
    newFiles: ["November payslip"],
    fileRequests: ["Overdue"],
  });

  await hannah.recall(waiting, {
    side: "counterparty",
    reason: "wrong_file",
    note: "",
  });
  expect(await toDo(administrator)).toEqual({});
});

it("has nothing of another team's", async () => {
  await available(db, storage, { as: worker, recipient: fromOliver });

  expect(
    await toDo(
      filesDataOf(db, storage, {
        grants: memberGrants("Portugal Payroll Team"),
      }),
    ),
  ).toEqual({});
});

it("pages each group on its own", async () => {
  for (let i = 0; i < 11; i++) {
    await asked(member, { ...request, title: `No. ${i}` });
  }
  await db.updateTable("fileRequests").set({ dueOn: "2026-01-01" }).execute();

  expect(await member.readToDo({ fileRequests: 2 })).toMatchObject({
    fileRequests: { found: 11, page: 2, pages: 2, entries: [{}] },
    newFiles: { page: 1 },
  });
});
