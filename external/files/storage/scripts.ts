// Runs Files' `storage:*` scripts: `tsx storage/scripts.ts <command>`.
import { devBucket } from "./constants.ts";
import { down, ensureBucket, up } from "./local.ts";
import { putSeededFiles } from "./seeded-files.ts";

/** Files' own origin under `sst dev` and in Isolation (`infra/domain.ts`). */
const devOrigin = "http://files.poc.localhost:5186";

const [command, ...args] = process.argv.slice(2);

try {
  switch (command) {
    case "up":
      await up();
      await ensureBucket(devBucket, devOrigin);
      await putSeededFiles(devBucket);
      console.log(`Files' storage is up, with its bucket ${devBucket}`);
      break;
    case "down":
      await down(args);
      break;
    default:
      throw new Error("Usage: tsx storage/scripts.ts up | down [-v]");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
