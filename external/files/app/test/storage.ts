// The test file's own bucket in Files' real local storage, which
// `vitest.global-setup.ts` starts.
import { createHash, randomBytes } from "node:crypto";

import {
  ListObjectsV2Command,
  PutObjectTaggingCommand,
} from "@aws-sdk/client-s3";
import { afterAll } from "vitest";

import { localStorageLink, testBucketPrefix } from "../../storage/constants.ts";
import { dropBucket, ensureBucket, localClient } from "../../storage/local.ts";
import {
  type FileStorage,
  fileStorage,
  type StorageLink,
} from "../data/file-storage.server.ts";
import { scanTag } from "../data/guardduty.server.ts";
import type { FileFormat } from "../lib/file-formats.ts";

/** The origin the test bucket takes uploads from: jsdom's. */
export const testOrigin = "http://localhost:3000";

/** A test file's own bucket, and the link to it. */
export type TestStorage = FileStorage & { link: StorageLink };

/**
 * Files' storage in a bucket of the test file's own, dropped after its
 * tests, with its `link`. Call it at the top of the file.
 */
export async function testStorage(): Promise<TestStorage> {
  const bucket = `${testBucketPrefix}${Date.now()}-${randomBytes(4).toString("hex")}`;
  await ensureBucket(bucket, testOrigin);
  afterAll(() => dropBucket(bucket));
  const link = localStorageLink(bucket);
  return { ...fileStorage(link, "a test's secret"), link };
}

/** The keys of the files in `link`'s bucket now. */
export async function keysIn({ bucket }: StorageLink): Promise<string[]> {
  const client = localClient();
  try {
    const { Contents = [] } = await client.send(
      new ListObjectsV2Command({ Bucket: bucket }),
    );
    return Contents.map(({ Key }) => Key!);
  } finally {
    client.destroy();
  }
}

/**
 * Tags the file `key` as GuardDuty does one it finds clean, which is what
 * lets Files' own check read it.
 */
export async function tagClean({ bucket }: StorageLink, key: string) {
  const client = localClient();
  try {
    await client.send(
      new PutObjectTaggingCommand({
        Bucket: bucket,
        Key: key,
        Tagging: { TagSet: [{ Key: scanTag, Value: "NO_THREATS_FOUND" }] },
      }),
    );
  } finally {
    client.destroy();
  }
}

/** A file's `contents`, described as its sender's browser would. */
export function declared(
  contents: string | Uint8Array,
  format: FileFormat = "pdf",
) {
  return {
    format,
    size: Buffer.byteLength(contents),
    sha256: createHash("sha256").update(contents).digest("base64"),
  };
}

/** Uploads `contents` as a browser does with a signed upload: the status. */
export async function put(
  { url, headers }: { url: string; headers: Record<string, string> },
  contents: string | Uint8Array<ArrayBuffer>,
) {
  const response = await fetch(url, { method: "PUT", headers, body: contents });
  await response.text();
  return response.status;
}
