import { databaseSetup } from "@poc/db/testing";
import type { TestProject } from "vitest/node";

import { files } from "./db/local.ts";
import { testSeed } from "./db/seed.ts";
import { testBucketPrefix } from "./storage/constants.ts";
import { bucketsNamed, dropBucket, up } from "./storage/local.ts";

/** Crashed runs' buckets older than this are dropped, as `@poc/db`'s are. */
const staleAfter = 60 * 60 * 1000;

/**
 * Files' local storage, where `testStorage()` makes each test file a bucket
 * of its own, then a migrated, seeded copy of its database for each.
 */
export default async function setup(project: TestProject) {
  await up();
  for (const bucket of await bucketsNamed(testBucketPrefix)) {
    const made = Number(bucket.slice(testBucketPrefix.length).split("-")[0]);
    if (made < Date.now() - staleAfter) await dropBucket(bucket);
  }
  return databaseSetup({ ...files, seed: testSeed })(project);
}
