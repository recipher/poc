// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-copies.ts";
import type { DB } from "../../db/types.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import { maxFileSize } from "../lib/transfers.ts";
import {
  administratorIn,
  filesDataOf,
  legalEntityId,
  memberGrants,
  oliver,
  sendRequest,
  sent,
  testUser,
  upload,
} from "../test/data.ts";
import { declared, testStorage } from "../test/storage.ts";

const db = await testDb<DB>();
const storage = await testStorage();
const files = filesDataOf(db, storage);

afterEach(() => {
  vi.useRealTimers();
});

const transfers = async () =>
  Number(
    (
      await db
        .selectFrom("transfers")
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .executeTakeFirstOrThrow()
    ).count,
  );

describe("sending a Transfer", () => {
  it("makes one, Checking, of every file that was uploaded", async () => {
    const id = await sent(files, {
      title: "November pay",
      message: "Two files.",
      holding: { "payslip.pdf": "payslip", "rates.XLSX": "other" },
    });

    expect(await files.readTransfer(id)).toMatchObject({
      status: "checking",
      direction: "out",
      title: "November pay",
      message: "Two files.",
      counterparty: { type: "worker", name: "Oliver Bennett" },
      legalEntity: { name: "Acme Construction Ltd" },
      operationsTeam: { name: "UK Payroll Team" },
      sentBy: testUser,
      files: [
        { name: "payslip.pdf", kind: "payslip" },
        { name: "rates.XLSX", kind: "other" },
      ],
    });
  });

  it("keeps it in History as sent, without its message", async () => {
    const id = await sent(files, { message: "For Oliver alone" });
    const { changes } = (await files.readTransfer(id))!;

    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      kind: "added",
      version: 1,
      by: testUser,
      after: {
        status: "checking",
        title: "November payslip",
        files: [{ name: "payslip.pdf", kind: "payslip" }],
      },
    });
    expect(JSON.stringify(changes)).not.toContain("For Oliver alone");
  });

  it("keeps nothing until every file has arrived", async () => {
    const before = await transfers();
    const request = await sendRequest(files);
    const contents = "never uploaded";
    const { size, sha256 } = declared(contents);
    const missing = await files.signUpload({
      ...oliver,
      file: { name: "missing.pdf", size, sha256 },
    });
    if (!missing.ok) throw new Error(missing.failure);

    expect(
      await files.send({
        ...request,
        files: [
          ...request.files,
          {
            name: "missing.pdf",
            kind: "payslip",
            receipt: missing.value.receipt,
          },
        ],
      }),
    ).toEqual({ ok: false, failure: "notArrived" });
    expect(await transfers()).toBe(before);
  });

  it("never sends the same upload twice", async () => {
    const request = await sendRequest(files);

    const answers = await Promise.all([
      files.send(request),
      files.send(request),
    ]);

    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await files.send(request)).toEqual({
      ok: false,
      failure: "alreadySent",
    });
  });

  it("has it checked in 2 minutes, or doesn't send it", async () => {
    const schedule = vi
      .fn<(transferId: string, delay: number) => Promise<void>>()
      .mockResolvedValue();
    const id = await sent(filesDataOf(db, storage, { checks: { schedule } }));
    expect(schedule.mock.calls).toEqual([[id, 2 * 60 * 1000]]);

    const before = await transfers();
    schedule.mockRejectedValue(new Error("The queue is down"));
    await expect(
      sent(filesDataOf(db, storage, { checks: { schedule } })),
    ).rejects.toThrow("The queue is down");
    expect(await transfers()).toBe(before);
  });

  it("refuses a file renamed to another format after its upload", async () => {
    const receipt = await upload(files, "payslip.pdf");

    expect(
      await files.send({
        ...oliver,
        title: "Renamed",
        message: "",
        files: [{ name: "payslip.zip", kind: "payslip", receipt }],
      }),
    ).toEqual({ ok: false, failure: "fileNotAllowed" });
  });

  it("refuses more than 20 files", async () => {
    const holding = Object.fromEntries(
      Array.from({ length: 21 }, (_, i) => [`${i}.pdf`, "other" as FileKind]),
    );

    expect(await files.send(await sendRequest(files, { holding }))).toEqual({
      ok: false,
      failure: "fileNotAllowed",
    });
  });
});

