import type { DeleteRole } from "@poc/db";

/**
 * `files_erasure`, which Files' server connects as only to Erase (ADR 0113),
 * since `files_app` never changes History. It deletes no row, so that what's
 * left still shows who exchanged what, and it can't read who anyone is, a
 * message or a file. To clear a title and file names from a Change it has to
 * be able to read and rewrite what the Change holds.
 */
export const erasureRole: DeleteRole = {
  role: "files_erasure",
  tables: {
    transfers: {
      select: ["id", "version", "status"],
      update: [
        "version",
        "status",
        "title",
        "message",
        "recall_note",
        "misdelivery_note",
        "erase_reason",
        "erased_from",
      ],
    },
    transfer_files: {
      select: ["transfer_id"],
      update: ["name", "sha256"],
    },
    // What anyone wrote, never who did or when.
    transfer_reports: {
      select: ["transfer_id"],
      update: ["note", "answer_note"],
    },
    transfer_copy_answers: { select: ["transfer_id"], update: ["note"] },
    transfer_copy_settlements: { select: ["transfer_id"], update: ["note"] },
    file_requests: {
      select: ["id", "version", "status", "title"],
      update: ["version", "title", "erase_reason"],
    },
    history: {
      select: ["id", "record_kind", "record_id", "before", "after"],
      update: ["before", "after"],
      // The Change that says it was Erased.
      insert: true,
    },
    // The Event that says so (ADR 0117), which `files_app` publishes.
    outbox: { insert: true },
  },
};
