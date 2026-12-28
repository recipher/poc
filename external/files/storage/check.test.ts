// @vitest-environment node
import { setTimeout as sleep } from "node:timers/promises";

import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectTaggingCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { beforeEach, describe, expect, it } from "vitest";

import {
  readScanResultLine,
  scanResultLine,
  scanTag,
} from "../app/data/guardduty.server.ts";
import { sample } from "../app/test/made-up.ts";
import { keysIn, testOrigin, testStorage } from "../app/test/storage.ts";
import { answerFor } from "../scanner/answers.ts";
import {
  type GuardDutyAnswer,
  guardDutyMessage,
} from "../scanner/guardduty-message.ts";
import {
  type CheckedStage,
  checkPrefix,
  checkStorage,
  type Finding,
  type LoggedScan,
  plan,
  whyNot,
} from "./check.ts";
import { localStorageLink, scannerUserAgent } from "./constants.ts";
import { localClient } from "./local.ts";

// The check, against a bucket in the local container, whose own policy
// refuses what isn't tagged clean. What only AWS has is stood in for here:
// GuardDuty, KMS, HTTPS, and a policy on who may tag.

const { link } = await testStorage();
const Bucket = link.bucket;
const keyArn = "arn:aws:kms:eu-west-2:111122223333:key/files";

/** The files GuardDuty spots a password in, here. */
const spotted = ["strong.pdf", "strong.zip"].map(sample);

/** What stands in for GuardDuty says of a file. */
function answerTo(contents: Buffer): GuardDutyAnswer {
  if (spotted.some((each) => contents.equals(each))) {
    return { status: "UNSUPPORTED", reasons: ["PASSWORD_PROTECTED"] };
  }
  return answerFor(contents, 0)!;
}

interface Faults {
  /** Anyone may tag a file. */
  taggable?: boolean;
  /** GuardDuty never answers. */
  silent?: boolean;
  /** It answers, but Files' Lambda never hears. */
  unheard?: boolean;
  /** Every stage's answers are heard. */
  hearsAll?: boolean;
  /** Files are encrypted with another key. */
  otherKey?: boolean;
  /** GuardDuty misses the test virus. */
  blind?: boolean;
}

/** A stage as it should be, but for `faults`. */
function stageWith(faults: Faults = {}) {
  const scanner = new S3Client({
    ...localStorageLink(Bucket),
    forcePathStyle: true,
    customUserAgent: scannerUserAgent,
  });
  const scanned = new Set<string>();
  const log: LoggedScan[] = [];

  /** Scans what has arrived since it was last asked, as GuardDuty would. */
  async function scan(prefix: string) {
    if (faults.silent) return;
    const { Contents = [] } = await scanner.send(
      new ListObjectsV2Command({ Bucket, Prefix: prefix }),
    );
    for (const { Key } of Contents) {
      if (!Key || scanned.has(Key)) continue;
      scanned.add(Key);
      await answer(Key);
    }
  }
  async function answer(Key: string) {
    const { Body } = await scanner.send(new GetObjectCommand({ Bucket, Key }));
    const contents = Buffer.from(await Body!.transformToByteArray());
    let said = answerTo(contents);
    if (faults.blind && said.status === "THREATS_FOUND") {
      said = { status: "NO_THREATS_FOUND" };
    }
    await scanner.send(
      new PutObjectTaggingCommand({
        Bucket,
        Key,
        Tagging: { TagSet: [{ Key: scanTag, Value: said.status }] },
      }),
    );
    const line = scanResultLine(
      guardDutyMessage({ bucket: Bucket, key: Key }, said),
    );
    log.push(readScanResultLine(`2026-12-28T00:00:00Z\tid\tINFO\t${line}\n`)!);
  }

  const s3 = localClient();
  s3.middlewareStack.add(
    (next, context) => async (args) => {
      const input = args.input as { Tagging?: unknown };
      if (!faults.taggable && input.Tagging) {
        throw Object.assign(new Error("Access Denied"), {
          name: "AccessDenied",
        });
      }
      switch (context.commandName) {
        case "GetPublicAccessBlockCommand":
          return {
            response: {},
            output: {
              $metadata: {},
              PublicAccessBlockConfiguration: {
                BlockPublicAcls: true,
                BlockPublicPolicy: true,
                IgnorePublicAcls: true,
                RestrictPublicBuckets: true,
              },
            },
          };
        case "GetBucketLifecycleConfigurationCommand":
          return {
            response: {},
            output: {
              $metadata: {},
              Rules: [{ Status: "Enabled", Expiration: { Days: 95 } }],
            },
          };
      }
      const result = await next(args);
      if (context.commandName === "HeadObjectCommand") {
        Object.assign(result.output, {
          ServerSideEncryption: "aws:kms",
          SSEKMSKeyId: faults.otherKey ? "arn:another" : keyArn,
        });
      }
      return result;
    },
    { step: "initialize" },
  );

  const stage: CheckedStage = {
    // Signed as S3's links are, for HTTPS, which the container doesn't speak.
    link: { ...link, endpoint: link.endpoint!.replace("http:", "https:") },
    origin: testOrigin,
    keyArn,
    s3,
    async fetch(url, init) {
      const asked = String(url);
      if (asked.startsWith("http:")) return new Response("", { status: 403 });
      const response = await fetch(asked.replace("https:", "http:"), init);
      if (init?.method !== "PUT") return response;
      const headers = new Headers(response.headers);
      headers.set("x-amz-server-side-encryption", "aws:kms");
      return new Response(await response.arrayBuffer(), {
        status: response.status,
        headers,
      });
    },
    scannerStatus: () => Promise.resolve("ACTIVE"),
    scanAgain: async (key) => {
      if (!faults.silent) await answer(key);
    },
    async answers(prefix) {
      await scan(prefix);
      return faults.unheard ? [] : log;
    },
    hears: (bucket) =>
      Promise.resolve(faults.hearsAll === true || bucket === Bucket),
  };
  return stage;
}

