// The test file's own bucket in Files' real local storage, which
// `vitest.global-setup.ts` starts.
import { createHash, randomBytes } from "node:crypto";

import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { afterAll } from "vitest";

import { localStorageLink, testBucketPrefix } from "../../storage/constants.ts";
import { dropBucket, ensureBucket, localClient } from "../../storage/local.ts";
import { fileStorage, type StorageLink } from "../data/file-storage.server.ts";
import type { FileFormat } from "../lib/file-formats.ts";

/** The origin the test bucket takes uploads from: jsdom's. */
export const testOrigin = "http://localhost:3000";

/**
 * Files' storage in a bucket of the test file's own, dropped after its
 * tests, with its `link`. Call it at the top of the file.
 */
export async function testStorage() {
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

/** A file's `contents`, described as its sender's browser would. */
export function declared(contents: string, format: FileFormat = "pdf") {
  return {
    format,
    size: Buffer.byteLength(contents),
    sha256: createHash("sha256").update(contents).digest("base64"),
  };
}

/** Uploads `contents` as a browser does with a signed upload: the status. */
export async function put(
  { url, headers }: { url: string; headers: Record<string, string> },
  contents: string,
) {
  const response = await fetch(url, { method: "PUT", headers, body: contents });
  await response.text();
  return response.status;
}
