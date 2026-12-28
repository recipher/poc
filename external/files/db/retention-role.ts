import type { DeleteRole } from "@poc/db";

/**
 * `files_retention`, which `FilesHourlyJob` connects as to end what's had its
 * time (ADR 0113), since `files_app` never deletes, and never changes History
 * or a Download. It can't read a title, a message, a file's name, or who
 * anyone is, and it changes nothing but what's here: a Transfer's status and
 * message, when its files went, and a Download's network address and browser.
 */
export const retentionRole: DeleteRole = {
  role: "files_retention",
  tables: {
    transfers: {
      select: [
        "id",
        "version",
        "status",
        "expires_on",
        "files_deleted_at",
        "sent_at",
        "file_request_id",
      ],
      update: ["version", "status", "message", "files_deleted_at"],
      delete: true,
    },
    transfer_files: {
      select: ["id", "transfer_id", "storage_key"],
      delete: true,
    },
    transfer_openers: { select: ["transfer_id"], delete: true },
    transfer_reports: { select: ["transfer_id"], delete: true },
    transfer_copy_answers: { select: ["transfer_id"], delete: true },
    transfer_copy_settlements: { select: ["transfer_id"], delete: true },
    file_scans: { select: ["storage_key"], delete: true },
    downloads: {
      select: ["file_id", "at", "network_address", "browser"],
      update: ["network_address", "browser"],
      delete: true,
    },
    file_requests: { select: ["id", "closed_at"], delete: true },
    // It adds the Change that says a Transfer Expired.
    history: {
      select: ["record_kind", "record_id"],
      insert: true,
      delete: true,
    },
    // The Event that has open pages show it (ADR 0117).
    outbox: { insert: true },
  },
};
