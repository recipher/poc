// The files Files holds in its bucket, by their keys. `file-storage.server.ts`
// is how they get there.
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  paginateListObjectsV2,
} from "@aws-sdk/client-s3";

import {
  isFileKey,
  storageClient,
  type StorageLink,
} from "./file-storage.server.ts";

export interface StoredFiles {
  /** The bucket they're in. */
  bucket: string;
  /**
   * The bytes of the file `key` from `start` up to, not including, `end`.
   * Storage refuses it until the scanner has found the file clean.
   */
  read(key: string, start: number, end: number): Promise<Uint8Array>;
  /** Deletes each of `keys`, for good. One that isn't there is no error. */
  delete(keys: readonly string[]): Promise<void>;
  /**
   * The key of each file that arrived before `at`, up to 1,000 at a time. It
   * leaves out anything Files didn't put there, such as what GuardDuty does.
   */
  uploadedBefore(at: Date): AsyncIterable<string[]>;
}

/** The files in `link`'s bucket. */
export function storedFiles(link: StorageLink): StoredFiles {
  const client = storageClient(link);
  return {
    bucket: link.bucket,
    async read(key, start, end) {
      const { Body } = await client.send(
        new GetObjectCommand({
          Bucket: link.bucket,
          Key: key,
          Range: `bytes=${start}-${end - 1}`,
        }),
      );
      return Body!.transformToByteArray();
    },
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
    async *uploadedBefore(at) {
      const pages = paginateListObjectsV2({ client }, { Bucket: link.bucket });
      for await (const { Contents = [] } of pages) {
        yield Contents.flatMap(({ Key, LastModified }) =>
          Key && isFileKey(Key) && LastModified && LastModified < at
            ? [Key]
            : [],
        );
      }
    },
  };
}
