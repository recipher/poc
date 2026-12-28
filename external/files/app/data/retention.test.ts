// @vitest-environment node
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import { administratorGrants } from "@poc/fga/testing";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "../../db/types.ts";
import { localClient } from "../../storage/local.ts";
import type { TransferStatus } from "../lib/transfers.ts";
import { available, end } from "../test/checked.ts";
import {
  asked,
  counterparty,
  filesDataOf,
  oliver,
  ownGrants,
  person,
  sent,
  upload,
} from "../test/data.ts";
import { keysIn, testStorage } from "../test/storage.ts";
import { receiptLife } from "./file-storage.server.ts";
import {
  abandonedAfter,
  clearAddresses,
  deleteAbandonedUploads,
  deleteFileRequestRecords,
  deleteLeftFiles,
  deleteTransferRecords,
  expireTransfers,
  keptFrom,
} from "./retention.server.ts";
import { storedFiles } from "./stored-files.server.ts";

// Every deletion here runs as `files_retention`, as the hourly job does.
const job = await testDb<DB>({ role: "files_retention" });
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const storage = await testStorage();
const stored = storedFiles(storage.link);
const olivia = filesDataOf(db, storage);
const administrator = filesDataOf(db, storage, {
  grants: administratorGrants(),
});

const tables = [
  "downloads",
  "transferOpeners",
  "transferReports",
  "transferCopyAnswers",
  "transferCopySettlements",
  "fileScans",
  "transferFiles",
  "transfers",
  "fileRequests",
  "history",
] as const;

async function empty() {
  for (const table of tables) await owner.deleteFrom(table).execute();
  await stored.delete(await keysIn(storage.link));
}

/** How many rows each table holds, but for those with none. */
async function rows() {
  const counts: Partial<Record<(typeof tables)[number], number>> = {};
  for (const table of tables) {
    const { length } = await owner.selectFrom(table).selectAll().execute();
    if (length > 0) counts[table] = length;
  }
  return counts;
}

beforeEach(empty);
afterEach(() => vi.restoreAllMocks());

const at = (moment: string) => new Date(moment);
const failing = {
  delete: async () => {
    throw new Error("Storage is down");
  },
};

const set = (
  id: string,
  values: { status?: TransferStatus; expiresOn?: string; sentAt?: Date },
) => db.updateTable("transfers").set(values).where("id", "=", id).execute();

const transfer = (id: string) =>
  owner
    .selectFrom("transfers")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

/** Moments each side of when a day ends in the UK. */
const dayEnds = [
  ["in winter", "2027-01-10", "2027-01-10T23:59:59Z", "2027-01-11T00:00:00Z"],
  ["in summer", "2027-07-10", "2027-07-10T22:59:59Z", "2027-07-10T23:00:00Z"],
  [
    "the day the clocks go forward",
    "2027-03-28",
    "2027-03-28T22:59:59Z",
    "2027-03-28T23:00:00Z",
  ],
  [
    "the day before they do",
    "2027-03-27",
    "2027-03-27T23:59:59Z",
    "2027-03-28T00:00:00Z",
  ],
  [
    "the day they go back",
    "2027-10-31",
    "2027-10-31T23:59:59Z",
    "2027-11-01T00:00:00Z",
  ],
  [
    "the day before they do",
    "2027-10-30",
    "2027-10-30T22:59:59Z",
    "2027-10-30T23:00:00Z",
  ],
] as const;

