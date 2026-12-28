// @vitest-environment node
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { checkMessage } from "../app/data/checks.server.ts";
import { readScanResultLine } from "../app/data/guardduty.server.ts";
import { filesDataOf, sent } from "../app/test/data.ts";
import { testStorage } from "../app/test/storage.ts";
import {
  type GuardDutyAnswer,
  guardDutyMessage,
} from "../scanner/guardduty-message.ts";
import type { DB } from "./types.ts";

// The platform's Bus, which isn't here either.
const announced = vi.hoisted(() => [] as { detailType: string }[]);
vi.mock("../app/lib/publisher.server.ts", () => ({
  publisher: {
    publish: async (events: { detailType: string }[]) => {
      announced.push(...events);
    },
  },
}));

// Neither SQS nor GuardDuty is here: clients that record what they're sent
// stand in.
const aws = vi.hoisted(() => {
  process.env.FILES_SCAN_RESULTS_QUEUE_URL =
    "https://sqs.eu-west-2.amazonaws.com/123456789012/FilesScanResults";
  const queued: { MessageBody: string; DelaySeconds: number }[] = [];
  const scans: unknown[] = [];
  const recording = (sent: unknown[]) =>
    class {
      async send({ input }: { input: unknown }) {
        sent.push(input);
        return {};
      }
    };
  class Command {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  }
  return { queued, scans, recording, Command };
});
vi.mock("@aws-sdk/client-sqs", () => ({
  SendMessageCommand: aws.Command,
  SQSClient: aws.recording(aws.queued),
}));
vi.mock("@aws-sdk/client-guardduty", () => ({
  SendObjectMalwareScanCommand: aws.Command,
  GuardDutyClient: aws.recording(aws.scans),
}));

const db = await testDb<DB>();
const storage = await testStorage();
const files = filesDataOf(db, storage);

/** Loaded once its links are set, as in a container. */
let handler: (typeof import("./scan-results.ts"))["handler"];
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  process.env.SST_RESOURCE_FilesDatabase = JSON.stringify({
    ...appConnection("files", database),
    ssl: false,
  });
  process.env.SST_RESOURCE_FilesStorage = JSON.stringify(storage.link);
  ({ handler } = await import("./scan-results.ts"));
});

afterEach(() => {
  aws.queued.length = 0;
  aws.scans.length = 0;
  announced.length = 0;
});

const batch = (...messages: unknown[]) => ({
  Records: messages.map((message, i) => ({
    messageId: `message-${i}`,
    body: JSON.stringify(message),
  })),
});

/** A Transfer of one file, sent `seconds` ago, and what's said of its file. */
async function sentAgo(seconds: number) {
  const id = await sent(files);
  await db
    .updateTable("transfers")
    .set({ sentAt: new Date(Date.now() - seconds * 1000) })
    .where("id", "=", id)
    .execute();
  const { storageKey: key } = await db
    .selectFrom("transferFiles")
    .select("storageKey")
    .where("transferId", "=", id)
    .executeTakeFirstOrThrow();
  const { bucket } = storage.link;
  return {
    id,
    key,
    said: (answer: GuardDutyAnswer) =>
      guardDutyMessage({ bucket, key }, answer),
    status: async () => (await files.readTransfer(id))!.status,
  };
}

it("keeps a deployed stage's times, asking for each check through its queue", async () => {
  const transfer = await sentAgo(61);

  await expect(
    handler(
      batch(
        transfer.said({ status: "NO_THREATS_FOUND" }),
        checkMessage(transfer.id),
      ),
    ),
  ).resolves.toEqual({ batchItemFailures: [] });

  // The stand-in scanner's times would have it Refused by now.
  expect(await transfer.status()).toBe("checking");
  expect(aws.queued).toHaveLength(1);
  const [{ MessageBody, DelaySeconds }] = aws.queued as [
    (typeof aws.queued)[number],
  ];
  expect(JSON.parse(MessageBody)).toEqual(checkMessage(transfer.id));
  expect(DelaySeconds).toBeGreaterThan(50);
  expect(DelaySeconds).toBeLessThanOrEqual(59);
});

it("asks GuardDuty itself for the second scan, and waits 15 minutes more", async () => {
  const transfer = await sentAgo(15 * 60);

  await handler(batch(checkMessage(transfer.id)));

  expect(aws.scans).toEqual([
    { S3Object: { Bucket: storage.link.bucket, Key: transfer.key } },
  ]);
  expect(aws.queued[0]?.DelaySeconds).toBeGreaterThan(890);
  expect(aws.queued[0]?.DelaySeconds).toBeLessThanOrEqual(900);
});

it("Refuses at 30 minutes, needing nothing but its database and bucket", async () => {
  const transfer = await sentAgo(30 * 60);

  await handler(batch(checkMessage(transfer.id)));

  expect(await transfer.status()).toBe("refused");
  expect(aws.queued).toEqual([]);
  expect(announced.map(({ detailType }) => detailType)).toContain(
    "Transfer refused",
  );
});

it("hands back only the message it fails on, to be tried again", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const transfer = await sentAgo(30 * 60);
  const unreadable = transfer.said({ status: "FAILED" });

  await expect(
    handler(batch({ ...unreadable, detail: {} }, checkMessage(transfer.id))),
  ).resolves.toEqual({ batchItemFailures: [{ itemIdentifier: "message-0" }] });
  expect(await transfer.status()).toBe("refused");
  expect(error).toHaveBeenCalledOnce();
});

it("puts a batch back on its queue under Maintenance, moving nothing", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv(
    "POC_MAINTENANCE",
    JSON.stringify({ apps: { files: { since: "2026-12-10T09:00:00Z" } } }),
  );
  vi.resetModules();
  const { handler } = await import("./scan-results.ts");
  const transfer = await sentAgo(30 * 60);

  await expect(handler(batch(checkMessage(transfer.id)))).resolves.toEqual({
    batchItemFailures: [],
  });
  expect(aws.queued).toMatchObject([{ DelaySeconds: 900 }]);
  expect(await transfer.status()).toBe("checking");
  vi.unstubAllEnvs();
});

it("logs each answer, and keeps none about a file that isn't Files' own", async () => {
  const logged = vi.spyOn(console, "info").mockImplementation(() => {});
  const { bucket } = storage.link;
  const said = [
    "storage-check/abc/def",
    "malware-protection-resource-validation-object",
  ].map((key) =>
    guardDutyMessage(
      { bucket, key },
      { status: "UNSUPPORTED", reasons: ["PASSWORD_PROTECTED"] },
    ),
  );

  await expect(handler(batch(...said))).resolves.toEqual({
    batchItemFailures: [],
  });

  expect(logged.mock.calls.map(([line]) => readScanResultLine(line))).toEqual(
    said.map(({ time, detail }) => ({
      at: new Date(time),
      key: detail.s3ObjectDetails.objectKey,
      status: "UNSUPPORTED",
      reasons: ["PASSWORD_PROTECTED"],
    })),
  );
  expect(
    await db
      .selectFrom("fileScans")
      .select("storageKey")
      .where(
        "storageKey",
        "in",
        said.map((each) => each.detail.s3ObjectDetails.objectKey),
      )
      .execute(),
  ).toEqual([]);
});
