// The files Files holds in its bucket, by their keys. `file-storage.server.ts`
// is how they get there.
import { DeleteObjectsCommand } from "@aws-sdk/client-s3";

import { storageClient, type StorageLink } from "./file-storage.server.ts";

export interface StoredFiles {
  /** The bucket they're in. */
  bucket: string;
  /** Deletes each of `keys`, for good. One that isn't there is no error. */
  delete(keys: readonly string[]): Promise<void>;
}

/** The files in `link`'s bucket. */
export function storedFiles(link: StorageLink): StoredFiles {
  const client = storageClient(link);
  return {
    bucket: link.bucket,
    async delete(keys) {
      if (keys.length === 0) return;
      const { Errors = [] } = await client.send(
        new DeleteObjectsCommand({
          Bucket: link.bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      const [first] = Errors;
      if (first) {
        throw new Error(
          `Couldn't delete ${Errors.length} of ${keys.length} files: ${first.Code}`,
        );
      }
    },
  };
}