describe("expiring", () => {
  it.each(dayEnds)(
    "a Transfer at the end of its last day in UK time, %s",
    async (_when, expiresOn, before, after) => {
      const { id } = await available(db, storage, { message: "For Oliver" });
      await set(id, { expiresOn });

      expect(await expireTransfers(job, at(before))).toBe(0);
      expect(await transfer(id)).toMatchObject({
        status: "available",
        message: "For Oliver",
      });

      expect(await expireTransfers(job, at(after))).toBe(1);
      expect(await transfer(id)).toMatchObject({
        status: "expired",
        message: null,
      });
    },
  );

  it("is a Change by System, saying only that, and keeps its title and file names", async () => {
    const { id } = await available(db, storage, { title: "November pay" });
    await set(id, { expiresOn: "2027-01-10" });

    await expireTransfers(job, at("2027-01-11T00:05:00Z"));

    const read = (await administrator.readTransfer(id))!;
    expect(read).toMatchObject({
      title: "November pay",
      status: "expired",
      files: [{ name: "payslip.pdf" }],
    });
    expect(read.changes[0]).toMatchObject({
      kind: "edited",
      by: SYSTEM,
      version: (await transfer(id))!.version,
      before: { status: "available" },
      after: { status: "expired" },
    });
    expect(Object.keys(read.changes[0]!.after)).toEqual(["status"]);
  });

  it("goes by the date it was sent with, whatever its File kinds are kept now", async () => {
    // A payslip is kept 90 days: this one was sent when they were kept 200.
    const { id } = await available(db, storage);
    await set(id, {
      sentAt: at("2027-01-01T12:00:00Z"),
      expiresOn: "2027-07-20",
    });

    expect(await expireTransfers(job, at("2027-07-20T12:00:00Z"))).toBe(0);
    expect(await expireTransfers(job, at("2027-07-21T12:00:00Z"))).toBe(1);
  });

  it.each<TransferStatus>(["checking", "refused", "recalled", "erased"])(
    "never one that's %s",
    async (status) => {
      const id = await sent(olivia);
      await set(id, { status, expiresOn: "2027-01-10" });

      expect(await expireTransfers(job, at("2028-01-01T00:00:00Z"))).toBe(0);
      expect((await transfer(id))!.status).toBe(status);
    },
  );

  it("happens once, however many runs there are at once", async () => {
    const { id } = await available(db, storage);
    await set(id, { expiresOn: "2027-01-10" });
    const now = at("2027-01-11T00:05:00Z");

    const runs = await Promise.all([
      expireTransfers(job, now),
      expireTransfers(job, now),
    ]);

    expect(runs.sort()).toEqual([0, 1]);
    expect(await expireTransfers(job, now)).toBe(0);
    expect(
      (await administrator.readTransfer(id))!.changes.map(
        ({ after }) => after.status,
      ),
    ).toEqual(["expired", "available", "checking"]);
  });

  it("carries on past one that fails, and then says so", async () => {
    const ids = [
      await available(db, storage),
      await available(db, storage),
    ].map(({ id }) => id);
    for (const id of ids) await set(id, { expiresOn: "2027-01-10" });
    // Its next Change's place is taken, so adding it fails.
    await owner
      .insertInto("history")
      .values({
        id: newId(),
        recordKind: "transfer",
        recordId: ids[0]!,
        version: (await transfer(ids[0]!))!.version + 1,
        kind: "edited",
        author: JSON.stringify(SYSTEM),
        after: "{}",
      })
      .execute();

    await expect(
      expireTransfers(job, at("2027-01-11T00:05:00Z")),
    ).rejects.toThrow("1 of 2 failed");

    expect((await transfer(ids[0]!))!.status).toBe("available");
    expect((await transfer(ids[1]!))!.status).toBe("expired");
  });
});

describe("deleting the files of what has ended", () => {
  const now = at("2027-01-11T00:05:00Z");

  it("deletes an Expired Transfer's, and says when", async () => {
    const { id } = await available(db, storage, {
      holding: { "a.pdf": "payslip", "b.csv": "other" },
    });
    await set(id, { expiresOn: "2027-01-10" });
    await expireTransfers(job, now);

    expect(await deleteLeftFiles(job, stored, now)).toBe(1);

    expect(await keysIn(storage.link)).toEqual([]);
    expect((await transfer(id))!.filesDeletedAt).toEqual(now);
    expect(await deleteLeftFiles(job, stored, now)).toBe(0);
  });

  it("deletes those a recall or a refusal failed to", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await available(db, storage);
    await filesDataOf(db, storage, { stored: failing }).recall(id, {
      side: "operations_team",
      reason: "wrong_file",
      note: "",
    });
    const refused = await sent(olivia);
    await end(db, storage, refused, "THREATS_FOUND", "payslip.pdf");
    // As one is that failed to be deleted.
    await db
      .updateTable("transfers")
      .set({ filesDeletedAt: null })
      .where("id", "=", refused)
      .execute();
    expect(await keysIn(storage.link)).toHaveLength(1);

    expect(await deleteLeftFiles(job, stored, now)).toBe(2);

    expect(await keysIn(storage.link)).toEqual([]);
    expect((await transfer(refused))!.filesDeletedAt).toEqual(now);
  });

  it("leaves those of one that's Checking or Available, even past its day", async () => {
    const checking = await sent(olivia);
    const { id } = await available(db, storage);
    for (const each of [checking, id]) {
      await set(each, { expiresOn: "2020-01-01" });
    }

    expect(await deleteLeftFiles(job, stored, now)).toBe(0);
    expect(await keysIn(storage.link)).toHaveLength(2);
  });

  it("tries again on the next run when storage fails", async () => {
    const { id } = await available(db, storage);
    await set(id, { status: "expired" });

    await expect(deleteLeftFiles(job, failing, now)).rejects.toThrow(
      "1 of 1 failed",
    );
    expect((await transfer(id))!.filesDeletedAt).toBeNull();

    expect(await deleteLeftFiles(job, stored, now)).toBe(1);
    expect(await keysIn(storage.link)).toEqual([]);
  });
});

