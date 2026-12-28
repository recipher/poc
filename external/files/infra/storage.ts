// `FilesStorage`, where Files keeps its files (ADR 0112). Under `sst dev`,
// and so in Isolation, a bucket in the local RustFS container
// (`storage/compose.yaml`), with no AWS resource behind it.
import { devBucket, localStorageLink } from "../storage/constants";

/**
 * Under `sst dev`: brings Files' own storage container up and makes its
 * bucket, then the link to it. The container keeps running after `sst dev`
 * exits, for tests and Isolation. A deployed stage has none, so nothing can
 * be sent there.
 */
export function declareStorage() {
  if (!$dev) return [];
  new sst.x.DevCommand("Storage", {
    dev: { autostart: true, command: "npm run storage:up", title: "Storage" },
  });
  return [
    new sst.Linkable("FilesStorage", {
      properties: localStorageLink(devBucket),
    }),
  ];
}
