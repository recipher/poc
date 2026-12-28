// Makes the suite's bucket afresh in Files' local storage, taking uploads
// from its server's pages alone. Runs under `tsx`, before `playwright test`.
//
//   tsx e2e/storage.ts

import { e2eBucket } from "../storage/constants.ts";
import { dropBucket, ensureBucket, up } from "../storage/local.ts";
import { putSeededFiles } from "../storage/seeded-files.ts";
import { filesUrl } from "./config.ts";

await up();
await dropBucket(e2eBucket);
await ensureBucket(e2eBucket, filesUrl);
await putSeededFiles(e2eBucket);
