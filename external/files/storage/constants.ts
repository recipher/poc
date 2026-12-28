// The local storage container's address, credentials and buckets
// (`compose.yaml`), shared by its scripts, the tests, e2e's config and
// `infra/storage.ts`. Imports nothing, so any of them may read it.

/** The host port RustFS answers S3's API on. */
export const storagePort = 9186;

/** Its root user, on this machine only. */
export const storageCredentials = {
  accessKeyId: "files",
  secretAccessKey: "files-secret",
};

/** What the stand-in scanner calls itself, to read what isn't clean. */
export const scannerUserAgent = "poc-files-scanner";

/** The bucket `sst dev` and Isolation use. */
export const devBucket = "files";

/** The bucket e2e makes afresh on each run. */
export const e2eBucket = "files-e2e";

/** What a test file's own bucket's name starts with. */
export const testBucketPrefix = "files-test-";

/** The `FilesStorage` link's properties for `bucket` in the container. */
export const localStorageLink = (bucket: string) => ({
  bucket,
  region: "eu-west-2",
  endpoint: `http://localhost:${storagePort}`,
  credentials: storageCredentials,
});
