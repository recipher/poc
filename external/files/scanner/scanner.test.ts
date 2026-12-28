// @vitest-environment node
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import type { UserLister } from "@poc/fga";
import { afterEach, describe, expect, it, vi } from "vitest";

import { storageClient } from "../app/data/file-storage.server.ts";
import { filesDataOf, oliver, upload } from "../app/test/data.ts";
import { keysIn, testStorage } from "../app/test/storage.ts";
import { localSeed } from "../db/seed.ts";
import { seededTransfers, statusOf } from "../db/seeded-transfers.ts";
import type { DB } from "../db/types.ts";
import { answerFor, eicar } from "./answers.ts";
import { startScanner } from "./scanner.ts";

const db = await testDb<DB>();
const storage = await testStorage();
const files = filesDataOf(db, storage);

const lister: UserLister = { usersOf: async () => ["olivia@example.com"] };
const times = { minimum: 300, secondScan: 700, refusal: 1500 };

let stop: (() => Promise<void>) | undefined;
afterEach(async () => {
  await stop?.();
  stop = undefined;
});

function start() {
  ({ stop } = startScanner({
    db,
    storage: storage.link,
    lister,
    publisher: memoryPublisher(),
    times,
    every: 20,
  }));
}

/** Sends one file holding `contents`: the Transfer's id. */
async function sentHolding(contents: string) {
  const receipt = await upload(files, "hours.txt", oliver, contents);
  const result = await files.send({
    ...oliver,
    title: "Hours",
    message: "",
    files: [{ name: "hours.txt", kind: "other", receipt }],
  });
  if (!result.ok) throw new Error(result.failure);
  return result.value;
}

/** How the Transfer `id` ends Checking. */
const ended = (id: string) =>
  vi.waitFor(
    async () => {
      const { status, files: held } = (await files.readTransfer(id))!;
      expect(status).not.toBe("checking");
      return { status, refusal: held[0]!.refusal };
    },
    { timeout: 8000, interval: 20 },
  );

describe("the stand-in scanner", () => {
  it("makes a Transfer of an ordinary file Available, and readable", async () => {
    start();
    const id = await sentHolding("Ordinary, and not the first");

    expect(await ended(id)).toEqual({ status: "available", refusal: null });
    const { storageKey: Key } = await db
      .selectFrom("transferFiles")
      .select("storageKey")
      .where("transferId", "=", id)
      .executeTakeFirstOrThrow();
    const { Body } = await storageClient(storage.link).send(
      new GetObjectCommand({ Bucket: storage.link.bucket, Key }),
    );
    expect(await Body!.transformToString()).toBe("Ordinary, and not the first");
  });

  it("carries on past a seeded one whose file isn't there, which ends Refused", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    // As the owner, as every seed runs.
    await localSeed(await testDb<DB>({ owner: true }));
    start();
    const id = await sentHolding("Ordinary, beside seeded ones");

    expect(await ended(id)).toMatchObject({ status: "available" });
    await vi.waitFor(
      async () =>
        expect(
          await db
            .selectFrom("transfers")
            .select("id")
            .where("status", "=", "checking")
            .execute(),
        ).toEqual([]),
      { timeout: 8000, interval: 50 },
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("The stand-in scanner: The specified key"),
    );
    const seeded = seededTransfers.find(
      (each) => statusOf(each) === "checking",
    )!;
    expect(
      await db
        .selectFrom("transfers")
        .select("status")
        .where("id", "=", seeded.id)
        .executeTakeFirst(),
    ).toEqual({ status: "refused" });
  });

  it.each([
    [eicar, "infected"],
    ["Scan: can't scan", "unreadable"],
    ["Scan: failed", "unanswered"],
    ["Scan: no answer", "unanswered"],
  ])("has one holding %j Refused as %s", async (contents, refusal) => {
    start();
    const before = await keysIn(storage.link);

    expect(await ended(await sentHolding(contents))).toEqual({
      status: "refused",
      refusal,
    });
    await vi.waitFor(async () =>
      expect(await keysIn(storage.link)).toEqual(before),
    );
  });

  it.each(["Scan: failed then clean", "Scan: no answer then clean"])(
    "scans one holding %j twice, and finds it clean",
    async (contents) => {
      start();

      expect(await ended(await sentHolding(contents))).toMatchObject({
        status: "available",
      });
    },
  );

  it("picks up a Transfer still Checking when it starts", async () => {
    const id = await sentHolding("Sent before it started");
    expect((await files.readTransfer(id))!.status).toBe("checking");
    start();

    expect(await ended(id)).toMatchObject({ status: "available" });
  });

  it("deletes the files a recall couldn't", async () => {
    const before = await keysIn(storage.link);
    const id = await sentHolding("Recalled as storage failed");
    await db
      .updateTable("transfers")
      .set({ status: "recalled" })
      .where("id", "=", id)
      .execute();
    start();

    await vi.waitFor(async () =>
      expect(await keysIn(storage.link)).toEqual(before),
    );
  });

  it("alone may read a file that isn't clean", async () => {
    const id = await sentHolding("Nobody has scanned this");
    const { storageKey: Key } = await db
      .selectFrom("transferFiles")
      .select("storageKey")
      .where("transferId", "=", id)
      .executeTakeFirstOrThrow();

    await expect(
      storageClient(storage.link).send(
        new GetObjectCommand({ Bucket: storage.link.bucket, Key }),
      ),
    ).rejects.toMatchObject({ $metadata: { httpStatusCode: 403 } });
  });
});

it("goes by the first line alone, however it's written", () => {
  const answer = (contents: string, turn: 0 | 1 = 0) =>
    answerFor(Buffer.from(contents), turn)?.status;

  expect(answer("scan: Can’t scan\r\nday,hours")).toBe("UNSUPPORTED");
  expect(answer("day,hours\nScan: failed")).toBe("NO_THREATS_FOUND");
  expect(answer("Scan: nonsense")).toBe("NO_THREATS_FOUND");
  expect(answer("Scan: failed then no answer")).toBe("FAILED");
  expect(answer("Scan: failed then no answer", 1)).toBeUndefined();
  expect(answer(`Scan: clean\n${eicar}`)).toBe("THREATS_FOUND");
});
