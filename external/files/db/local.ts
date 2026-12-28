import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { migrations } from "./migrations/index.ts";
import { localSeed } from "./seed.ts";

/**
 * Files' database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `files`, owned by the `files` role, which
 * Files connects to as `files_app`.
 */
export const files: LocalApp = {
  app: "files",
  migrations,
  seed: localSeed,
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "transfers.direction": "TransferDirection",
      "transfers.counterparty_type": "CounterpartyType",
      "transfers.status": "TransferStatus",
      "transfers.sent_by": "Author",
      "transfer_files.kind": "FileKind",
      "transfer_files.format": "FileFormat",
    },
    imports: {
      Author: "@poc/db#Author",
      CounterpartyType: "../app/lib/transfers.ts#CounterpartyType",
      FileFormat: "../app/lib/file-formats.ts#FileFormat",
      FileKind: "../app/lib/file-kinds.ts#FileKind",
      TransferDirection: "../app/lib/transfers.ts#TransferDirection",
      TransferStatus: "../app/lib/transfers.ts#TransferStatus",
    },
  },
};