describe("deleting abandoned uploads", () => {
  /** When the bucket's only file arrived, as storage says. */
  async function arrivedAt() {
    for (let moment = Date.now() - 5000; ; moment += 1000) {
      for await (const keys of stored.uploadedBefore(new Date(moment))) {
        if (keys.length > 0) return moment;
      }
      if (moment > Date.now() + 60_000) throw new Error("Nothing arrived");
    }
  }

  it("deletes one a day old, with what the scanner said of it", async () => {
    await upload(olivia, "payslip.pdf");
    const [key] = await keysIn(storage.link);
    await db
      .insertInto("fileScans")
      .values({ storageKey: key!, result: "clean" })
      .execute();
    // The first whole second after it arrived.
    const arrived = await arrivedAt();

    expect(
      await deleteAbandonedUploads(
        job,
        stored,
        new Date(arrived + abandonedAfter - 1000),
      ),
    ).toBe(0);
    expect(await keysIn(storage.link)).toEqual([key]);
    expect(await rows()).toEqual({ fileScans: 1 });

    const now = new Date(arrived + abandonedAfter);
    expect(await deleteAbandonedUploads(job, stored, now)).toBe(1);
    expect(await keysIn(storage.link)).toEqual([]);
    expect(await rows()).toEqual({});
    expect(await deleteAbandonedUploads(job, stored, now)).toBe(0);
  });

  it("leaves one for as long as its receipt is good, and half a day more", async () => {
    await upload(olivia, "payslip.pdf");

    expect(abandonedAfter).toBe(2 * receiptLife);
    expect(
      await deleteAbandonedUploads(
        job,
        stored,
        new Date(Date.now() + receiptLife),
      ),
    ).toBe(0);
    expect(await keysIn(storage.link)).toHaveLength(1);
  });

  it.each<TransferStatus>([
    "checking",
    "available",
    "refused",
    "recalled",
    "expired",
    "erased",
  ])(
    "never deletes one that a Transfer names, though it's %s",
    async (status) => {
      const id = await sent(olivia);
      await set(id, { status });
      await upload(olivia, "left.pdf");

      expect(
        await deleteAbandonedUploads(job, stored, at("2099-01-01T00:00:00Z")),
      ).toBe(1);

      const { storageKey } = await db
        .selectFrom("transferFiles")
        .select("storageKey")
        .executeTakeFirstOrThrow();
      expect(await keysIn(storage.link)).toEqual([storageKey]);
    },
  );

  it("finds one again when storage failed to delete it", async () => {
    await upload(olivia, "payslip.pdf");
    const now = at("2099-01-01T00:00:00Z");

    await expect(
      deleteAbandonedUploads(
        job,
        { ...failing, uploadedBefore: stored.uploadedBefore },
        now,
      ),
    ).rejects.toThrow("Storage is down");

    expect(await deleteAbandonedUploads(job, stored, now)).toBe(1);
  });

  it("looks past the first 1,000 files, and leaves what Files didn't put there", async () => {
    const client = localClient();
    const put = (Key: string) =>
      client.send(
        new PutObjectCommand({ Bucket: storage.link.bucket, Key, Body: "x" }),
      );
    try {
      for (let made = 0; made < 1010; made += 101) {
        await Promise.all(
          Array.from({ length: 101 }, (_, each) =>
            put(`${made + each}`.padStart(43, "k")),
          ),
        );
      }
      await put("malware-protection-resource-validation-object");
    } finally {
      client.destroy();
    }

    expect(
      await deleteAbandonedUploads(job, stored, at("2099-01-01T00:00:00Z")),
    ).toBe(1010);

    expect(await keysIn(storage.link)).toEqual([
      "malware-protection-resource-validation-object",
    ]);
  });
});

