// The storage check (ADR 0112): what only real S3, KMS and GuardDuty can
// prove, tried on a deployed stage's own bucket with made-up files, which it
// deletes. `check-script.ts` runs it by hand. The README's "Checking a
// deployed stage's storage" says when.
import { createHash, randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

import {
  DeleteObjectsCommand,
  GetBucketLifecycleConfigurationCommand,
  GetBucketVersioningCommand,
  GetObjectTaggingCommand,
  GetPublicAccessBlockCommand,
  HeadObjectCommand,
  paginateListObjectsV2,
  PutObjectCommand,
  PutObjectTaggingCommand,
  type S3Client,
} from "@aws-sdk/client-s3";

import {
  type FileStorage,
  fileStorage,
  type StorageLink,
} from "../app/data/file-storage.server.ts";
import {
  type GuardDutyResult,
  type readScanResultLine,
  scanTag,
} from "../app/data/guardduty.server.ts";
import { checkContents } from "../app/lib/file-check/check-contents.ts";
import { type FileFormat, formatOf } from "../app/lib/file-formats.ts";
import { maxFileSize } from "../app/lib/transfers.ts";
import { madeUp, sample, zip } from "../app/test/made-up.ts";
import { eicar } from "../scanner/answers.ts";
import { backstopDays } from "./bucket.ts";

/**
 * What every key of the check's starts with. None is a key Files makes, so
 * the scan results' handler and the hourly job both leave them alone.
 */
export const checkPrefix = "storage-check/";

/** Where the check may run: production has real files. */
const allowedStages = ["qa"];

/** Why the check may not run on `stage`, if it mayn't. */
export function whyNot(
  stage: string,
  link: StorageLink | undefined,
): string | undefined {
  if (!allowedStages.includes(stage)) {
    return `The storage check never runs on stage “${stage}”: only on ${allowedStages.join(", ")}.`;
  }
  if (!link)
    return `Files has no storage on stage “${stage}”: deploy it first.`;
  if (link.endpoint) {
    return `Stage “${stage}” links the local storage, which proves nothing about AWS.`;
  }
  return undefined;
}

/** One scan's answer, as Files' Lambda logged it. */
export type LoggedScan = NonNullable<ReturnType<typeof readScanResultLine>>;

/** The stage being checked. */
export interface CheckedStage {
  link: StorageLink;
  /** Files' own origin, whose pages may upload. */
  origin: string;
  /** The stage's KMS key. */
  keyArn: string;
  /** S3 as whoever runs the check. */
  s3: S3Client;
  /** How it uploads and downloads by a link, as a browser would. */
  fetch: typeof fetch;
  /** The scanner's status, `ACTIVE` when it's working. */
  scannerStatus: () => Promise<string>;
  /** Asks GuardDuty to scan the file `key` again. */
  scanAgain: (key: string) => Promise<void>;
  /**
   * Every answer about a key that starts with `prefix` that has reached
   * Files' Lambda since `since`.
   */
  answers: (prefix: string, since: Date) => Promise<LoggedScan[]>;
  /** Whether this stage's rule takes an answer about a file in `bucket`. */
  hears: (bucket: string) => Promise<boolean>;
}

export interface CheckOptions {
  /** Says what's happening, a line at a time. */
  log: (line: string) => void;
  /** Aborted to stop early. It still cleans up. */
  signal: AbortSignal;
  /** How often it looks for answers, in milliseconds. */
  every?: number;
  /** How long it waits for each scan, in milliseconds. */
  patience?: number;
  /** The size of its largest file, in bytes. */
  largest?: number;
}

type Outcome = "pass" | "fail" | "note";

export interface Finding {
  outcome: Outcome;
  what: string;
}

/** A made-up file, and what GuardDuty and Files should make of it. */
interface MadeUpFile {
  name: string;
  contents: Uint8Array<ArrayBuffer>;
  kind: "clean" | "infected" | "password";
}

const text = (contents: string) => new TextEncoder().encode(contents);

/** Every file the check sends, but the few that S3 should turn away. */
export function madeUpFiles(largest = maxFileSize): MadeUpFile[] {
  const clean = [
    "valid.pdf",
    "valid.xlsx",
    "valid.xls",
    "valid.docx",
    "valid.doc",
    "valid.jpg",
    "valid.png",
    "valid.heic",
    "valid.zip",
  ];
  // GuardDuty tries common passwords, and the first group's is `password`.
  const withPassword = [
    "protected.pdf",
    "protected-xref-stream.pdf",
    "protected-linearized.pdf",
    "protected.xlsx",
    "protected.xls",
    "protected.docx",
    "protected.doc",
    "protected.zip",
    "protected-aes.zip",
    "restricted.pdf",
    "strong.pdf",
    "strong.xlsx",
    "strong.docx",
    "strong.zip",
    "strong-aes.zip",
  ];
  const around = zip({ name: "random.txt" }).length;
  return [
    ...clean.map((name) => ({
      name,
      contents: sample(name),
      kind: "clean" as const,
    })),
    ...["made-up.csv", "made-up.txt", "made-up.xml"].map((name) => ({
      name,
      contents: madeUp(name),
      kind: "clean" as const,
    })),
    {
      name: "largest.zip",
      contents: zip({
        name: "random.txt",
        contents: randomBytes(largest - around),
      }),
      kind: "clean",
    },
    { name: "eicar.txt", contents: text(eicar), kind: "infected" },
    {
      name: "eicar-inside.zip",
      contents: zip({ name: "eicar.txt", contents: eicar }),
      kind: "infected",
    },
    ...withPassword.map((name) => ({
      name,
      contents: sample(name),
      kind: "password" as const,
    })),
  ];
}

/** What the check is about to do, for whoever has to agree to it. */
export function plan({ link }: Pick<CheckedStage, "link">, stage: string) {
  const files = madeUpFiles(1024);
  return [
    `The storage check, on stage “${stage}”, bucket ${link.bucket}, as you. It will:`,
    `  - upload ${files.length} made-up files, 100 MB or so in all, under ${checkPrefix}, and no real one`,
    "  - among them the EICAR test virus, twice. It's harmless, but if GuardDuty is on in this account it raises a finding for each: tell whoever watches them",
    "  - try what should be refused: other contents, a second write, tagging a file clean, reading one that isn't, a request with no HTTPS",
    "  - read the bucket's settings, the scanner's status, this stage's EventBridge rule and Files' Lambda's log",
    "  - ask GuardDuty to scan one file a second time",
    "  - delete every file it uploaded, and any that an earlier run left over an hour ago",
    "It takes a few minutes, and up to an hour if scans don't come. It changes no setting and touches no Transfer.",
  ].join("\n");
}

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;

const nameOf = (error: unknown) =>
  error instanceof Error ? error.name : String(error);

/** Whether `act` is refused for want of permission. */
async function isDenied(act: () => Promise<unknown>): Promise<boolean> {
  try {
    await act();
    return false;
  } catch (error) {
    if (nameOf(error) === "AccessDenied") return true;
    throw error;
  }
}

/** Runs every check, and deletes what it uploaded, whatever happens. */
export async function checkStorage(
  stage: CheckedStage,
  {
    log,
    signal,
    every = 2000,
    patience = 30 * 60 * 1000,
    largest = maxFileSize,
  }: CheckOptions,
): Promise<Finding[]> {
  const { link, s3 } = stage;
  const Bucket = link.bucket;
  const prefix = `${checkPrefix}${randomBytes(6).toString("hex")}/`;
  const started = new Date();
  const findings: Finding[] = [];

  const found = (outcome: Outcome, what: string) => {
    findings.push({ outcome, what });
    log(`${{ pass: "PASS", fail: "FAIL", note: "NOTE" }[outcome]}  ${what}`);
  };
  const holds = (is: boolean, what: string) =>
    found(is ? "pass" : "fail", what);

  /** Runs one part. One that throws fails, and the rest go on. */
  async function part(title: string, run: () => Promise<void>) {
    signal.throwIfAborted();
    log(`\n${title}`);
    try {
      await run();
    } catch (error) {
      signal.throwIfAborted();
      found(
        "fail",
        `${title}: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
      );
    }
  }

  let lastKey = "";
  const storage: FileStorage = fileStorage(
    link,
    randomBytes(32).toString("hex"),
    () => (lastKey = `${prefix}${randomBytes(16).toString("base64url")}`),
  );

  /** A signed upload of `contents`, and the key it writes to. */
  async function signed(contents: Uint8Array, format: FileFormat) {
    const signing = storage.signUpload(
      {
        format,
        size: contents.length,
        sha256: createHash("sha256").update(contents).digest("base64"),
      },
      "storage-check",
    );
    // Named as signing begins, before anything else can be signed.
    const key = lastKey;
    return { ...(await signing), key };
  }

  /** PUTs `body` by a link: the status, and S3's headers. */
  async function put(
    { url, headers }: { url: string; headers: Record<string, string> },
    body: Uint8Array<ArrayBuffer>,
  ) {
    const response = await stage.fetch(url, {
      method: "PUT",
      headers,
      body,
      signal,
    });
    await response.arrayBuffer();
    return response;
  }

  /** GETs a link: the status, headers and bytes. */
  async function get(url: string) {
    const response = await stage.fetch(url, { signal });
    return {
      status: response.status,
      headers: response.headers,
      bytes: new Uint8Array(await response.arrayBuffer()),
    };
  }

  const linkTo = (key: string) =>
    storage.signDownload({ key, name: "Made up é.pdf" });

  const tagOf = async (key: string) => {
    const { TagSet = [] } = await s3.send(
      new GetObjectTaggingCommand({ Bucket, Key: key }),
    );
    return TagSet.find(({ Key }) => Key === scanTag)?.Value;
  };

  async function keysUnder(under: string, before?: Date): Promise<string[]> {
    const keys: string[] = [];
    const pages = paginateListObjectsV2(
      { client: s3 },
      { Bucket, Prefix: under },
    );
    for await (const { Contents = [] } of pages) {
      for (const { Key, LastModified } of Contents) {
        if (Key && (!before || (LastModified && LastModified < before))) {
          keys.push(Key);
        }
      }
    }
    return keys;
  }

  async function remove(keys: string[]) {
    for (let from = 0; from < keys.length; from += 1000) {
      const { Errors = [] } = await s3.send(
        new DeleteObjectsCommand({
          Bucket,
          Delete: {
            Objects: keys.slice(from, from + 1000).map((Key) => ({ Key })),
            Quiet: true,
          },
        }),
      );
      if (Errors.length > 0) throw new Error(`${Errors[0]!.Code}`);
    }
  }

  /** What's known of each file sent. */
  interface Sent extends MadeUpFile {
    key: string;
    uploadedAt: number;
    encryption: string | null;
    /** When its tag was first seen, and what it says. */
    tagged?: { at: number; status: string };
    /** What reached Files' Lambda, and when GuardDuty says it sent it. */
    answer?: LoggedScan;
  }
  const sent: Sent[] = [];
  const named = (name: string) => {
    const file = sent.find((each) => each.name === name);
    if (!file) throw new Error(`${name} wasn't uploaded`);
    return file;
  };

  try {
    await remove(
      await keysUnder(checkPrefix, new Date(Date.now() - 60 * 60 * 1000)),
    );

    let scanning = true;
    await part("The scanner", async () => {
      const status = await stage.scannerStatus();
      // Files are still scanned under a warning.
      scanning = status === "ACTIVE" || status === "WARNING";
      holds(status === "ACTIVE", `GuardDuty's plan is ACTIVE: it's ${status}`);
    });

    await part("The bucket's settings", async () => {
      const { Status } = await s3.send(
        new GetBucketVersioningCommand({ Bucket }),
      );
      holds(!Status, `no versioning, so a deleted file is gone`);
      const { PublicAccessBlockConfiguration: blocked = {} } = await s3.send(
        new GetPublicAccessBlockCommand({ Bucket }),
      );
      holds(
        [
          blocked.BlockPublicAcls,
          blocked.BlockPublicPolicy,
          blocked.IgnorePublicAcls,
          blocked.RestrictPublicBuckets,
        ].every(Boolean),
        "all public access is blocked",
      );
      const { Rules = [] } = await s3.send(
        new GetBucketLifecycleConfigurationCommand({ Bucket }),
      );
      holds(
        Rules.some(
          ({ Status, Expiration }) =>
            Status === "Enabled" && Expiration?.Days === backstopDays,
        ),
        `files go after ${backstopDays} days, whatever else fails`,
      );
      const preflight = async (origin: string) => {
        const { url } = await signed(text("cors"), "txt");
        const response = await stage.fetch(url, {
          method: "OPTIONS",
          headers: {
            Origin: origin,
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers":
              "content-type,if-none-match,x-amz-checksum-sha256",
          },
          signal,
        });
        await response.arrayBuffer();
        return response.headers.get("access-control-allow-origin");
      };
      holds(
        (await preflight(stage.origin)) === stage.origin,
        `Files' own pages may upload, from ${stage.origin}`,
      );
      holds(
        (await preflight("https://elsewhere.example")) === null,
        "no other site's may",
      );
    });

    await part("A signed upload", async () => {
      const contents = text("Made up: signed");
      const altered = text("Made up: altere");
      const refused = async (
        what: string,
        change: (
          upload: Awaited<ReturnType<typeof signed>>,
        ) => Promise<Response>,
        expected: number[],
      ) => {
        const upload = await signed(contents, "txt");
        const { status } = await change(upload);
        holds(
          expected.includes(status) && !(await keysUnder(upload.key)).length,
          `${what} is refused, and nothing is kept: ${status}`,
        );
      };
      await refused(
        "a file whose SHA-256 isn't the one signed",
        (upload) => put(upload, altered),
        [400],
      );
      await refused(
        "one of another size",
        (upload) => put(upload, text("Made up: signed, and more")),
        [400, 403],
      );
      await refused(
        "one of another type",
        ({ url, headers }) =>
          put(
            { url, headers: { ...headers, "content-type": "text/html" } },
            contents,
          ),
        [403],
      );
      await refused(
        "one with another SHA-256 in its header",
        ({ url, headers }) =>
          put(
            {
              url,
              headers: {
                ...headers,
                "x-amz-checksum-sha256": createHash("sha256")
                  .update(altered)
                  .digest("base64"),
              },
            },
            altered,
          ),
        [403],
      );

      const upload = await signed(contents, "txt");
      const first = await put(upload, contents);
      const second = await put(upload, contents);
      holds(
        first.status === 200 && second.status === 412,
        `the file signed for is taken, once: ${first.status}, then ${second.status}`,
      );
    });

    await part("Uploading the made-up files", async () => {
      const send = async (file: MadeUpFile) => {
        const upload = await signed(file.contents, formatOf(file.name)!);
        const response = await put(upload, file.contents);
        if (response.status !== 200) {
          found("fail", `${file.name} was refused: ${response.status}`);
          return;
        }
        sent.push({
          ...file,
          key: upload.key,
          uploadedAt: Date.now(),
          encryption: response.headers.get("x-amz-server-side-encryption"),
        });
      };
      const files = madeUpFiles(largest);
      const large = files.find(({ name }) => name === "largest.zip")!;
      await send(large);
      // At once, long before a scan of it could end.
      const { key } = named(large.name);
      const { status } = await get(await linkTo(key));
      const tag = await tagOf(key);
      if (status === 403 || tag === undefined) {
        holds(
          status === 403,
          `nobody reads a file that hasn't been scanned: ${status}`,
        );
      } else {
        found("note", "a file was scanned before it could be tried unscanned");
      }
      await Promise.all(files.filter((each) => each !== large).map(send));
      found("note", `${sent.length} of ${files.length} files uploaded`);
    });

    await part("KMS", async () => {
      holds(
        sent.length > 0 &&
          sent.every(({ encryption }) => encryption === "aws:kms"),
        "S3 encrypted every upload with KMS",
      );
    });

    await part("Scans", async () => {
      if (!scanning) throw new Error("the scanner isn't running, so none come");
      log(`Waiting up to ${seconds(patience)} for each file's answer…`);
      const deadline = Date.now() + patience;
      const waiting = () => sent.filter((each) => !each.tagged || !each.answer);
      while (waiting().length > 0 && Date.now() < deadline) {
        await Promise.all(
          waiting()
            .filter(({ tagged }) => !tagged)
            .map(async (file) => {
              const status = await tagOf(file.key);
              if (status) file.tagged = { at: Date.now(), status };
            }),
        );
        const answers = await stage.answers(prefix, started);
        for (const file of waiting()) {
          file.answer ??= answers.find(({ key }) => key === file.key);
        }
        if (waiting().length > 0) await sleep(every, undefined, { signal });
      }

      for (const file of sent) {
        const { name, uploadedAt, tagged, answer } = file;
        const after = (at: number) => seconds(Math.max(0, at - uploadedAt));
        log(
          `      ${name}: ${tagged ? `tagged ${tagged.status} after ${after(tagged.at)}` : "no tag"}, ${answer ? `told Files ${[answer.status, ...answer.reasons].join(" ")} after ${after(answer.at.getTime())}` : "Files not told"}`,
        );
      }
      holds(
        sent.every(({ tagged }) => tagged),
        "GuardDuty tagged every file",
      );
      holds(
        sent.every(({ answer }) => answer),
        "its answer about every file reached Files' Lambda, by the default bus and the queue",
      );
      holds(
        sent.every(
          ({ tagged, answer }) =>
            !tagged || !answer || tagged.status === answer.status,
        ),
        "each tag says what its answer says",
      );
      const times = sent.flatMap(({ name, uploadedAt, answer }) =>
        answer ? [{ name, ms: answer.at.getTime() - uploadedAt }] : [],
      );
      times.sort((a, b) => b.ms - a.ms);
      const [slowest] = times;
      if (slowest) {
        found(
          "note",
          `scan times: half within ${seconds(times[Math.floor(times.length / 2)]!.ms)}, the slowest ${seconds(slowest.ms)} (${slowest.name}). Files asks again at 15 minutes and refuses at 30`,
        );
      }
      const early = sent.filter(
        ({ tagged, answer }) =>
          tagged && answer && tagged.at - answer.at.getTime() > 2 * every,
      );
      found(
        "note",
        early.length === 0
          ? `every tag was there by the time its answer came, to within ${seconds(2 * every)}`
          : `the answer came before the tag for ${early.map(({ name }) => name).join(", ")}: Files' own check would have been refused, and tried again`,
      );
    });

    /** Files of `kind` whose scan ended, or it fails saying so. */
    const scanned = (kind: MadeUpFile["kind"]) => {
      const files = sent.filter((each) => each.kind === kind && each.tagged);
      if (files.length === 0) throw new Error(`no ${kind} file was scanned`);
      return files as (Sent & { tagged: { status: GuardDutyResult } })[];
    };
    const tagsOf = (files: Sent[]) =>
      files.map(({ name, tagged }) => `${name} ${tagged?.status}`).join(", ");

    await part("What GuardDuty makes of each file", async () => {
      const infected = scanned("infected");
      holds(
        infected.every(({ tagged }) => tagged.status === "THREATS_FOUND"),
        `it finds the EICAR test virus: ${tagsOf(infected)}`,
      );
      const wrong = scanned("clean").filter(
        ({ tagged }) => tagged.status !== "NO_THREATS_FOUND",
      );
      holds(
        wrong.length === 0,
        wrong.length === 0
          ? "it finds every ordinary file clean, one of each format"
          : `it finds ordinary files clean, but for ${tagsOf(wrong)}`,
      );
    });

    await part("Files with a password", async () => {
      for (const { name, contents, tagged, answer } of scanned("password")) {
        const own = await checkContents(
          {
            size: contents.length,
            read: (start, end) => Promise.resolve(contents.slice(start, end)),
          },
          formatOf(name)!,
          signal,
        );
        const spotted = answer?.reasons.includes("PASSWORD_PROTECTED");
        holds(
          tagged.status !== "NO_THREATS_FOUND" || own === "password",
          `${name}: GuardDuty ${spotted ? "spots its password" : `says ${tagged.status}`}, and Files' own check ${own ? `refuses it as ${own}` : "passes it"}`,
        );
      }
    });

    await part("The bucket's policy", async () => {
      const [clean] = scanned("clean").filter(
        ({ tagged }) => tagged.status === "NO_THREATS_FOUND",
      );
      if (!clean) throw new Error("no file was found clean");
      const url = await linkTo(clean.key);
      const read = await get(url);
      holds(
        read.status === 200 && Buffer.compare(read.bytes, clean.contents) === 0,
        `a clean file is read, as it was sent: ${read.status}`,
      );
      holds(
        read.headers.get("content-disposition")?.startsWith("attachment") ===
          true &&
          read.headers.get("content-type") === "application/octet-stream",
        "and is only ever saved, never shown",
      );
      const { status: plain } = await get(url.replace(/^https:/, "http:"));
      holds(plain === 403, `not without HTTPS: ${plain}`);
      const { status: unsigned } = await get(url.split("?")[0]!);
      holds(unsigned === 403, `nor without a signature: ${unsigned}`);

      const unclean = sent.filter(
        ({ tagged }) => tagged && tagged.status !== "NO_THREATS_FOUND",
      );
      const statuses = await Promise.all(
        unclean.map(async ({ key }) => (await get(await linkTo(key))).status),
      );
      holds(
        unclean.length > 0 && statuses.every((status) => status === 403),
        `nobody reads one that isn't clean, you included: ${unclean.length} tried`,
      );

      const { key: infected } = named("eicar.txt");
      const tags = [{ Key: scanTag, Value: "NO_THREATS_FOUND" }];
      holds(
        await isDenied(() =>
          s3.send(
            new PutObjectTaggingCommand({
              Bucket,
              Key: infected,
              Tagging: { TagSet: tags },
            }),
          ),
        ),
        "nobody but GuardDuty tags a file clean, you included",
      );
      holds(
        await isDenied(() =>
          s3.send(
            new PutObjectCommand({
              Bucket,
              Key: `${prefix}tagged`,
              Body: "Made up: tagged",
              Tagging: `${scanTag}=NO_THREATS_FOUND`,
            }),
          ),
        ),
        "nor uploads one tagged already",
      );

      const details = await s3.send(
        new HeadObjectCommand({ Bucket, Key: clean.key }),
      );
      holds(
        details.ServerSideEncryption === "aws:kms" &&
          details.SSEKMSKeyId === stage.keyArn,
        "it's encrypted with this stage's own KMS key",
      );
    });

    await part("Whose answers this stage hears", async () => {
      holds(await stage.hears(Bucket), "its own bucket's");
      holds(!(await stage.hears(`${Bucket}-other`)), "and no other's");
    });

    await part("A second scan", async () => {
      const file = named("made-up.txt");
      if (!file.answer) throw new Error("its first scan never ended");
      const asked = Date.now();
      await stage.scanAgain(file.key);
      log(`Waiting up to ${seconds(patience)} for its answer…`);
      let again: LoggedScan | undefined;
      while (!again && Date.now() < asked + patience) {
        again = (await stage.answers(prefix, started)).find(
          // GuardDuty gives its times in whole seconds.
          ({ key, at }) => key === file.key && at.getTime() >= asked - 999,
        );
        if (!again) await sleep(every, undefined, { signal });
      }
      holds(
        again !== undefined,
        again
          ? `a file scanned already is scanned again when asked, and its answer comes the same way: ${again.status} after ${seconds(Math.max(0, again.at.getTime() - asked))}`
          : "a file scanned already is scanned again when asked, but no answer came",
      );
    });
  } finally {
    log("\nCleaning up");
    // By its own prefix, so an upload that was cut short is caught too.
    try {
      await remove(await keysUnder(prefix));
      const left = await keysUnder(prefix);
      holds(left.length === 0, `every file it uploaded is deleted`);
    } catch (error) {
      found(
        "fail",
        `couldn't delete its files, under ${prefix}: ${nameOf(error)}. Run it again in an hour, or delete them by hand`,
      );
    }
  }
  return findings;
}
