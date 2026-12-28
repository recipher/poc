// The local storage container, and the buckets in it, for the
// `storage:*` scripts, the test harness and e2e.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectsCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutBucketPolicyCommand,
  S3Client,
} from "@aws-sdk/client-s3";

import { cleanFilesOnly, corsRules } from "./bucket.ts";
import {
  localStorageLink,
  scannerUserAgent,
  storageCredentials,
  storagePort,
} from "./constants.ts";

const run = promisify(execFile);

function compose(args: string[]) {
  // Resolved here, not on import: under jsdom `import.meta.url` isn't a file
  // URL.
  const file = fileURLToPath(new URL("./compose.yaml", import.meta.url));
  return run("docker", ["compose", "-f", file, ...args], {
    env: {
      ...process.env,
      FILES_STORAGE_PORT: String(storagePort),
      FILES_STORAGE_ACCESS_KEY: storageCredentials.accessKeyId,
      FILES_STORAGE_SECRET_KEY: storageCredentials.secretAccessKey,
    },
  });
}

/** Starts the container if it isn't running, and waits until it answers. */
export async function up(): Promise<void> {
  try {
    await compose(["up", "--detach", "--wait"]);
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr;
    throw new Error(
      `Couldn't start Files' local storage on port ${storagePort}. Is Docker running?${stderr ? `\n${stderr}` : ""}`,
      { cause: error },
    );
  }
}

/** Stops the container. `-v` also deletes its files. */
export async function down(args: string[] = []): Promise<void> {
  await compose(["down", ...args]);
}

const { endpoint, region, credentials } = localStorageLink("");

/** S3's client for the container, as its root user. */
export const localClient = () =>
  new S3Client({ endpoint, region, credentials, forcePathStyle: true });

/**
 * Makes `bucket` if it isn't there, and gives it the rules Files' own has:
 * uploads from the pages at `origin` alone, and no reading what isn't clean,
 * but by the stand-in scanner.
 */
export async function ensureBucket(
  bucket: string,
  origin: string,
): Promise<void> {
  const client = localClient();
  try {
    await client
      .send(new CreateBucketCommand({ Bucket: bucket }))
      .catch((error: Error) => {
        if (error.name !== "BucketAlreadyOwnedByYou") throw error;
      });
    await client.send(
      new PutBucketCorsCommand({
        Bucket: bucket,
        CORSConfiguration: { CORSRules: corsRules(origin) },
      }),
    );
    await client.send(
      new PutBucketPolicyCommand({
        Bucket: bucket,
        Policy: JSON.stringify(cleanFilesOnly(bucket, scannerUserAgent)),
      }),
    );
  } finally {
    client.destroy();
  }
}

/** Deletes `bucket` and every file in it, if it's there. */
export async function dropBucket(bucket: string): Promise<void> {
  const client = localClient();
  try {
    for (;;) {
      const { Contents = [] } = await client.send(
        new ListObjectsV2Command({ Bucket: bucket }),
      );
      if (Contents.length === 0) break;
      await client.send(
        new DeleteObjectsCommand({
          Bucket: bucket,
          Delete: { Objects: Contents.map(({ Key }) => ({ Key })) },
        }),
      );
    }
    await client.send(new DeleteBucketCommand({ Bucket: bucket }));
  } catch (error) {
    if ((error as Error).name !== "NoSuchBucket") throw error;
  } finally {
    client.destroy();
  }
}

/** The names of the container's buckets that start with `prefix`. */
export async function bucketsNamed(prefix: string): Promise<string[]> {
  const client = localClient();
  try {
    const { Buckets = [] } = await client.send(new ListBucketsCommand({}));
    return Buckets.flatMap(({ Name }) =>
      Name?.startsWith(prefix) ? [Name] : [],
    );
  } finally {
    client.destroy();
  }
}