describe("how long a record is kept", () => {
  it.each([
    ["2033-06-15T12:00:00Z", 6, "2027-06-15"],
    // Already the 16th in the UK.
    ["2033-06-15T23:00:00Z", 6, "2027-06-16"],
    ["2034-02-28T12:00:00Z", 6, "2028-02-28"],
    // So 29 February 2028 goes too.
    ["2034-03-01T12:00:00Z", 6, "2028-03-01"],
    // And 28 February 2022 goes, six years and a day on.
    ["2028-02-29T12:00:00Z", 6, "2022-03-01"],
  ])("at %s, %i years go back to %s", (now, years, from) => {
    expect(keptFrom(at(now), years)).toBe(from);
  });
});

/**
 * Something that happened at a moment, kept so many years: the last moment
 * it's kept, and the first it isn't.
 */
const kept = {
  6: [
    [
      "in winter",
      "2027-01-10T15:00:00Z",
      "2033-01-10T23:59:59Z",
      "2033-01-11T00:00:00Z",
    ],
    [
      "in summer",
      "2027-07-10T15:00:00Z",
      "2033-07-10T22:59:59Z",
      "2033-07-10T23:00:00Z",
    ],
    [
      "just before midnight in the UK, in summer",
      "2027-07-10T22:59:59.999Z",
      "2033-07-10T22:59:59Z",
      "2033-07-10T23:00:00Z",
    ],
    [
      "just after it",
      "2027-07-10T23:00:00Z",
      "2033-07-11T22:59:59Z",
      "2033-07-11T23:00:00Z",
    ],
    [
      "in summer, though six years on the clocks go back that day",
      // On 30 October 2033, and on 31 October 2027.
      "2027-10-30T22:30:00Z",
      "2033-10-30T23:59:59Z",
      "2033-10-31T00:00:00Z",
    ],
    [
      "on 29 February",
      "2028-02-29T12:00:00Z",
      "2034-02-28T23:59:59Z",
      "2034-03-01T00:00:00Z",
    ],
  ],
  1: [
    [
      "in winter",
      "2027-01-10T15:00:00Z",
      "2028-01-10T23:59:59Z",
      "2028-01-11T00:00:00Z",
    ],
    [
      "in summer",
      "2027-07-10T22:59:59Z",
      "2028-07-10T22:59:59Z",
      "2028-07-10T23:00:00Z",
    ],
    [
      "when the clocks have changed by the same date a year on",
      // They go back on 31 October 2027 and on 29 October 2028.
      "2027-10-30T22:30:00Z",
      "2028-10-30T23:59:59Z",
      "2028-10-31T00:00:00Z",
    ],
  ],
} as const;

/** An Available Transfer whose file Oliver downloaded. */
async function downloaded() {
  const made = await available(db, storage, { message: "For Oliver" });
  const result = await filesDataOf(db, storage, {
    user: person("Oliver"),
    grants: ownGrants("Oliver Bennett"),
  }).download(
    { fileId: made.files["payslip.pdf"]!, side: "counterparty" },
    { networkAddress: "192.0.2.1", browser: "Firefox" },
  );
  if (!result.ok) throw new Error(result.failure);
  return made.id;
}

describe("clearing network addresses and browsers", () => {
  const download = () =>
    owner.selectFrom("downloads").selectAll().executeTakeFirstOrThrow();

  it.each(kept[1])(
    "goes a year after the Download, at the end of the day, %s",
    async (_when, made, last, gone) => {
      await downloaded();
      await owner
        .updateTable("downloads")
        .set({ at: at(made) })
        .execute();
      const before = await download();

      expect(await clearAddresses(job, at(last))).toBe(0);
      expect(await download()).toEqual(before);

      expect(await clearAddresses(job, at(gone))).toBe(1);
      // All else about it stays.
      expect(await download()).toEqual({
        ...before,
        networkAddress: null,
        browser: null,
      });
      expect(await clearAddresses(job, at(gone))).toBe(0);
    },
  );

  it("clears one of the two when that's all there is", async () => {
    await downloaded();
    await owner
      .updateTable("downloads")
      .set({ networkAddress: null })
      .execute();

    expect(await clearAddresses(job, at("2099-01-01T00:00:00Z"))).toBe(1);
    expect((await download()).browser).toBeNull();
  });
});

