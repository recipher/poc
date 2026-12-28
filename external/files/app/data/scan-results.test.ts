// @vitest-environment node
import { testDb } from "@poc/db/testing";
import { memoryPublisher } from "@poc/events/server";
import { FgaUnavailable, type UserLister } from "@poc/fga";
import { administratorGrants } from "@poc/fga/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { seededWorkers } from "../../db/seeded-copies.ts";
import type { DB } from "../../db/types.ts";
import {
  type GuardDutyAnswer,
  guardDutyMessage,
} from "../../scanner/guardduty-message.ts";
import {
  filesDataOf,
  legalEntityId,
  oliver,
  sendRequest,
  sent,
  teamId,
  testUser,
} from "../test/data.ts";
import { sample, zip } from "../test/made-up.ts";
import {
  declared,
  keysIn,
  put,
  tagClean,
  testStorage,
} from "../test/storage.ts";
import { checkMessage } from "./checks.server.ts";
import { readScanResult } from "./guardduty.server.ts";
import {
  type OwnCheck,
  scanResultsHandler,
  type ScanResultsOptions,
} from "./scan-results.server.ts";
import { storedFiles } from "./stored-files.server.ts";
import { startChecking } from "./transfer-status.server.ts";

const db = await testDb<DB>();
const storage = await testStorage();
const files = filesDataOf(db, storage);

const minutes = (count: number) => count * 60 * 1000;

const clean: GuardDutyAnswer = { status: "NO_THREATS_FOUND" };
const failed: GuardDutyAnswer = { status: "FAILED" };
const eicar = "EICAR-Test-File (not a virus)";
const infected: GuardDutyAnswer = { status: "THREATS_FOUND", malware: eicar };

/** The UK Payroll Team's members and Oliver, as FGA would list them. */
const lister: UserLister = {
  usersOf: async (object, relation) => {
    expect(relation).toBe("can_exchange_files");
    return object === `operations_team:${teamId("UK Payroll Team")}`
      ? [testUser.email, "Noah@example.com"]
      : object === `worker:${oliver.counterparty.id}`
        ? ["oliver@example.com"]
        : [];
  },
};

/**
 * What a Transfer's messages do, with the clock at `at` after it was sent,
 * and what they asked for: each second scan, by key, and each delayed check.
 */
async function checking(id: string, options: Partial<ScanResultsOptions> = {}) {
  const { sentAt } = await db
    .selectFrom("transfers")
    .select("sentAt")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const rows = await db
    .selectFrom("transferFiles")
    .select(["name", "storageKey"])
    .where("transferId", "=", id)
    .execute();
  const keyOf = (name: string) =>
    rows.find((row) => row.name === name)!.storageKey;
  let now = sentAt;
  const scannedAgain: string[] = [];
  const scheduled: number[] = [];
  const handle = scanResultsHandler({
    db,
    files: storedFiles(storage.link),
    lister,
    checks: {
      schedule: async (transferId, delay) => {
        expect(transferId).toBe(id);
        scheduled.push(delay);
      },
    },
    scanAgain: async (key) => {
      scannedAgain.push(rows.find((row) => row.storageKey === key)!.name!);
    },
    publisher: memoryPublisher(),
    now: () => now,
    ...options,
  });
  return {
    scannedAgain,
    scheduled,
    at(age: number) {
      now = new Date(sentAt.getTime() + age);
    },
    check: () => handle(checkMessage(id)),
    /** The scanner's answer about a file, which it tags first if it's clean. */
    async answer(name: string, answer: GuardDutyAnswer) {
      const key = keyOf(name);
      const kept = (await keysIn(storage.link)).includes(key);
      if (answer === clean && kept) await tagClean(storage.link, key);
      await handle(
        guardDutyMessage({ bucket: storage.link.bucket, key }, answer),
      );
    },
    status: async () => (await files.readTransfer(id))!.status,
    /** Which of its files are in the bucket. */
    kept: async () => {
      const keys = await keysIn(storage.link);
      return rows.flatMap(({ name, storageKey }) =>
        keys.includes(storageKey) ? [name] : [],
      );
    },
  };
}

