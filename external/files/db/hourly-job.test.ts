// @vitest-environment node
import { writerPaused } from "@poc/auth/maintenance";
import { roleConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import type { FilesEvent } from "@poc/events";
import { drainOutbox, memoryPublisher } from "@poc/events/server";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { storedFiles } from "../app/data/stored-files.server.ts";
import { available } from "../app/test/checked.ts";
import {
  asked,
  fakeLister,
  filesDataOf,
  oliver,
  upload,
} from "../app/test/data.ts";
import { keysIn, testStorage } from "../app/test/storage.ts";
import { hourlyJob, type HourlyJobOptions } from "./hourly-job.ts";
import type { DB } from "./types.ts";

// `FilesHourlyJob`'s run (ADR 0113), as `files_retention`, at given moments.

const db = await testDb<DB>();
const storage = await testStorage();
const stored = storedFiles(storage.link);
const {
  rows: [{ database }],
} = await sql<{
  database: string;
}>`select current_database() as database`.execute(db);

const logged: string[] = [];
beforeEach(() => {
  logged.length = 0;
  vi.spyOn(console, "log").mockImplementation((line) => logged.push(line));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function run(
  now: string,
  switchedTo: object = {},
  files: HourlyJobOptions["files"] = () => stored,
  publish?: HourlyJobOptions["publish"],
  lister: HourlyJobOptions["lister"] = () => fakeLister(),
) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(switchedTo));
  await hourlyJob({
    connection: () => roleConnection("files_retention", database),
    appConnection: () => roleConnection("files_app", database),
    lister,
    files,
    publish,
    paused: writerPaused("files"),
    now: () => new Date(now),
  })();
}

/** Every Transfer, or the one with `id`. */
const transfers = (id?: string) =>
  db
    .selectFrom("transfers")
    .select(["status", "filesDeletedAt"])
    .$if(id !== undefined, (q) => q.where("id", "=", id!))
    .execute();

// Far off, since an upload arrives when the test runs.
describe("FilesHourlyJob", () => {
  it("ends a Transfer, an upload and a File request, each in its time", async () => {
    const { id } = await available(db, storage);
    await upload(filesDataOf(db, storage), "left.pdf");
    const request = await asked(filesDataOf(db, storage), {
      ...oliver,
      title: "Hours",
      kinds: ["payroll_input"],
      dueOn: null,
    });
    const sentAt = new Date("2087-01-10T12:00:00Z");
    await db
      .updateTable("fileRequests")
      .set({ status: "cancelled", closedAt: sentAt })
      .where("id", "=", request)
      .execute();
    await db
      .updateTable("transfers")
      .set({ sentAt, expiresOn: "2087-04-10", fileRequestId: request })
      .where("id", "=", id)
      .execute();

    // The last hourly run of its last day, before midnight in summer time.
    await run("2087-04-10T22:05:00Z", { apps: {} });
    expect(await transfers()).toEqual([
      { status: "available", filesDeletedAt: null },
    ]);

    for (const maintenance of [
      { suite: { since: "2087-04-10T09:00:00Z" } },
      { apps: { files: { since: "2087-04-10T09:00:00Z" } } },
    ]) {
      await run("2087-04-10T23:05:00Z", maintenance);
      expect(await transfers()).toEqual([
        { status: "available", filesDeletedAt: null },
      ]);
      expect(logged.at(-1)).toBe(
        "Skipped the hourly job: Files is under Maintenance.",
      );
    }

    await run("2087-04-10T23:05:00Z");
    expect(await transfers()).toEqual([
      { status: "expired", filesDeletedAt: new Date("2087-04-10T23:05:00Z") },
    ]);
    expect(await keysIn(storage.link)).toEqual([]);

    await run("2093-01-10T23:05:00Z");
    expect(await transfers()).toHaveLength(1);
    await run("2093-01-11T00:05:00Z");
    // The Transfer first, then what it answered.
    expect(await transfers()).toEqual([]);
    for (const [table, column] of [
      ["fileRequests", "id"],
      ["history", "recordId"],
    ] as const) {
      expect(
        await db
          .selectFrom(table)
          .selectAll()
          .where(sql.ref(column), "in", [id, request])
          .execute(),
      ).toEqual([]);
    }

    logged.length = 0;
    await run("2093-01-11T00:05:00Z");
    expect(logged).toEqual([
      "Reminded of 0 File requests due soon.",
      "Reminded of 0 overdue File requests.",
      "Reminded of 0 Transfers about to expire.",
      "Reminded of 0 unanswered Reports.",
      "Reminded of copies of 0 Misdeliveries.",
      "Expired 0 Transfers.",
      "Deleted the files of 0 Transfers.",
      "Deleted 0 abandoned uploads.",
      "Cleared the network address and browser of 0 Downloads.",
      "Deleted the records of 0 Transfers.",
      "Deleted the records of 0 File requests.",
      "Left the outbox for Files' next write.",
    ]);
  });

  it("publishes what it left in the outbox, for open pages to hear", async () => {
    const { id } = await available(db, storage);
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2087-04-10" })
      .where("id", "=", id)
      .execute();
    const publisher = memoryPublisher<FilesEvent>();

    await run("2087-04-10T23:05:00Z", {}, undefined, async () => {
      await drainOutbox(db, publisher);
    });

    expect(publisher.published).toMatchObject([
      { detailType: "Transfer updated", detail: { transferId: id } },
    ]);
  });

  it("sends each reminder that's due once, however long it was paused, before the Transfer can expire", async () => {
    const { id } = await available(db, storage);
    await db
      .updateTable("transfers")
      .set({
        sentAt: new Date("2087-01-10T12:00:00Z"),
        expiresOn: "2087-04-10",
      })
      .where("id", "=", id)
      .execute();
    const publisher = memoryPublisher<FilesEvent>();
    const publish = async () => {
      await drainOutbox(db, publisher);
    };
    const paused = { suite: { since: "2087-04-01T09:00:00Z" } };

    await run("2087-04-03T09:05:00Z", paused, undefined, publish);
    expect(publisher.published).toEqual([]);
    for (const hour of ["09", "10"]) {
      await run(`2087-04-08T${hour}:05:00Z`, {}, undefined, publish);
    }
    await run("2087-04-10T23:05:00Z", {}, undefined, publish);

    expect(publisher.published).toMatchObject([
      { detailType: "Transfer expiring", detail: { transferId: id } },
      { detailType: "Transfer updated", detail: { transferId: id } },
    ]);
  });

  it("takes every other step when FGA can't be reached, then fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id, files } = await available(db, storage);
    // Someone has copies of it, asked about 2 days before.
    await db
      .insertInto("downloads")
      .values({
        id: files["payslip.pdf"]!,
        fileId: files["payslip.pdf"]!,
        at: new Date("2087-04-08T09:00:00Z"),
        side: "counterparty",
        userId: "auth0|oliver",
        userName: "Oliver",
        userEmail: "oliver@example.com",
      })
      .execute();
    await db
      .updateTable("transfers")
      .set({
        expiresOn: "2087-04-10",
        misdeliveryAt: new Date("2087-04-08T10:00:00Z"),
        misdeliveryBy: { id: "auth0|1", name: "Bob", email: "bob@example.com" },
        misdeliveryReason: "wrong_file",
      })
      .where("id", "=", id)
      .execute();

    await expect(
      run("2087-04-10T23:05:00Z", {}, undefined, undefined, () =>
        fakeLister({}, { unavailable: true }),
      ),
    ).rejects.toThrow("1 of 1 failed");

    expect(logged).toContain("Expired 1 Transfers.");
  });

  it("takes every step it can when storage can't be reached, then fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await available(db, storage);
    await db
      .updateTable("transfers")
      .set({ expiresOn: "2087-04-10" })
      .where("id", "=", id)
      .execute();

    await expect(
      run("2087-04-11T00:05:00Z", {}, () => {
        throw new Error("No storage");
      }),
    ).rejects.toThrow("No storage");

    expect(await transfers(id)).toEqual([
      { status: "expired", filesDeletedAt: null },
    ]);
    expect(logged).toContain(
      "Cleared the network address and browser of 0 Downloads.",
    );
  });
});