describe("deleting a Transfer's record", () => {
  it.each(kept[6])(
    "goes six years after it was sent, at the end of the day, %s",
    async (_when, made, last, gone) => {
      const id = await downloaded();
      await set(id, { sentAt: at(made) });
      const before = await rows();
      expect(before).toEqual({
        downloads: 1,
        fileScans: 1,
        history: 2,
        transferFiles: 1,
        transfers: 1,
      });

      expect(await deleteTransferRecords(job, stored, at(last))).toBe(0);
      expect(await rows()).toEqual(before);

      expect(await deleteTransferRecords(job, stored, at(gone))).toBe(1);
      expect(await rows()).toEqual({});
      expect(await deleteTransferRecords(job, stored, at(gone))).toBe(0);
    },
  );

  const now = at("2033-01-11T00:05:00Z");
  const old = { sentAt: at("2027-01-10T12:00:00Z") };

  it("goes with who could open it, and leaves every other record whole", async () => {
    const request = await asked(olivia, {
      ...oliver,
      title: "Hours",
      kinds: ["payroll_input"],
      dueOn: null,
    });
    const other = await downloaded();
    await set(other, { sentAt: at("2027-01-11T12:00:00Z") });
    const opener = {
      version: 2,
      side: "counterparty",
      email: "oliver@example.com",
    } as const;
    await db
      .insertInto("transferOpeners")
      .values({ ...opener, transferId: other })
      .execute();
    // A Change to another kind of record, by chance with the same id.
    const id = await downloaded();
    await owner
      .updateTable("history")
      .set({ recordId: id })
      .where("recordId", "=", request)
      .execute();
    const others = await rows();
    await db
      .insertInto("transferOpeners")
      .values({ ...opener, transferId: id })
      .execute();
    await set(id, old);

    expect(await deleteTransferRecords(job, stored, now)).toBe(1);

    expect(await transfer(id)).toBeUndefined();
    expect(await transfer(other)).toBeDefined();
    expect(await rows()).toEqual({
      ...others,
      transfers: 1,
      transferFiles: 1,
      fileScans: 1,
      downloads: 1,
      history: 3,
    });
  });

  it.each<TransferStatus>(["checking", "available", "refused", "expired"])(
    "takes any file it still has first, though it's %s",
    async (status) => {
      const id = await sent(olivia);
      await set(id, { ...old, status });

      await expect(deleteTransferRecords(job, failing, now)).rejects.toThrow(
        "1 of 1 failed",
      );
      expect(await transfer(id)).toBeDefined();

      expect(await deleteTransferRecords(job, stored, now)).toBe(1);
      expect(await keysIn(storage.link)).toEqual([]);
    },
  );

  it("goes whole or not at all, and one that fails holds up no other", async () => {
    const [stuck, id] = [await downloaded(), await downloaded()];
    for (const each of [stuck, id]) await set(each, old);
    const both = await rows();
    // What a table this job doesn't know of would do.
    await sql`create table hangs (id text references transfers (id))`.execute(
      owner,
    );
    try {
      await sql`insert into hangs values (${stuck})`.execute(owner);

      await expect(deleteTransferRecords(job, stored, now)).rejects.toThrow(
        "1 of 2 failed",
      );

      expect(await transfer(id)).toBeUndefined();
      expect(await rows()).toEqual(
        Object.fromEntries(
          Object.entries(both).map(([table, count]) => [table, count / 2]),
        ),
      );
    } finally {
      await sql`drop table hangs`.execute(owner);
    }
    expect(await deleteTransferRecords(job, stored, now)).toBe(1);
    expect(await rows()).toEqual({});
  });

  it("does no harm when two runs do it at once", async () => {
    await set(await downloaded(), old);

    const runs = await Promise.all([
      deleteTransferRecords(job, stored, now),
      deleteTransferRecords(job, stored, now),
    ]);

    expect(runs.sort()).toEqual([0, 1]);
    expect(await rows()).toEqual({});
  });

  it("goes with what was said of a mistake, and of its copies", async () => {
    const id = await downloaded();
    const oliverToo = filesDataOf(db, storage, {
      user: person("Oliver"),
      grants: ownGrants("Oliver Bennett"),
    });
    const side = "counterparty";
    await oliverToo.sayOf(id, { act: "report", side, note: "Not mine" });
    await olivia.sayOf(id, {
      act: "mistake",
      side: "operations_team",
      reason: "wrong_file",
      note: "",
    });
    await oliverToo.sayOf(id, { act: "cannotConfirm", side, note: "Sent on" });
    await administrator.sayOf(id, {
      act: "settle",
      personId: person("Oliver").id,
      note: "He showed us",
    });
    await oliverToo.sayOf(id, { act: "deleted", side });
    expect(await rows()).toMatchObject({
      transferReports: 1,
      transferCopyAnswers: 2,
      transferCopySettlements: 1,
    });
    await set(id, old);

    expect(await deleteTransferRecords(job, stored, now)).toBe(1);
    expect(await rows()).toEqual({});
  });

  it("knows every table that hangs from a record: add yours to it", async () => {
    const { rows: hanging } = await sql<{ from: string; to: string }>`
      select conrelid::regclass::text as from, confrelid::regclass::text as to
      from pg_constraint where contype = 'f' order by 1, 2
    `.execute(owner);

    expect(hanging).toEqual([
      { from: "downloads", to: "transfer_files" },
      { from: "transfer_copy_answers", to: "transfers" },
      { from: "transfer_copy_settlements", to: "transfers" },
      { from: "transfer_files", to: "transfers" },
      { from: "transfer_openers", to: "transfers" },
      { from: "transfer_reports", to: "transfers" },
      { from: "transfers", to: "file_requests" },
    ]);
  });
});