/** The handler alone, for messages about no Transfer in particular. */
const handlerOf = (options: Partial<ScanResultsOptions> = {}) =>
  scanResultsHandler({
    db,
    files: storedFiles(storage.link),
    lister,
    checks: { schedule: async () => {} },
    scanAgain: async () => {},
    publisher: memoryPublisher(),
    ...options,
  });

const two = { holding: { "a.pdf": "payslip", "b.pdf": "other" } } as const;

/** Why each file was refused, by name. */
const refusals = async (id: string) =>
  Object.fromEntries(
    (await files.readTransfer(id))!.files.flatMap(
      ({ name, refusal, malware }) =>
        refusal ? [[name, { refusal, malware }]] : [],
    ),
  );

const openers = (transferId: string) =>
  db
    .selectFrom("transferOpeners")
    .select(["side", "email", "name"])
    .where("transferId", "=", transferId)
    .orderBy("side")
    .orderBy("email")
    .execute();

describe("a Transfer whose files are all clean", () => {
  it("becomes Available at 2 minutes, however fast its scan", async () => {
    const id = await sent(files, two);
    const run = await checking(id);

    run.at(minutes(0.5));
    await run.answer("a.pdf", clean);
    await run.answer("b.pdf", clean);
    expect(await run.status()).toBe("checking");

    run.at(minutes(2) - 1);
    await run.check();
    expect(await run.status()).toBe("checking");

    run.at(minutes(2));
    await run.check();
    expect(await run.status()).toBe("available");
    expect(await run.kept()).toEqual(["a.pdf", "b.pdf"]);
  });

  it("becomes it with the last file's answer, once that long has gone", async () => {
    const run = await checking(await sent(files, two));

    run.at(minutes(3));
    await run.answer("b.pdf", clean);
    expect(await run.status()).toBe("checking");
    await run.answer("a.pdf", clean);
    expect(await run.status()).toBe("available");
  });

  it("says so in its History, by System", async () => {
    const id = await sent(files);
    const run = await checking(id);
    run.at(minutes(2));
    await run.answer("payslip.pdf", clean);

    expect((await files.readTransfer(id))!.changes[0]).toMatchObject({
      version: 2,
      by: { id: "system" },
      before: { status: "checking" },
      after: { status: "available" },
    });
  });

  it("counts answers that came before it was sent", async () => {
    const request = await sendRequest(files);
    const [stored] = await storage.arrived(
      [request.files[0]!.receipt],
      testUser.id,
    );
    await tagClean(storage.link, stored!.key);
    const handle = handlerOf();
    await handle(
      guardDutyMessage(
        { bucket: storage.link.bucket, key: stored!.key },
        clean,
      ),
    );

    const result = await files.send(request);
    if (!result.ok) throw new Error(result.failure);
    const run = await checking(result.value);
    run.at(minutes(2));
    await run.check();

    expect(await run.status()).toBe("available");
  });
});

describe("who could open it", () => {
  it("is kept, by name, as it becomes Available", async () => {
    await db
      .updateTable("workerCopies")
      .set({ email: "Oliver@example.com" })
      .where("id", "=", oliver.counterparty.id)
      .execute();
    await db
      .insertInto("people")
      .values({ ...testUser })
      .execute();
    const id = await sent(files);
    const run = await checking(id);
    expect(await openers(id)).toEqual([]);

    run.at(minutes(2));
    await run.answer("payslip.pdf", clean);

    expect(await openers(id)).toEqual([
      {
        side: "counterparty",
        email: "oliver@example.com",
        name: "Oliver Bennett",
      },
      // Has never used Files, so it knows no name for them.
      { side: "operations_team", email: "noah@example.com", name: null },
      {
        side: "operations_team",
        email: testUser.email,
        name: testUser.name,
      },
    ]);
  });

  it("holds it back while FGA doesn't say, until it does", async () => {
    let answers = false;
    const run = await checking(await sent(files), {
      lister: {
        usersOf: async (...asked) => {
          if (!answers) throw new FgaUnavailable("silent");
          return lister.usersOf(...asked);
        },
      },
    });
    run.at(minutes(2));

    await expect(run.answer("payslip.pdf", clean)).rejects.toThrow(
      FgaUnavailable,
    );
    expect(await run.status()).toBe("checking");

    answers = true;
    await run.check();
    expect(await run.status()).toBe("available");
  });

  it("isn't waited for past 30 minutes", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await sent(files);
    const run = await checking(id, {
      lister: {
        usersOf: () => Promise.reject(new FgaUnavailable("silent")),
      },
    });
    run.at(minutes(1));
    await run.answer("payslip.pdf", clean);
    run.at(minutes(30));
    await run.check();

    expect(await run.status()).toBe("refused");
    expect(await refusals(id)).toEqual({
      "payslip.pdf": { refusal: "unanswered", malware: null },
    });
    expect(error).toHaveBeenCalledOnce();
  });
});

