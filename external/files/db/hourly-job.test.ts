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
import { asked, filesDataOf, oliver, upload } from "../app/test/data.ts";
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
) {
  vi.stubEnv("POC_MAINTENANCE", JSON.stringify(switchedTo));
  await hourlyJob({
    connection: () => roleConnection("files_retention", database),
    files,
    publish,
    paused: writerPaused("files"),
    now: () => new Date(now),
  })();
}

const transfers = () =>
  db.selectFrom("transfers").select(["status", "filesDeletedAt"]).execute();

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

    expect(await transfers()).toEqual([
      { status: "expired", filesDeletedAt: null },
    ]);
    expect(logged).toContain(
      "Cleared the network address and browser of 0 Downloads.",
    );
  });
});