describe("deleting a File request's record", () => {
  const ask = () =>
    asked(olivia, {
      ...oliver,
      title: "Hours",
      kinds: ["payroll_input"],
      dueOn: null,
    });
  const close = (id: string, closedAt: Date, askedAt = closedAt) =>
    db
      .updateTable("fileRequests")
      .set({ status: "completed", closedAt, askedAt })
      .where("id", "=", id)
      .execute();

  it.each(kept[6])(
    "goes six years after it was closed, at the end of the day, %s",
    async (_when, made, last, gone) => {
      // Asked long before, which makes no difference.
      await close(await ask(), at(made), at("2020-01-01T00:00:00Z"));

      expect(await deleteFileRequestRecords(job, at(last))).toBe(0);
      expect(await rows()).toEqual({ fileRequests: 1, history: 1 });

      expect(await deleteFileRequestRecords(job, at(gone))).toBe(1);
      expect(await rows()).toEqual({});
      expect(await deleteFileRequestRecords(job, at(gone))).toBe(0);
    },
  );

  it("never goes while it's Open", async () => {
    await ask();

    expect(
      await deleteFileRequestRecords(job, at("2099-01-01T00:00:00Z")),
    ).toBe(0);
    expect(await rows()).toEqual({ fileRequests: 1, history: 1 });
  });

  it("waits for its answers to go", async () => {
    const request = await ask();
    const id = await sent(
      filesDataOf(db, storage, {
        user: person("Oliver"),
        grants: ownGrants("Oliver Bennett"),
      }),
      {
        recipient: {
          from: counterparty("Oliver Bennett"),
          legalEntityId: oliver.legalEntityId,
        },
      },
    );
    await db
      .updateTable("transfers")
      .set({ fileRequestId: request, sentAt: at("2027-01-10T09:00:00Z") })
      .where("id", "=", id)
      .execute();
    await close(request, at("2027-01-10T12:00:00Z"));
    const now = at("2033-01-11T00:05:00Z");

    expect(await deleteFileRequestRecords(job, now)).toBe(0);
    expect(await deleteTransferRecords(job, stored, now)).toBe(1);
    expect(await deleteFileRequestRecords(job, now)).toBe(1);
    expect(await rows()).toEqual({});
  });
});