describe("a Transfer with an infected file", () => {
  it("is Refused, with every file deleted and the malware's name kept", async () => {
    const id = await sent(files, two);
    const run = await checking(id);
    run.at(minutes(1));
    await run.answer("a.pdf", clean);
    await run.answer("b.pdf", infected);
    expect(await run.status()).toBe("checking");

    run.at(minutes(2));
    await run.check();

    expect(await run.status()).toBe("refused");
    expect(await run.kept()).toEqual([]);
    expect(await refusals(id)).toEqual({
      "b.pdf": { refusal: "infected", malware: eicar },
    });
    expect(await openers(id)).toEqual([]);
    expect((await files.readTransfer(id))!.changes[0]).toMatchObject({
      by: { id: "system" },
      after: {
        status: "refused",
        files: [
          { name: "a.pdf" },
          { name: "b.pdf", refusal: "infected", malware: eicar },
        ],
      },
    });
  });

  it("isn't kept waiting by a file with no answer", async () => {
    const run = await checking(await sent(files, two));
    run.at(minutes(4));
    await run.answer("b.pdf", infected);

    expect(await run.status()).toBe("refused");
    expect(await run.kept()).toEqual([]);
  });

  it("has its files deleted by the next message, if that failed", async () => {
    const stored = storedFiles(storage.link);
    let working = false;
    const run = await checking(await sent(files), {
      files: {
        ...stored,
        delete: async (keys) => {
          if (!working) throw new Error("Storage is down");
          return stored.delete(keys);
        },
      },
    });
    run.at(minutes(2));
    await expect(run.answer("payslip.pdf", infected)).rejects.toThrow(
      "Storage is down",
    );
    expect(await run.status()).toBe("refused");
    expect(await run.kept()).toEqual(["payslip.pdf"]);

    working = true;
    await run.answer("payslip.pdf", infected);
    expect(await run.kept()).toEqual([]);
  });
});

describe("a file the scanner can't look inside", () => {
  it.each([
    [["PASSWORD_PROTECTED"], "password"],
    [["EXTRACTION_RATIO_LIMIT_EXCEEDED"], "unreadable"],
    [undefined, "unreadable"],
  ])("for %j is refused at once as %s", async (reasons, refusal) => {
    const id = await sent(files);
    const run = await checking(id);
    run.at(minutes(2));
    await run.answer("payslip.pdf", { status: "UNSUPPORTED", reasons });

    expect(await run.status()).toBe("refused");
    expect(await refusals(id)).toEqual({
      "payslip.pdf": { refusal, malware: null },
    });
    expect(run.scannedAgain).toEqual([]);
  });
});

describe("one more scan", () => {
  it.each<GuardDutyAnswer>([
    failed,
    { status: "ACCESS_DENIED", reasons: ["UNAUTHORIZED_TO_GET_OBJECT"] },
  ])("is asked for once when it answers $status", async (answer) => {
    const run = await checking(await sent(files, two));
    run.at(minutes(1));
    await run.answer("a.pdf", answer);
    await run.answer("a.pdf", answer);
    expect(run.scannedAgain).toEqual(["a.pdf"]);

    run.at(minutes(15));
    await run.check();
    expect(run.scannedAgain).toEqual(["a.pdf", "b.pdf"]);
    expect(await run.status()).toBe("checking");
  });

  it("is asked for after 15 minutes' silence, not before", async () => {
    const run = await checking(await sent(files, two));
    run.at(minutes(3));
    await run.answer("a.pdf", clean);
    run.at(minutes(15) - 1);
    await run.check();
    expect(run.scannedAgain).toEqual([]);

    run.at(minutes(15));
    await run.check();
    await run.check();
    expect(run.scannedAgain).toEqual(["b.pdf"]);
  });

  it("makes it Available when it finds the file clean", async () => {
    const run = await checking(await sent(files));
    run.at(minutes(1));
    await run.answer("payslip.pdf", failed);
    run.at(minutes(4));
    await run.answer("payslip.pdf", clean);

    expect(await run.status()).toBe("available");
  });

  it("is asked for again if asking failed", async () => {
    const scanAgain = vi
      .fn<(key: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("GuardDuty is down"))
      .mockResolvedValue();
    const run = await checking(await sent(files), { scanAgain });
    run.at(minutes(1));

    await expect(run.answer("payslip.pdf", failed)).rejects.toThrow(
      "GuardDuty is down",
    );
    await run.answer("payslip.pdf", failed);
    await run.answer("payslip.pdf", failed);

    expect(scanAgain).toHaveBeenCalledTimes(2);
  });
});

