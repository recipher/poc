import type { Migrations } from "@poc/db";
import * as createCopies from "./2026122800_1334_create_copies.ts";
import * as createListCache from "./2026122801_1334_create_list_cache.ts";
import * as createPeople from "./2026122802_1334_create_people.ts";
import * as createOutbox from "./2026122803_1334_create_outbox.ts";
import * as createHistory from "./2026122804_1340_create_history.ts";
import * as addHistoryReason from "./2026122805_1340_add_history_reason.ts";
import * as createTransfers from "./2026122806_1340_create_transfers.ts";
import * as createFileScans from "./2026122807_1341_create_file_scans.ts";
import * as createTransferOpeners from "./2026122809_1341_create_transfer_openers.ts";
import * as createDownloads from "./2026122812_1343_create_downloads.ts";
import * as addAvailableAt from "./2026122813_1345_add_available_at.ts";
import * as addKnownEmails from "./2026122814_1352_add_known_emails.ts";
import * as createFileRequests from "./2026122815_1347_create_file_requests.ts";
import * as addRecall from "./2026122816_1349_add_recall.ts";
import * as indexEnds from "./2026122818_1353_index_ends.ts";
import * as erase from "./2026122820_1354_erase.ts";
import * as createReportsAndMisdeliveries from "./2026122821_1350_create_reports_and_misdeliveries.ts";
import * as createCopySettlements from "./2026122823_1351_create_copy_settlements.ts";
import * as addReminders from "./2026122824_1357_add_reminders.ts";
import * as addTeamKind from "./2026122825_1469_add_team_kind.ts";

/** Files' migrations, by name, in the order they run. */
export const migrations: Migrations = {
  "2026122800_1334_create_copies": createCopies,
  "2026122801_1334_create_list_cache": createListCache,
  "2026122802_1334_create_people": createPeople,
  "2026122803_1334_create_outbox": createOutbox,
  "2026122804_1340_create_history": createHistory,
  "2026122805_1340_add_history_reason": addHistoryReason,
  "2026122806_1340_create_transfers": createTransfers,
  "2026122807_1341_create_file_scans": createFileScans,
  "2026122809_1341_create_transfer_openers": createTransferOpeners,
  "2026122812_1343_create_downloads": createDownloads,
  "2026122813_1345_add_available_at": addAvailableAt,
  "2026122814_1352_add_known_emails": addKnownEmails,
  "2026122815_1347_create_file_requests": createFileRequests,
  "2026122816_1349_add_recall": addRecall,
  "2026122818_1353_index_ends": indexEnds,
  "2026122820_1354_erase": erase,
  "2026122821_1350_create_reports_and_misdeliveries":
    createReportsAndMisdeliveries,
  "2026122823_1351_create_copy_settlements": createCopySettlements,
  "2026122824_1357_add_reminders": addReminders,
  "2026122825_1469_add_team_kind": addTeamKind,
};
