// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants, type Grants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { seededLegalEntities } from "../../db/seeded-copies.ts";
import type { DB } from "../../db/types.ts";
import { daysAfter, ukDateOf } from "../lib/file-kinds.ts";
import { available, end } from "../test/checked.ts";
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

const as = (name: string, grants: Grants) =>
  filesDataOf(db, storage, { user: person(name), grants });
const olivia = filesDataOf(db, storage);
const noah = as("Noah", memberGrants("UK Payroll Team"));
const administrator = as("Alice", administratorGrants());
const worker = as("Oliver", ownGrants("Oliver Bennett"));
const pat = as("Pat", ownGrants("Acme Construction"));
const paula = as("Paula", ownGrants("Acme Construction"));

const acme = {
  legalEntityId: legalEntityId("Acme Construction Ltd"),
  counterparty: counterparty("Acme Construction"),
};
const fromOliver = {
  from: counterparty("Oliver Bennett"),
  legalEntityId: oliver.legalEntityId,
};
const today = ukDateOf(new Date());
const twoFiles = { "a.pdf": "payslip", "b.pdf": "payslip" } as const;

const download = (
  files: FilesData,
  fileId: string,
  side: "counterparty" | "operations_team" = "counterparty",
) => files.download({ fileId, side }, { networkAddress: null, browser: null });
const recalled = {
  reason: "wrong_recipient",
  note: "",
} as const;

const nothing = {
  filesToDownload: 0,
  fileRequests: { count: 0, overdue: 0 },
  copiesToDelete: 0,
};
const counted = async (files: FilesData, account: string | null = null) =>
  (await files.countForHome(account)).counterparty;
const staffCounted = async (files: FilesData) =>
  (await files.countForHome(null)).staff;

