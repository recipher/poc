import type { Migrations } from "@poc/db";

import * as createWorkers from "./2026120500_create_workers.ts";
import * as addWorkerCountry from "./2026120600_add_worker_country.ts";
import * as dropWorkerCountryDefault from "./2026120700_drop_worker_country_default.ts";
import * as addWorkerArchived from "./2026120800_add_worker_archived.ts";
import * as addAccountCopies from "./2026120900_add_account_copies.ts";
import * as addWorkerVersion from "./2026121000_add_worker_version.ts";
import * as createWorkerOutbox from "./2026121100_create_worker_outbox.ts";
import * as createWorkerHistory from "./2026121200_create_worker_history.ts";
import * as addWorkerHistoryReason from "./2026121300_add_worker_history_reason.ts";
import * as createTupleOutbox from "./2026121400_create_tuple_outbox.ts";
import * as backfillTupleOutbox from "./2026121500_backfill_tuple_outbox.ts";
import * as createListCache from "./2026121600_create_list_cache.ts";
import * as addAccountCopyOwnerEmail from "./2026121700_add_account_copy_owner_email.ts";
import * as createWorkerNotes from "./2026121800_create_worker_notes.ts";
import * as makeWorkerNotesAddOnly from "./2026121900_make_worker_notes_add_only.ts";
import * as addWorkerRegion from "./2026122000_add_worker_region.ts";
import * as createPayGroupAndLegalEntityCopies from "./2026122100_create_pay_group_and_legal_entity_copies.ts";
import * as addWorkerPayGroup from "./2026122200_add_worker_pay_group.ts";
import * as addAccountCopyMemberEmails from "./2026122500_add_account_copy_member_emails.ts";
import * as removeSeededPayGroupCopiesEntitiesLacks from "./2026122600_remove_seeded_pay_group_copies_entities_lacks.ts";
import * as addWorkerLeavingDate from "./2026122700_add_worker_leaving_date.ts";
import * as addWorkerServiceDate from "./2026122800_add_worker_service_date.ts";
import * as enqueueWorkerCoverage from "./2026122900_enqueue_worker_coverage.ts";

/** Every migration, in order. A test checks this matches the folder. */
export const migrations: Migrations = {
  "2026120500_create_workers": createWorkers,
  "2026120600_add_worker_country": addWorkerCountry,
  "2026120700_drop_worker_country_default": dropWorkerCountryDefault,
  "2026120800_add_worker_archived": addWorkerArchived,
  "2026120900_add_account_copies": addAccountCopies,
  "2026121000_add_worker_version": addWorkerVersion,
  "2026121100_create_worker_outbox": createWorkerOutbox,
  "2026121200_create_worker_history": createWorkerHistory,
  "2026121300_add_worker_history_reason": addWorkerHistoryReason,
  "2026121400_create_tuple_outbox": createTupleOutbox,
  "2026121500_backfill_tuple_outbox": backfillTupleOutbox,
  "2026121600_create_list_cache": createListCache,
  "2026121700_add_account_copy_owner_email": addAccountCopyOwnerEmail,
  "2026121800_create_worker_notes": createWorkerNotes,
  "2026121900_make_worker_notes_add_only": makeWorkerNotesAddOnly,
  "2026122000_add_worker_region": addWorkerRegion,
  "2026122100_create_pay_group_and_legal_entity_copies":
    createPayGroupAndLegalEntityCopies,
  "2026122200_add_worker_pay_group": addWorkerPayGroup,
  "2026122500_add_account_copy_member_emails": addAccountCopyMemberEmails,
  "2026122600_remove_seeded_pay_group_copies_entities_lacks":
    removeSeededPayGroupCopiesEntitiesLacks,
  "2026122700_add_worker_leaving_date": addWorkerLeavingDate,
  "2026122800_add_worker_service_date": addWorkerServiceDate,
  "2026122900_enqueue_worker_coverage": enqueueWorkerCoverage,
};
