// Files' storage (ADR 0112): S3 on a deployed stage, RustFS elsewhere. It
// signs the links each file is uploaded and downloaded by, straight from the
// browser, and says which have arrived. Nothing here knows of a Transfer.
import {
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import {
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { z } from "zod";

import {
  contentTypeOf,
  type FileFormat,
  fileFormats,
} from "../lib/file-formats.ts";

/** The `FilesStorage` link's properties. */
export interface StorageLink {
  bucket: string;
  region: string;
  /** Only the local container's: S3 has its own. */
  endpoint?: string;
  /** Only the local container's: a deployed server signs as its role. */
  credentials?: { accessKeyId: string; secretAccessKey: string };
}

/** A file as its sender's browser describes it, before it's uploaded. */
export interface DeclaredFile {
  format: FileFormat;
  /** In bytes. */
  size: number;
  /** Its SHA-256, in base64. */
  sha256: string;
}

/** A file that's in the bucket, under `key`. */
export interface StoredFile extends DeclaredFile {
  key: string;
}

/** How a browser uploads one file. */
export interface SignedUpload {
  /** Where to PUT it. */
  url: string;
  /** The headers to send with it, which the link fixes. */
  headers: Record<string, string>;
  /** Hand this back once it's uploaded, to say which file it was. */
  receipt: string;
}

export interface FileStorage {
  /**
   * A link that uploads `file` and nothing else: storage refuses any other
   * size, type or contents, and a second write. Its key is random. `userId`
   * is who may hand its receipt back.
   */
  signUpload(file: DeclaredFile, userId: string): Promise<SignedUpload>;
  /**
   * The file each of `receipts` is for, in order, or `undefined` for one
   * that hasn't arrived, or whose receipt isn't `userId`'s, was altered or
   * is too old.
   */
  arrived(
    receipts: readonly string[],
    userId: string,
  ): Promise<(StoredFile | undefined)[]>;
  /**
   * A link that saves the file `key` as `name`, whatever its format, for 60
   * seconds. Whoever holds it can use it, so sign one only once its Download
   * has been kept (ADR 0114), and never log, keep or show it.
   */
  signDownload(file: { key: string; name: string }): Promise<string>;
}

/** How long an upload may wait to begin, in seconds. It may take longer. */
const linkLife = 15 * 60;

/** How long a download may wait to begin, in seconds. It may take longer. */
const downloadLinkLife = 60;

/**
 * How long a receipt is good for, in milliseconds. Shorter than an upload
 * that became no Transfer is kept, so no Transfer is made of a file about to
 * be deleted.
 */
export const receiptLife = 12 * 60 * 60 * 1000;

/** A file's key: random, and naming nobody. */
const newFileKey = () => randomBytes(32).toString("base64url");

/** Whether `key` is one that `newFileKey` makes. */
export const isFileKey = (key: string) => /^[\w-]{43}$/.test(key);

const receiptSchema = z.object({
  key: z.string(),
  format: z.enum(fileFormats),
  size: z.number(),
  sha256: z.string(),
  userId: z.string(),
  until: z.number(),
});

/** What a link signs besides its host: S3 refuses a PUT that differs. */
const fixedHeaders = [
  "content-length",
  "content-type",
  "if-none-match",
  "x-amz-checksum-sha256",
];

/** S3's client for `link`'s bucket. */
export const storageClient = (link: StorageLink) =>
  new S3Client({
    region: link.region,
    credentials: link.credentials,
    ...(link.endpoint ? { endpoint: link.endpoint, forcePathStyle: true } : {}),
  });

/**
 * The `Content-Disposition` that has a browser save a file as `name`, never
 * show it: in full, as RFC 8187 encodes it, after what's left of it in ASCII
 * for whatever can't read that.
 */
function attachmentNamed(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/gu, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (each) => `%${each.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/**
 * Files' storage in `link`'s bucket. `secret` seals the receipts, so what a
 * browser hands back is what was signed: the bucket's list says that a file
 * is there and how big it is, but not its type or checksum, and its details
 * can't be read until it's been found clean. `newKey` names each file, and
 * is random unless given.
 */
export function fileStorage(
  link: StorageLink,
  secret: string,
  newKey = newFileKey,
): FileStorage {
  const client = storageClient(link);
  const sealKey = Buffer.from(
    hkdfSync("sha256", secret, "", "files upload receipt", 32),
  );
  const sealOf = (body: string) =>
    createHmac("sha256", sealKey).update(body).digest();

  const opened = (receipt: string) => {
    const [body = "", seal = ""] = receipt.split(".");
    const given = Buffer.from(seal, "base64url");
    const expected = sealOf(body);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return undefined;
    }
    return receiptSchema.parse(
      JSON.parse(Buffer.from(body, "base64url").toString()),
    );
  };

  const isInBucket = async ({ key, size }: StoredFile) => {
    const { Contents = [] } = await client.send(
      new ListObjectsV2Command({ Bucket: link.bucket, Prefix: key }),
    );
    return Contents.some((each) => each.Key === key && each.Size === size);
  };

  return {
    async signUpload({ format, size, sha256 }, userId) {
      const key = newKey();
      const headers = {
        "content-type": contentTypeOf(format),
        "if-none-match": "*",
        "x-amz-checksum-sha256": sha256,
      };
      const url = await getSignedUrl(
        client,
        new PutObjectCommand({
          Bucket: link.bucket,
          Key: key,
          ContentLength: size,
          ContentType: headers["content-type"],
          ChecksumSHA256: sha256,
          IfNoneMatch: "*",
        }),
        {
          expiresIn: linkLife,
          signableHeaders: new Set(["host", ...fixedHeaders]),
          // Left as headers, not moved into the address, so they're fixed.
          unhoistableHeaders: new Set(fixedHeaders),
        },
      );
      const body = Buffer.from(
        JSON.stringify({
          key,
          format,
          size,
          sha256,
          userId,
          until: Date.now() + receiptLife,
        } satisfies z.infer<typeof receiptSchema>),
      ).toString("base64url");
      return {
        url,
        headers,
        receipt: `${body}.${sealOf(body).toString("base64url")}`,
      };
    },

    arrived(receipts, userId) {
      return Promise.all(
        receipts.map(async (receipt) => {
          const claim = opened(receipt);
          if (!claim || claim.userId !== userId || claim.until < Date.now()) {
            return undefined;
          }
          const { key, format, size, sha256 } = claim;
          const file = { key, format, size, sha256 };
          return (await isInBucket(file)) ? file : undefined;
        }),
      );
    },

    signDownload({ key, name }) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: link.bucket,
          Key: key,
          // Signed too, so whoever holds the link can't change either.
          ResponseContentDisposition: attachmentNamed(name),
          ResponseContentType: "application/octet-stream",
        }),
        { expiresIn: downloadLinkLife },
      );
    },
  };
}