/** Runs the check over a stage with `faults`: what failed, and all it said. */
async function check(faults: Faults = {}, patience = 10_000) {
  const lines: string[] = [];
  const findings = await checkStorage(stageWith(faults), {
    log: (line) => lines.push(line),
    signal: new AbortController().signal,
    every: 20,
    patience,
    largest: 1024 * 1024,
  });
  const of = (outcome: Finding["outcome"]) =>
    findings.flatMap((each) => (each.outcome === outcome ? [each.what] : []));
  return { failed: of("fail"), passed: of("pass"), said: lines.join("\n") };
}

const leftBehind = async () =>
  (await keysIn(link)).filter((key) => key.startsWith(checkPrefix));

describe("the storage check", () => {
  beforeEach(async () => {
    expect(await leftBehind()).toEqual([]);
  });

  it("passes a stage that's as it should be, and leaves nothing behind", async () => {
    const { failed, said } = await check();

    expect(failed).toEqual([]);
    expect(said).toContain("strong.pdf: GuardDuty spots its password");
    expect(said).toContain(
      "protected.xls: GuardDuty says NO_THREATS_FOUND, and Files' own check refuses it as password",
    );
    expect(said).toMatch(/scan times: half within \d+ s/);
    expect(await leftBehind()).toEqual([]);
  });

  it.each<[string, Faults, RegExp[]]>([
    [
      "anyone may tag a file clean",
      { taggable: true },
      [/nobody but GuardDuty tags/, /nor uploads one tagged already/],
    ],
    ["it hears other stages' answers", { hearsAll: true }, [/and no other's/]],
    [
      "files are encrypted with another key",
      { otherKey: true },
      [/this stage's own KMS key/],
    ],
    ["the test virus is missed", { blind: true }, [/EICAR/]],
  ])("says so when %s", async (_, faults, expected) => {
    const { failed } = await check(faults);

    expect(failed).toHaveLength(expected.length);
    expected.forEach((what, i) => expect(failed[i]).toMatch(what));
    expect(await leftBehind()).toEqual([]);
  });

  it("stops waiting for a scanner that never answers, and still cleans up", async () => {
    const { failed, passed } = await check({ silent: true }, 200);

    expect(failed).toContain("GuardDuty tagged every file");
    expect(passed).toContain(
      "nobody reads a file that hasn't been scanned: 403",
    );
    expect(await leftBehind()).toEqual([]);
  });

  it("tells a tag without an answer from an answer that came", async () => {
    const { failed, passed } = await check({ unheard: true }, 1000);

    expect(passed).toContain("GuardDuty tagged every file");
    expect(failed).toContainEqual(
      expect.stringMatching(/reached Files' Lambda/),
    );
  });

  it("cleans up when it's stopped halfway", async () => {
    const stopping = new AbortController();
    const run = checkStorage(stageWith({ silent: true }), {
      log: (line) => {
        if (line.startsWith("Waiting")) stopping.abort(new Error("Stopped"));
      },
      signal: stopping.signal,
      every: 20,
      largest: 1024,
    });

    await expect(run).rejects.toThrow();
    await sleep(100);
    expect(await leftBehind()).toEqual([]);
  });
});

describe("where the check may run", () => {
  const deployed = { bucket: "poc-files-qa", region: "eu-west-2" };

  it("is `qa`, and never production, a personal stage or the local storage", () => {
    expect(whyNot("qa", deployed)).toBeUndefined();
    expect(whyNot("production", deployed)).toMatch(/never runs/);
    expect(whyNot("johnny", deployed)).toMatch(/never runs/);
    expect(whyNot("qa", undefined)).toMatch(/no storage/);
    expect(whyNot("qa", link)).toMatch(/local storage/);
  });

  it("is said first, with what it will do", () => {
    const said = plan({ link: deployed }, "qa");

    expect(said).toContain("bucket poc-files-qa");
    expect(said).toMatch(/upload \d+ made-up files/);
    expect(said).toMatch(/delete every file it uploaded/);
  });
});
