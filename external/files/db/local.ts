import type { LocalApp } from "@poc/db/local";
import { fileURLToPath } from "node:url";

import { erasureRole } from "./erasure-role.ts";
import { migrations } from "./migrations/index.ts";
import { retentionRole } from "./retention-role.ts";
import { localSeed } from "./seed.ts";

/**
 * Files' database in the platform's shared `poc` container, for the `db:*`
 * scripts and the test harness: `files`, owned by the `files` role, which
 * Files connects to as `files_app`, its hourly job as
 * `files_retention`, and whatever Erases as `files_erasure`.
 */
export const files: LocalApp = {
  app: "files",
  migrations,
  seed: localSeed,
  deleteRoles: [retentionRole, erasureRole],
  types: {
    outFile: fileURLToPath(new URL("./types.ts", import.meta.url)),
    columns: {
      "downloads.side": "TransferSide",
      "file_requests.asked_by": "Author",
      "file_requests.counterparty_type": "CounterpartyType",
      "file_requests.kinds": "FileKind[]",
      "file_requests.status": "FileRequestStatus",
      "file_scans.result": "ScanResult | null",
      "transfers.direction": "TransferDirection",
      "transfers.counterparty_type": "CounterpartyType",
      "transfers.status": "TransferStatus",
      "transfers.misdelivery_by": "Author | null",
      "transfers.misdelivery_reason": "MistakeReason | null",
      "transfers.recall_reason": "RecallReason | null",
      "transfers.erased_from": "TransferStatus | null",
      "transfers.sent_by": "Author",
      "transfer_copy_settlements.settled_by": "Author",
      "transfer_files.kind": "FileKind",
      "transfer_files.format": "FileFormat",
      "transfer_files.refusal": "FileRefusal | null",
      "transfer_openers.side": "TransferSide",
      "transfer_reports.answer": "ReportAnswer | null",
      "transfer_reports.answered_by": "Author | null",
      "transfer_reports.reported_by": "Author",
    },
    imports: {
      Author: "@poc/db#Author",
      CounterpartyType: "../app/lib/transfers.ts#CounterpartyType",
      FileFormat: "../app/lib/file-formats.ts#FileFormat",
      FileKind: "../app/lib/file-kinds.ts#FileKind",
      FileRefusal: "../app/lib/transfers.ts#FileRefusal",
      FileRequestStatus: "../app/lib/file-requests.ts#FileRequestStatus",
      MistakeReason: "../app/lib/mistakes.ts#MistakeReason",
      RecallReason: "../app/lib/recalling.ts#RecallReason",
      ReportAnswer: "../app/lib/mistakes.ts#ReportAnswer",
      ScanResult: "../app/lib/transfers.ts#ScanResult",
      TransferDirection: "../app/lib/transfers.ts#TransferDirection",
      TransferSide: "../app/lib/transfers.ts#TransferSide",
      TransferStatus: "../app/lib/transfers.ts#TransferStatus",
    },
  },
};