describe("a Transfer with no answer", () => {
  it.each([
    ["none came", []],
    ["both scans failed", [failed, failed]],
  ])("is Refused at 30 minutes when %s", async (_, answers) => {
    const id = await sent(files, two);
    const run = await checking(id);
    run.at(minutes(5));
    await run.answer("a.pdf", clean);
    for (const answer of answers) await run.answer("b.pdf", answer);
    run.at(minutes(30) - 1);
    await run.check();
    expect(await run.status()).toBe("checking");

    run.at(minutes(30));
    await run.check();
    expect(await run.status()).toBe("refused");
    expect(await run.kept()).toEqual([]);
    expect(await refusals(id)).toEqual({
      "b.pdf": { refusal: "unanswered", malware: null },
    });
  });

  it("ignores an answer that comes later", async () => {
    const id = await sent(files);
    const run = await checking(id);

    // Before the check that Refuses it, which is late itself.
    run.at(minutes(30));
    await run.answer("payslip.pdf", clean);
    expect(await run.status()).toBe("refused");

    run.at(minutes(31));
    await run.answer("payslip.pdf", clean);
    await run.answer("payslip.pdf", infected);
    await run.check();
    expect(await run.status()).toBe("refused");
    expect(await refusals(id)).toEqual({
      "payslip.pdf": { refusal: "unanswered", malware: null },
    });
    expect((await files.readTransfer(id))!.changes).toHaveLength(2);
  });
});

describe("the delayed checks", () => {
  it("each ask for the next, up to 30 minutes", async () => {
    const run = await checking(await sent(files));
    for (const age of [0, 2, 15, 30]) {
      run.at(minutes(age));
      await run.check();
    }

    expect(run.scheduled).toEqual([minutes(2), minutes(13), minutes(15)]);
  });

  it("stop once it isn't Checking", async () => {
    const run = await checking(await sent(files));
    run.at(minutes(2));
    await run.answer("payslip.pdf", clean);
    await run.check();

    expect(run.scheduled).toEqual([]);
  });

  it("ask for the next before anything that can fail", async () => {
    const run = await checking(await sent(files), {
      lister: { usersOf: () => Promise.reject(new FgaUnavailable("silent")) },
    });
    await run.answer("payslip.pdf", clean);
    run.at(minutes(2));

    await expect(run.check()).rejects.toThrow(FgaUnavailable);
    expect(run.scheduled).toEqual([minutes(13)]);
  });

  it("do nothing for a Transfer that was never made", async () => {
    const handle = handlerOf({
      checks: { schedule: () => Promise.reject(new Error("Scheduled")) },
    });

    await expect(
      handle(checkMessage("01KJ0000000000000000000000")),
    ).resolves.toBeUndefined();
  });
});

