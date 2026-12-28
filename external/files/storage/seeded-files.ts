import { PutObjectCommand } from "@aws-sdk/client-s3";

import { scanTag } from "../app/data/guardduty.server.ts";
import { seededTransfers, statusOf } from "../db/seeded-transfers.ts";
import { localClient } from "./local.ts";

/**
 * Puts in `bucket` the files of the seeded Transfers that still have theirs,
 * whether or not the database has been seeded yet: an Available one's tagged
 * clean, and a Checking one's for the stand-in scanner to find.
 */
export async function putSeededFiles(bucket: string): Promise<void> {
  const client = localClient();
  try {
    for (const seeded of seededTransfers) {
      const status = statusOf(seeded);
      if (status !== "available" && status !== "checking") continue;
      const { storageKey: Key, contents: Body } = seeded.file;
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key,
          Body,
          ...(status === "available" && {
            Tagging: `${scanTag}=NO_THREATS_FOUND`,
          }),
        }),
      );
    }
  } finally {
    client.destroy();
  }
}