beforeEach(async () => {
  for (const table of [
    "downloads",
    "transferOpeners",
    "transferReports",
    "transferCopyAnswers",
    "transferFiles",
    "transfers",
    "fileRequests",
  ] as const) {
    await owner.deleteFrom(table).execute();
  }
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("whose counts there are", () => {
  it("has a part for each side the User is on, and nothing for one on neither", async () => {
    const staff = { possibleMistakes: 0, toDo: 0, copiesToDelete: 0 };
    expect(await worker.countForHome(null)).toEqual({ counterparty: nothing });
    expect(await olivia.countForHome(null)).toEqual({ staff });
    expect(await administrator.countForHome(null)).toEqual({ staff });
    expect(
      await as("Both", {
        ...memberGrants("UK Payroll Team"),
        ...ownGrants("Oliver Bennett"),
      }).countForHome(null),
    ).toEqual({ counterparty: nothing, staff });
    expect(await as("Lucy", {}).countForHome(null)).toEqual({});
  });
});

describe("files to download", () => {
  it("counts each file of an Available Transfer until anyone on their side downloads it", async () => {
    const { files } = await available(db, storage, {
      recipient: acme,
      holding: twoFiles,
    });
    await sent(olivia, { recipient: acme, title: "Checking" });
    expect(await counted(pat)).toEqual({ ...nothing, filesToDownload: 2 });

    // Our own side's Download is not theirs.
    await download(olivia, files["a.pdf"]!, "operations_team");
    expect(await counted(pat)).toMatchObject({ filesToDownload: 2 });

    await download(pat, files["a.pdf"]!);
    expect(await counted(pat)).toMatchObject({ filesToDownload: 1 });
    expect(await counted(paula)).toMatchObject({ filesToDownload: 1 });
  });

  it("leaves out one that's Reported, recalled, past its last day, or sent by them", async () => {
    const reported = await available(db, storage);
    await worker.sayOf(reported.id, {
      act: "report",
      side: "counterparty",
      note: "",
    });
    const taken = await available(db, storage);
    await olivia.recall(taken.id, {
      side: "operations_team",
      reason: "no_longer_needed",
      note: "",
    });
    const over = await available(db, storage);
    await db
      .updateTable("transfers")
      .set({ expiresOn: daysAfter(today, -1) })
      .where("id", "=", over.id)
      .execute();
    await available(db, storage, { as: worker, recipient: fromOliver });

    expect(await counted(worker)).toEqual(nothing);

    await olivia.sayOf(reported.id, {
      act: "right",
      side: "operations_team",
      note: "",
    });
    expect(await counted(worker)).toMatchObject({ filesToDownload: 1 });
  });

  it("leaves out what a provider can't download for want of an Overseas basis", async () => {
    const liffey = counterparty("Liffey Payroll Bureau");
    // Its payroll is the UK team's, as `olivia` is.
    const { id: legalEntity } = seededLegalEntities.find(
      ({ payrollProviderId }) => payrollProviderId === liffey.id,
    )!;
    await available(db, storage, {
      recipient: { legalEntityId: legalEntity, counterparty: liffey },
    });
    const member = as("Pia", ownGrants("Liffey Payroll Bureau"));
    const reviewBy = (overseasBasisReviewDate: string) =>
      db
        .updateTable("payrollProviderCopies")
        .set({ overseasBasisReviewDate })
        .where("id", "=", liffey.id)
        .execute();

    await reviewBy(daysAfter(today, 1));
    expect(await counted(member)).toMatchObject({ filesToDownload: 1 });
    await reviewBy(daysAfter(today, -1));
    expect(await counted(member)).toEqual(nothing);
  });
});

describe("File requests to answer", () => {
  const request = {
    ...oliver,
    title: "Hours",
    kinds: ["payroll_input" as const],
    dueOn: null,
  };

  it("counts the Open ones, and says how many are overdue", async () => {
    await asked(olivia, request);
    const late = await asked(olivia, request);
    await db
      .updateTable("fileRequests")
      .set({ dueOn: daysAfter(today, -1) })
      .where("id", "=", late)
      .execute();
    const closed = await asked(olivia, request);
    await olivia.closeFileRequest(closed, "cancelled");

    expect(await counted(worker)).toEqual({
      ...nothing,
      fileRequests: { count: 2, overdue: 1 },
    });
    expect(await counted(pat)).toEqual(nothing);
  });

  it("stops counting one once it's answered, but not by a Transfer that was Refused, recalled or a Misdelivery", async () => {
    const id = await asked(olivia, request);
    const answer = () =>
      sent(worker, { recipient: { ...fromOliver, fileRequestId: id } });
    const waiting = async () => (await counted(worker))?.fileRequests.count;

    const refused = await answer();
    expect(await waiting()).toBe(0);
    await end(db, storage, refused, "THREATS_FOUND", "payslip.pdf");
    expect(await waiting()).toBe(1);

    const mistaken = await answer();
    await end(db, storage, mistaken, "NO_THREATS_FOUND", "payslip.pdf");
    expect(await waiting()).toBe(0);
    await worker.recall(mistaken, { side: "counterparty", ...recalled });
    expect(await waiting()).toBe(1);
  });
});

describe("copies to delete", () => {
  it("counts each Misdelivery this person downloaded, until they confirm", async () => {
    const { id, files } = await available(db, storage, {
      recipient: acme,
      holding: twoFiles,
    });
    await download(pat, files["a.pdf"]!);
    await download(pat, files["b.pdf"]!);
    await olivia.recall(id, { side: "operations_team", ...recalled });
    expect(await counted(pat)).toEqual({ ...nothing, copiesToDelete: 1 });
    expect(await counted(paula)).toEqual(nothing);

    // They're still asked, as on their page.
    await pat.sayOf(id, {
      act: "cannotConfirm",
      side: "counterparty",
      note: "I forwarded it",
    });
    expect(await counted(pat)).toMatchObject({ copiesToDelete: 1 });

    await pat.sayOf(id, { act: "deleted", side: "counterparty" });
    expect(await counted(pat)).toEqual(nothing);
  });

  it("counts our own people's, of what their teams were sent", async () => {
    const { id, files } = await available(db, storage, {
      as: worker,
      recipient: fromOliver,
    });
    await download(olivia, files["payslip.pdf"]!, "operations_team");
    await worker.recall(id, { side: "counterparty", ...recalled });

    expect(await staffCounted(olivia)).toEqual({
      possibleMistakes: 1,
      toDo: 0,
      copiesToDelete: 1,
    });
    expect(await staffCounted(noah)).toMatchObject({ copiesToDelete: 0 });

    await olivia.sayOf(id, { act: "deleted", side: "operations_team" });
    expect(await staffCounted(olivia)).toMatchObject({
      possibleMistakes: 0,
      copiesToDelete: 0,
    });
  });
});

describe("our staff's To do", () => {
  it("counts its possible mistakes apart from everything else on it, for their own teams", async () => {
    const reported = await available(db, storage);
    await worker.sayOf(reported.id, {
      act: "report",
      side: "counterparty",
      note: "",
    });
    await available(db, storage, { as: worker, recipient: fromOliver });
    const late = await asked(olivia, {
      ...oliver,
      title: "Hours",
      kinds: ["payroll_input"],
      dueOn: null,
    });
    await db
      .updateTable("fileRequests")
      .set({ dueOn: daysAfter(today, -1) })
      .where("id", "=", late)
      .execute();

    const expected = { possibleMistakes: 1, toDo: 2, copiesToDelete: 0 };
    expect(await staffCounted(olivia)).toEqual(expected);
    const toDo = await olivia.readToDo();
    expect(toDo.mistakes.found).toBe(expected.possibleMistakes);
    expect(toDo.newFiles.found + toDo.fileRequests.found).toBe(expected.toDo);

    expect(
      await staffCounted(as("Pia", memberGrants("Portugal Payroll Team"))),
    ).toMatchObject({ possibleMistakes: 0, toDo: 0 });
    // Every team's mistakes, but only their own teams' work.
    expect(await staffCounted(administrator)).toMatchObject({
      possibleMistakes: 1,
      toDo: 0,
    });
    expect(
      await staffCounted(as("Ann", administratorIn("UK Payroll Team"))),
    ).toMatchObject({ possibleMistakes: 1, toDo: 2 });
  });
});

describe("several roles", () => {
  const { id: acmeId } = acme.counterparty;
  const many = as(
    "Many",
    ownGrants("Acme Construction", "Brightside Homes", "Oliver Bennett"),
  );

  beforeEach(async () => {
    await available(db, storage, { recipient: acme, holding: twoFiles });
    await available(db, storage);
    const wanted = {
      title: "Hours",
      kinds: ["payroll_input" as const],
      dueOn: null,
    };
    await asked(olivia, { ...acme, ...wanted });
    await asked(olivia, { ...oliver, ...wanted });
    const mistaken = await available(db, storage, { recipient: acme });
    await download(many, mistaken.files["payslip.pdf"]!);
    await olivia.recall(mistaken.id, { side: "operations_team", ...recalled });
  });

  it("are added together", async () => {
    expect(await counted(many)).toEqual({
      filesToDownload: 3,
      fileRequests: { count: 2, overdue: 0 },
      copiesToDelete: 1,
    });
    expect(await counted(many, acmeId)).toEqual(await counted(many));
  });

  it("leave out the other Accounts' with one chosen, but never what's theirs as a Worker, nor copies to delete", async () => {
    const expected = {
      filesToDownload: 1,
      fileRequests: { count: 1, overdue: 0 },
      copiesToDelete: 1,
    };
    expect(await counted(many, counterparty("Brightside Homes").id)).toEqual(
      expected,
    );
    expect(await counted(many, "not theirs")).toEqual(expected);
  });
});