describe("messages more than once, or out of order", () => {
  it.each([
    ["clean, then failed", [clean, failed], "available"],
    ["infected, then clean", [infected, clean], "refused"],
    ["clean, then infected", [clean, infected], "refused"],
    ["clean twice", [clean, clean], "available"],
  ])("%s", async (_, answers, status) => {
    const run = await checking(await sent(files));
    run.at(minutes(1));
    for (const answer of answers) await run.answer("payslip.pdf", answer);
    run.at(minutes(2));
    await run.check();
    await run.check();

    expect(await run.status()).toBe(status);
    expect(run.scannedAgain).toEqual([]);
  });

  it("move it once, when all at the same time", async () => {
    const id = await sent(files, two);
    const run = await checking(id);
    run.at(minutes(2));
    await Promise.all([
      run.answer("a.pdf", clean),
      run.answer("b.pdf", clean),
      run.answer("a.pdf", clean),
      run.check(),
      run.check(),
    ]);

    expect(await run.status()).toBe("available");
    expect((await files.readTransfer(id))!.changes).toHaveLength(2);
  });

  it("never bring back one that was recalled while Checking", async () => {
    const id = await sent(files);
    const run = await checking(id, {
      // As though it's recalled while FGA is asked who can open it.
      lister: {
        usersOf: async () => {
          await db
            .updateTable("transfers")
            .set({ status: "recalled" })
            .where("id", "=", id)
            .execute();
          return [];
        },
      },
    });
    run.at(minutes(2));
    await run.answer("payslip.pdf", clean);
    expect(await run.status()).toBe("recalled");

    await run.answer("payslip.pdf", infected);
    await run.check();
    expect(await run.status()).toBe("recalled");
  });

  it("let an infected answer win over the move it comes during", async () => {
    const id = await sent(files);
    let arrive: (() => Promise<void>) | undefined;
    const run = await checking(id, {
      lister: {
        usersOf: async () => {
          const once = arrive;
          arrive = undefined;
          await once?.();
          return [];
        },
      },
    });
    arrive = () => run.answer("payslip.pdf", infected);
    run.at(minutes(2));
    await run.answer("payslip.pdf", clean);

    expect(await run.status()).toBe("refused");
  });
});

describe("Files' own check", () => {
  it("is asked of each file once all are clean, and may refuse", async () => {
    const ownCheck = vi.fn<OwnCheck>(async ({ name }) =>
      name === "b.pdf" ? "password" : undefined,
    );
    const id = await sent(files, two);
    const run = await checking(id, { ownCheck });
    run.at(minutes(2));
    await run.answer("a.pdf", clean);
    expect(ownCheck).not.toHaveBeenCalled();

    await run.answer("b.pdf", clean);
    expect(
      ownCheck.mock.calls.map(([{ name, format }]) => [name, format]),
    ).toEqual([
      ["a.pdf", "pdf"],
      ["b.pdf", "pdf"],
    ]);
    expect(await run.status()).toBe("refused");
    expect(await refusals(id)).toEqual({
      "b.pdf": { refusal: "password", malware: null },
    });
    expect(await run.kept()).toEqual([]);
  });

  it("reads each file, and says which had it Refused and why", async () => {
    const id = await sent(files, {
      holding: { "a.pdf": "payslip", "b.zip": "other", "c.csv": "other" },
      contents: {
        "a.pdf": sample("protected.pdf"),
        "b.zip": zip({ name: "setup.exe" }),
      },
    });
    const run = await checking(id);
    run.at(minutes(2));
    for (const name of ["a.pdf", "b.zip", "c.csv"]) {
      await run.answer(name, clean);
    }

    expect(await run.status()).toBe("refused");
    expect(await refusals(id)).toEqual({
      "a.pdf": { refusal: "password", malware: null },
      "b.zip": { refusal: "program", malware: null },
    });
    expect(await run.kept()).toEqual([]);
  });

  it("never passes a file it can't read, and is tried again until 30 minutes", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await sent(files);
    const run = await checking(id, {
      files: {
        ...storedFiles(storage.link),
        read: () => Promise.reject(new Error("Storage is down")),
      },
    });
    run.at(minutes(2));
    await expect(run.answer("payslip.pdf", clean)).rejects.toThrow(
      "Storage is down",
    );
    expect(await run.status()).toBe("checking");

    run.at(minutes(30));
    await run.check();
    expect(await refusals(id)).toEqual({
      "payslip.pdf": { refusal: "unanswered", malware: null },
    });
    expect(error).toHaveBeenCalledOnce();
  });

  it("can't read a file that isn't tagged clean", async () => {
    const id = await sent(files);
    const { storageKey } = await db
      .selectFrom("transferFiles")
      .select("storageKey")
      .where("transferId", "=", id)
      .executeTakeFirstOrThrow();

    await expect(
      storedFiles(storage.link).read(storageKey, 0, 10),
    ).rejects.toMatchObject({ $metadata: { httpStatusCode: 403 } });
  });
});