describe("a Transfer's expiry date", () => {
  it.each<[string, string, Record<string, FileKind>, string]>([
    [
      "90 days on",
      "2026-12-01T12:00:00Z",
      { "a.pdf": "payslip", "b.pdf": "contract" },
      "2027-03-01",
    ],
    [
      "30 when any file is kept that long",
      "2026-12-01T12:00:00Z",
      { "a.pdf": "payslip", "b.pdf": "bank_details" },
      "2026-12-31",
    ],
    [
      "counted from the day it is in the UK",
      "2026-06-30T23:30:00Z",
      { "a.pdf": "other" },
      "2026-07-31",
    ],
  ])("is %s", async (_, now, holding, expiresOn) => {
    const request = await sendRequest(files, { holding });
    // Asked before the clock moves: storage refuses a request dated far off.
    const arrived = await storage.arrived(
      request.files.map(({ receipt }) => receipt),
      testUser.id,
    );
    vi.useFakeTimers({ now: new Date(now), toFake: ["Date"] });
    const then = filesDataOf(db, { ...storage, arrived: async () => arrived });

    const result = await then.send(request);

    if (!result.ok) throw new Error(result.failure);
    expect((await then.readTransfer(result.value))?.expiresOn).toBe(expiresOn);
  });
});

describe("whether a file can be uploaded", () => {
  const ask = (name: string, size: number) =>
    files.signUpload({
      ...oliver,
      file: { name, size, sha256: declared("x").sha256 },
    });
  const refused = { ok: false, failure: "fileNotAllowed" };

  it.each([
    "pdf",
    "xlsx",
    "xls",
    "docx",
    "doc",
    "csv",
    "txt",
    "xml",
    "jpg",
    "jpeg",
    "png",
    "heic",
    "zip",
  ])("takes a %s", async (extension) => {
    expect(await ask(`file.${extension}`, 10)).toMatchObject({ ok: true });
  });

  it.each(["file.exe", "file.xlsm", "file.pdf.html", "file", "pdf", ".pdf."])(
    "refuses %s",
    async (name) => {
      expect(await ask(name, 10)).toEqual(refused);
    },
  );

  it("takes 100 MB and no more, and nothing empty", async () => {
    expect(await ask("big.pdf", maxFileSize)).toMatchObject({ ok: true });
    expect(await ask("big.pdf", maxFileSize + 1)).toEqual(refused);
    expect(await ask("empty.pdf", 0)).toEqual(refused);
  });
});

describe("who may send", () => {
  it.each([
    ["a member of another team", memberGrants("Portugal Payroll Team")],
    ["an Administrator in no team", administratorGrants()],
    ["the Worker it would go to", {}],
  ])("isn't %s, who gets no link either", async (_, grants) => {
    const request = await sendRequest(files);
    const theirs = filesDataOf(db, storage, { grants });

    expect(await theirs.send(request)).toEqual({
      ok: false,
      failure: "notPermitted",
    });
    expect(
      await theirs.signUpload({
        ...oliver,
        file: { name: "a.pdf", ...declared("a") },
      }),
    ).toEqual({ ok: false, failure: "notPermitted" });
    expect(await theirs.listLegalEntities()).not.toContainEqual(
      expect.objectContaining({ id: oliver.legalEntityId }),
    );
    expect(await theirs.listCounterparties(oliver.legalEntityId)).toEqual([]);
  });

  it("is an Administrator who is in the team", async () => {
    const theirs = filesDataOf(db, storage, {
      grants: administratorIn("UK Payroll Team"),
    });

    expect(await theirs.send(await sendRequest(theirs))).toMatchObject({
      ok: true,
    });
  });

  it("goes by whoever is Connected now", async () => {
    const hannah = {
      ...oliver,
      counterparty: {
        type: "worker" as const,
        id: seededWorkers.find(({ name }) => name === "Hannah Price")!.id,
      },
    };

    expect(
      await files.send({
        ...(await sendRequest(files)),
        operationsTeamId: undefined,
        ...hannah,
      }),
    ).toEqual({ ok: false, failure: "notConnected" });
  });
});

describe("what the send form offers", () => {
  it("is the Legal Entities of the User's teams, and who is Connected to one", async () => {
    const scotland = filesDataOf(db, storage, {
      grants: memberGrants("Scotland Payroll Team"),
    });

    expect(await scotland.listLegalEntities()).toEqual([
      {
        id: legalEntityId("Acme Construction (Scotland) Ltd"),
        name: "Acme Construction (Scotland) Ltd",
      },
    ]);
    expect(
      (await files.listCounterparties(oliver.legalEntityId)).map(
        ({ name }) => name,
      ),
    ).toContain("Oliver Bennett");
  });
});