describe("who sees one that was Refused", () => {
  const worker = seededWorkers.find(({ name }) => name === "Oliver Bennett")!;
  const asOliver = filesDataOf(db, storage, {
    user: {
      id: "auth0|oliver",
      name: worker.name,
      email: "oliver@example.com",
    },
    grants: { [`worker:${worker.id}`]: ["can_view", "can_exchange_files"] },
  });

  it("is our staff, never the Counterparty it was for", async () => {
    const id = await sent(files);
    const run = await checking(id);
    run.at(minutes(2));
    await run.answer("payslip.pdf", infected);

    const administrator = filesDataOf(db, storage, {
      grants: administratorGrants(),
    });
    expect(await administrator.readTransfer(id)).toMatchObject({
      files: [{ refusal: "infected", malware: eicar }],
    });
    expect(await asOliver.readTransfer(id)).toBeUndefined();
    expect((await asOliver.listEverything()).entries).toEqual([]);
  });

  it("is our staff, of one sent to us", async () => {
    const upload = await storage.signUpload(declared("From Oliver"), "oliver");
    await put(upload, "From Oliver");
    const [stored] = await storage.arrived([upload.receipt], "oliver");
    const id = await db.transaction().execute((trx) =>
      startChecking(
        trx,
        { id: "auth0|oliver", name: worker.name, email: "oliver@example.com" },
        {
          counterparty: oliver.counterparty,
          legalEntityId: legalEntityId("Acme Construction Ltd"),
          direction: "in",
          title: "My passport",
          message: null,
          files: [{ ...stored!, name: "passport.pdf", kind: "other" }],
        },
      ),
    );
    const run = await checking(id);
    run.at(minutes(2));
    await run.answer("passport.pdf", infected);

    expect(await files.readTransfer(id)).toMatchObject({
      status: "refused",
      direction: "in",
      files: [{ name: "passport.pdf", refusal: "infected" }],
    });
  });
});

describe("a message that isn't for Files", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("is ignored when it's about another bucket", async () => {
    const id = await sent(files);
    const run = await checking(id);
    run.at(minutes(2));
    const { storageKey: key } = await db
      .selectFrom("transferFiles")
      .select("storageKey")
      .where("transferId", "=", id)
      .executeTakeFirstOrThrow();
    const handle = handlerOf({
      files: { ...storedFiles(storage.link), bucket: "ours" },
    });

    await handle(guardDutyMessage({ bucket: "theirs", key }, infected));
    await run.check();
    expect(await run.status()).toBe("checking");
    expect(warn).toHaveBeenCalledOnce();
  });

  it("is acknowledged when it isn't a scan result", async () => {
    const run = await checking(await sent(files));
    const handle = handlerOf();

    await handle({
      source: "aws.guardduty",
      "detail-type": "GuardDuty Malware Protection Resource Status Active",
      detail: {},
    });
    expect(warn).toHaveBeenCalledOnce();
    expect(await run.status()).toBe("checking");
  });
});

it("reads GuardDuty's message as AWS documents it", () => {
  // The THREATS_FOUND sample in GuardDuty's user guide.
  expect(
    readScanResult({
      schemaVersion: "1.0",
      scanStatus: "COMPLETED",
      resourceType: "S3_OBJECT",
      s3ObjectDetails: {
        bucketName: "amzn-s3-demo-bucket",
        objectKey: "APKAEIBAERJR2EXAMPLE",
        eTag: "ASIAI44QH8DHBEXAMPLE",
        versionId: "d41d8cd98f00b204e9800998eEXAMPLE",
        s3Throttled: false,
      },
      scanResultDetails: {
        scanResultStatus: "THREATS_FOUND",
        threats: [
          {
            name: eicar,
            source: "AMAZON",
            itemDetails: [
              {
                hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                itemPath: "APKAEIBAERJR2EXAMPLE",
              },
            ],
          },
        ],
        statusReasons: null,
      },
    }),
  ).toEqual({
    bucket: "amzn-s3-demo-bucket",
    key: "APKAEIBAERJR2EXAMPLE",
    result: "infected",
    malware: eicar,
  });
});
